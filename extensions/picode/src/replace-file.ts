/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Writes a file whole, through a temporary one, so a crash never leaves half a file.
 *
 * Windows refuses to replace a file while anything has it open, even for the instant another chat
 * or an antivirus needs to read it (`EPERM: operation not permitted, rename`), so the last step is
 * tried again for a moment before it counts as a failure.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

const BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const ATTEMPTS = 12;

export function replaceFile(file: string, text: string): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const temporary = `${file}.${process.pid}.tmp`;
	try {
		fs.writeFileSync(temporary, text, 'utf8');
		for (let attempt = 1; ; attempt++) {
			try {
				fs.renameSync(temporary, file);
				return;
			} catch (error) {
				if (attempt === ATTEMPTS || !BUSY_CODES.has((error as NodeJS.ErrnoException).code ?? '')) {
					throw error;
				}
				Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(10 * 2 ** attempt, 200));
			}
		}
	} catch (error) {
		fs.rmSync(temporary, { force: true });
		throw error;
	}
}
