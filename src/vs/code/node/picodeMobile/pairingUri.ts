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
