/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generate } from 'selfsigned';
import { normalizeFingerprint } from './pairingUri.js';

export interface TlsIdentity {
	key: string;
	cert: string;
	/** SHA-256 of the DER certificate, lowercase hex without separators. The app pins this. */
	fingerprint: string;
}

const TEN_YEARS_MS = 10 * 365 * 24 * 60 * 60 * 1000;

/**
* Load the bridge's self-signed certificate from `dir`, creating it on first run.
* The app never trusts a CA: it pins the fingerprint delivered in the pairing QR,
* so the certificate's name is irrelevant. Regenerating it requires re-pairing.
*/
export async function loadOrCreateTlsIdentity(dir: string): Promise<TlsIdentity> {
	const keyPath = join(dir, 'tls-key.pem');
	const certPath = join(dir, 'tls-cert.pem');
	mkdirSync(dir, { recursive: true });

	if (!existsSync(keyPath) || !existsSync(certPath)) {
		const now = new Date();
		const pems = await generate([{ name: 'commonName', value: 'picode-mobile-bridge' }], {
			keyType: 'ec',
			curve: 'P-256',
			algorithm: 'sha256',
			notBeforeDate: now,
			notAfterDate: new Date(now.getTime() + TEN_YEARS_MS),
		});
		writeFileSync(keyPath, pems.private, { mode: 0o600 });
		writeFileSync(certPath, pems.cert);
	}

	const key = readFileSync(keyPath, 'utf8');
	const cert = readFileSync(certPath, 'utf8');
	return { key, cert, fingerprint: normalizeFingerprint(new X509Certificate(cert).fingerprint256) };
}
