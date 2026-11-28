/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The askpass helper `git`, `ssh` and `sudo -A` call when a command pi runs needs a password. It
// asks the PiCode window that started pi (`src/askpass.ts`) and prints the answer for the program.
// The answer is never written anywhere else. Run by the editor's binary as Node (see the wrappers).

'use strict';

const net = require('net');

const pipe = process.env.PICODE_ASKPASS_PIPE;
const token = process.env.PICODE_ASKPASS_TOKEN;
const prompt = process.argv.slice(2).join(' ');

if (!pipe || !token) {
	process.exit(1);
}

const socket = net.connect(pipe, () => {
	socket.write(JSON.stringify({ token, prompt }) + '\n');
});
let buffer = '';
socket.setEncoding('utf8');
socket.on('data', chunk => {
	buffer += chunk;
});
socket.on('end', () => {
	try {
		const reply = JSON.parse(buffer.trim());
		if (typeof reply.answer === 'string') {
			process.stdout.write(reply.answer + '\n');
			process.exit(0);
		}
	} catch {
		// Fall through: no answer.
	}
	process.exit(1);
});
socket.on('error', () => process.exit(1));
