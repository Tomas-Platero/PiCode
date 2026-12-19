/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
* The QR payload the app scans. Format:
*   picode://pair?host=<host>&port=<port>&code=<one-time code>&fp=<sha256 cert fingerprint, lowercase hex>
*
* The app connects with WSS to host:port, trusts ONLY a certificate whose
* SHA-256 fingerprint equals `fp`, then sends `{type:"pair", code, deviceName}`.
*/
export interface PairingPayload {
	host: string;
	port: number;
	code: string;
	/** SHA-256 certificate fingerprint, lowercase hex without separators. */
	fingerprint: string;
}

/**
 * The QR payload for a phone that reaches this computer through the relay (see `relayClient.ts`):
 *   picode://pair?relay=<host>&room=<room>&key=<43 chars>&code=<one-time code>
 * There is no certificate to pin: the key `key` is what proves who is on the other end.
 */
export function buildRelayPairingUri(payload: { relay: string; room: string; key: string; code: string }): string {
	const params = new URLSearchParams({ relay: payload.relay, room: payload.room, key: payload.key, code: payload.code });
	return `picode://pair?${params.toString()}`;
}

export function normalizeFingerprint(value: string): string {
	return value.replaceAll(':', '').toLowerCase();
}

export function buildPairingUri(payload: PairingPayload): string {
	const params = new URLSearchParams({
		host: payload.host,
		port: String(payload.port),
		code: payload.code,
		fp: normalizeFingerprint(payload.fingerprint),
	});
	return `picode://pair?${params.toString()}`;
}

/**
 * Whether a URL the operating system handed to the editor is a phone pairing link. It carries a
 * one-time code and belongs to the phone, never to the editor: the editor ignores it, and must not
 * write it to a log. Any case of the host counts.
 */
export function isPairingLink(uri: { readonly scheme: string; readonly authority: string }, editorScheme: string): boolean {
	return uri.scheme.toLowerCase() === editorScheme.toLowerCase() && uri.authority.toLowerCase() === 'pair';
}

export function parsePairingUri(uri: string): PairingPayload | null {
	let url: URL;
	try {
		url = new URL(uri);
	} catch {
		return null;
	}
	if (url.protocol !== 'picode:' || url.hostname !== 'pair') return null;
	const host = url.searchParams.get('host');
	const port = Number(url.searchParams.get('port'));
	const code = url.searchParams.get('code');
	const fp = url.searchParams.get('fp');
	if (!host || !code || !fp) return null;
	if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
	if (!/^[0-9a-f]{64}$/.test(fp)) return null;
	return { host, port, code, fingerprint: fp };
}
