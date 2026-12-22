/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * One small file per finished command card, so an old chat keeps how each command ended without a
 * cap and without rewriting every card each time one finishes.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CommandCardRow, CommandCardStorage } from './agent-cards.ts';

export function commandCardFiles(directory: string, log: (line: string) => void = () => undefined): CommandCardStorage {
	// The key holds a chat address and a tool call id: hashed, it is always a valid file name.
	const fileOf = (key: string): string => join(directory, `${createHash('sha256').update(key).digest('hex')}.json`);
	return {
		get: key => {
			try {
				return JSON.parse(readFileSync(fileOf(key), 'utf8')) as CommandCardRow;
			} catch {
				return undefined;
			}
		},
		set: (key, row) => {
			try {
				mkdirSync(directory, { recursive: true });
				writeFileSync(fileOf(key), JSON.stringify(row), 'utf8');
			} catch (error) {
				log(`command card not saved: ${error instanceof Error ? error.message : String(error)}`);
			}
		},
	};
}
