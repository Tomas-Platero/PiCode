/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What decides which models the profile offers, reduced to one string: the providers declared
 * in `models.json` (and how) and the providers signed in in `auth.json` (by name only).
 *
 * pi rewrites `auth.json` every time it refreshes a token; only a provider that was added or
 * removed changes this signature, so a token refresh never rebuilds the model list.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';

function readObject(file: string): Record<string, unknown> | undefined {
	try {
		const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
		return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
	} catch {
		return undefined;
	}
}

export function profileModelsSignature(profileDir: string): string {
	const signedIn = Object.keys(readObject(path.join(profileDir, 'auth.json')) ?? {}).sort();
	const providers = readObject(path.join(profileDir, 'models.json'))?.['providers'] ?? null;
	return createHash('sha256').update(JSON.stringify({ signedIn, providers })).digest('hex');
}
