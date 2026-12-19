/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { create, OpenTunnelStorage, type OpenTunnelClientEvent } from '@opentunnel/client';

/**
 * Away-from-home access through OpenTunnel: the bridge opens an outbound tunnel to a random public
 * hostname and the tunnel client on this computer ends TLS with a public certificate, forwarding
 * plain WebSocket connections to the bridge's loopback listener. The phone talks WSS to that
 * hostname with the system's certificate store; the pairing code and device token still apply.
 */
export type TunnelStatus =
	| { readonly state: 'starting' }
	| { readonly state: 'ready'; readonly host: string }
	| { readonly state: 'offline'; readonly reason?: string }
	| { readonly state: 'failed'; readonly reason: string };

export interface TunnelConnection {
	readonly host: string;
	close(): Promise<void>;
}

export interface TunnelConnectOptions {
	/** Base folder for the tunnel identity, outside PiCode's pi profile. The SDK keeps it under `<base>/opentunnel`. */
	readonly dataHome: string;
	/** Local `host:port` the tunnel forwards to. */
	readonly target: string;
	readonly signal: AbortSignal;
	readonly onEvent: (event: OpenTunnelClientEvent) => void;
}

export type ConnectTunnel = (options: TunnelConnectOptions) => Promise<TunnelConnection>;

export interface AwayTunnelOptions {
	/** `<user data>/mobile`: the tunnel identity (address, key and certificate) lives there, never in the synced profile. */
	readonly stateDir: string;
	/** Port of the local plain WebSocket server the tunnel forwards to. */
	readonly port: number;
	readonly onStatus: (status: TunnelStatus) => void;
	/** Tests inject a connector; the real one talks to OpenTunnel. */
	readonly connect?: ConnectTunnel;
}

export interface AwayTunnel {
	/** The public hostname, once the tunnel is attached. */
	readonly host: string | undefined;
	close(): Promise<void>;
}

/** The hostname of the public address OpenTunnel gave the root route, or `undefined` when it is not usable. */
export function tunnelHostOf(url: string | undefined): string | undefined {
	if (typeof url !== 'string' || url.length === 0) {
		return undefined;
	}
	try {
		const parsed = new URL(url);
		return parsed.protocol === 'https:' && parsed.hostname.length > 0 ? parsed.hostname : undefined;
	} catch {
		return undefined;
	}
}

/** What a tunnel event means for the person, or `undefined` when it changes nothing they see. */
export function tunnelStatusOf(event: OpenTunnelClientEvent, host: string): TunnelStatus | undefined {
	switch (event.type) {
		case 'connected':
			return { state: 'ready', host };
		case 'connecting':
		case 'reconnecting':
			return { state: 'starting' };
		case 'disconnected':
			return { state: 'offline', reason: event.reason };
		case 'route-conflict':
			return { state: 'offline', reason: 'The address is already in use by another program.' };
		case 'stopped':
			return { state: 'offline' };
		default:
			return undefined;
	}
}

const connectWithSdk: ConnectTunnel = async ({ dataHome, target, signal, onEvent }) => {
	const client = create({ store: OpenTunnelStorage.xdg({ env: { XDG_DATA_HOME: dataHome } }) });
	try {
		const connection = await client.tunnel.connect({ routes: { '@': target }, signal, onEvent });
		const host = tunnelHostOf(connection.urls['@']);
		if (host === undefined) {
			throw new Error('The tunnel service did not return an address.');
		}
		return {
			host,
			close: async () => {
				await connection.close();
				await client.dispose();
			},
		};
	} catch (error) {
		await client.dispose().catch(() => undefined);
		throw error;
	}
};

/** Open the tunnel and keep watching it until closed. Reports every change through `onStatus`. */
export function startAwayTunnel(options: AwayTunnelOptions): AwayTunnel {
	const abort = new AbortController();
	let closed = false;
	let host: string | undefined;
	let connection: TunnelConnection | undefined;
	options.onStatus({ state: 'starting' });
	const connect = options.connect ?? connectWithSdk;
	connect({
		dataHome: options.stateDir,
		target: `127.0.0.1:${options.port}`,
		signal: abort.signal,
		onEvent: event => {
			// While attaching, the first `connected` arrives before we know our hostname; `ready` is sent once `connect` resolves.
			if (closed || (event.type === 'connected' && host === undefined)) {
				return;
			}
			const status = tunnelStatusOf(event, host ?? '');
			if (status !== undefined) {
				options.onStatus(status);
			}
		},
	}).then(opened => {
		connection = opened;
		host = opened.host;
		if (closed) {
			void opened.close().catch(() => undefined);
			return;
		}
		options.onStatus({ state: 'ready', host });
	}, error => {
		if (!closed) {
			options.onStatus({ state: 'failed', reason: error instanceof Error ? error.message : String(error) });
		}
	});
	return {
		get host() { return host; },
		close: async () => {
			if (closed) {
				return;
			}
			closed = true;
			abort.abort();
			const opened = connection;
			connection = undefined;
			if (opened !== undefined) {
				await opened.close().catch(() => undefined);
			}
		},
	};
}
