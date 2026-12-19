/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import {
	MessageAssembler, RelayOpener, RelaySealer, buildHostHello, createEphemeral, deriveRelayKeys, parsePhoneHello, splitMessage, HANDSHAKE_BYTES,
} from './relayCrypto.js';
import type { BridgeSocket } from './server.js';
import { unref } from './unref.js';

/**
 * The PC's end of the relay: one outbound WebSocket to `/v1/host/<room>`. Each phone the relay announces
 * (`o:<client>`) runs the handshake, then looks to the bridge like any other socket, so pairing, device
 * tokens, folders and revocation work exactly as on the local network. The relay only sees sealed text.
 *
 * Nothing here logs: no key, secret, token, code or frame may reach a log.
 */

export type RelayState = 'connecting' | 'connected' | 'offline' | 'taken';

export interface RelayClientOptions {
	/** `picode-relay.<account>.workers.dev`, or `127.0.0.1:8799` for a local test relay (plain ws, loopback only). */
	readonly host: string;
	readonly room: string;
	readonly hostSecret: string;
	readonly key: Buffer;
	/** Accept phones that do not offer a fresh key (v1). On until the phone app speaks v2. */
	readonly allowV1?: boolean;
	readonly accept: (socket: BridgeSocket, throttleKey: string) => void;
	readonly onState?: (state: RelayState) => void;
	readonly handshakeMs?: number;
	readonly retryMinMs?: number;
	readonly retryMaxMs?: number;
}

export interface RelayClient {
	close(): void;
}

const MAX_PHONES = 16;
const CLIENT_ID = /^[A-Za-z0-9]{1,16}$/;
const FRAME_LIMIT = 2 * 1024 * 1024;
const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

/** A phone's connection through the relay, shaped like the bits of `ws` the bridge uses. */
class VirtualSocket extends EventEmitter implements BridgeSocket {
	readonly OPEN = 1;
	readyState = 1;

	private readonly sendFrame: (plain: string) => void;
	private readonly dropClient: () => void;

	constructor(sendFrame: (plain: string) => void, dropClient: () => void) {
		super();
		this.sendFrame = sendFrame;
		this.dropClient = dropClient;
	}

	send(data: string): void {
		if (this.readyState === this.OPEN) {
			this.sendFrame(data);
		}
	}

	close(): void {
		if (this.readyState !== this.OPEN) {
			return;
		}
		this.readyState = 3;
		this.dropClient();
		this.emit('close');
	}

	/** The relay or a bad frame ended it: tell the bridge, do not tell the relay again. */
	ended(): void {
		if (this.readyState === this.OPEN) {
			this.readyState = 3;
			this.emit('close');
		}
	}
}

interface Phone {
	readonly socket: VirtualSocket;
	readonly deadline: ReturnType<typeof setTimeout>;
	sealer?: RelaySealer;
	opener?: RelayOpener;
	assembler: MessageAssembler;
}

export function relayUrl(host: string, room: string): string {
	return `${LOOPBACK.test(host) ? 'ws' : 'wss'}://${host}/v1/host/${room}`;
}

export function startRelayClient(options: RelayClientOptions): RelayClient {
	let socket: WebSocket | undefined;
	let closed = false;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let delay = options.retryMinMs ?? 1_000;
	const phones = new Map<string, Phone>();
	const throttleKey = `relay:${options.room}`; // every phone shares the relay's address, so failed codes count per room

	const setState = (state: RelayState) => options.onState?.(state);

	const dropPhone = (client: string, tellRelay: boolean) => {
		const phone = phones.get(client);
		if (phone === undefined) {
			return;
		}
		phones.delete(client);
		clearTimeout(phone.deadline);
		phone.socket.ended();
		if (tellRelay && socket?.readyState === WebSocket.OPEN) {
			socket.send(`c:${client}`);
		}
	};

	const onPhoneFrame = (client: string, text: string) => {
		const phone = phones.get(client);
		if (phone === undefined || socket === undefined) {
			return;
		}
		try {
			if (phone.opener === undefined) {
				const hello = parsePhoneHello(text);
				if (hello === undefined || (hello.ephemeral === undefined && options.allowV1 === false)) {
					return dropPhone(client, true);
				}
				const hostNonce = randomBytes(HANDSHAKE_BYTES);
				const ephemeral = hello.ephemeral === undefined ? undefined : createEphemeral();
				const shared = ephemeral === undefined ? undefined : ephemeral.agree(hello.ephemeral!);
				const keys = deriveRelayKeys(options.key, hello.nonce, hostNonce, shared);
				phone.sealer = new RelaySealer(keys.hostToPhone, options.room);
				phone.opener = new RelayOpener(keys.phoneToHost, options.room);
				socket.send(`m:${client}:${buildHostHello(hostNonce, ephemeral?.publicKey)}`);
				clearTimeout(phone.deadline);
				options.accept(phone.socket, throttleKey);
				return;
			}
			if (!text.startsWith('E.')) {
				return dropPhone(client, true); // a second hello or anything unsealed
			}
			const message = phone.assembler.push(phone.opener.open(text.slice(2)).toString('utf8'));
			if (message !== undefined) {
				phone.socket.emit('message', message, false);
			}
		} catch {
			dropPhone(client, true); // a frame that does not open ends the connection; the phone just reconnects
		}
	};

	const openPhone = (client: string) => {
		if (phones.has(client) || phones.size >= MAX_PHONES) {
			socket?.send(`c:${client}`);
			return;
		}
		const virtual = new VirtualSocket(
			plain => {
				const phone = phones.get(client);
				if (phone?.sealer === undefined || socket?.readyState !== WebSocket.OPEN) {
					return;
				}
				try {
					for (const piece of splitMessage(plain)) {
						socket.send(`m:${client}:E.${phone.sealer.seal(piece)}`);
					}
				} catch {
					dropPhone(client, true); // a message too large to send
				}
			},
			() => {
				phones.delete(client);
				if (socket?.readyState === WebSocket.OPEN) {
					socket.send(`c:${client}`);
				}
			},
		);
		const deadline = setTimeout(() => dropPhone(client, true), options.handshakeMs ?? 10_000);
		unref(deadline);
		phones.set(client, { socket: virtual, deadline, assembler: new MessageAssembler() });
	};

	const connect = () => {
		if (closed) {
			return;
		}
		setState('connecting');
		const ws = new WebSocket(relayUrl(options.host, options.room), {
			headers: { Authorization: `Bearer ${options.hostSecret}` },
			maxPayload: FRAME_LIMIT,
			handshakeTimeout: 15_000,
		});
		socket = ws;
		let stop = false;
		ws.on('open', () => {
			delay = options.retryMinMs ?? 1_000;
			setState('connected');
		});
		ws.on('unexpected-response', (_request, response) => {
			response.resume();
			if (response.statusCode === 403 || response.statusCode === 401) {
				stop = true; // the room belongs to another secret: do not hammer the relay
				setState('taken');
			}
			ws.terminate();
		});
		ws.on('message', (data, isBinary) => {
			if (isBinary) {
				return;
			}
			const text = data.toString();
			const kind = text.slice(0, 2);
			if (kind === 'o:' || kind === 'c:') {
				const client = text.slice(2);
				if (!CLIENT_ID.test(client)) {
					return;
				}
				if (kind === 'o:') {
					openPhone(client);
				} else {
					dropPhone(client, false);
				}
			} else if (kind === 'm:') {
				const rest = text.slice(2);
				const split = rest.indexOf(':');
				const client = rest.slice(0, split);
				if (split > 0 && CLIENT_ID.test(client)) {
					onPhoneFrame(client, rest.slice(split + 1));
				}
			}
		});
		ws.on('error', () => { });
		ws.on('close', () => {
			for (const client of [...phones.keys()]) {
				dropPhone(client, false);
			}
			if (socket === ws) {
				socket = undefined;
			}
			if (closed || stop) {
				return;
			}
			setState('offline');
			retry = setTimeout(connect, delay);
			unref(retry);
			delay = Math.min(delay * 2, options.retryMaxMs ?? 60_000);
		});
	};

	connect();
	return {
		close() {
			closed = true;
			clearTimeout(retry);
			for (const client of [...phones.keys()]) {
				dropPhone(client, false);
			}
			socket?.close(1000, 'closing');
			socket?.terminate();
		},
	};
}
