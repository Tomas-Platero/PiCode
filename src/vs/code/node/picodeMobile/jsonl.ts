/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
* Strict JSONL framing for the pi RPC protocol.
*
* Records are delimited by LF only (an optional preceding CR is stripped).
* Do NOT use node:readline: it also splits on U+2028 / U+2029, which can
* legally appear inside JSON strings.
*/
export class JsonlSplitter {
	private buffer = '';

	/** Feed a chunk of text; returns the complete, non-empty lines it finished. */
	push(chunk: string): string[] {
		this.buffer += chunk;
		const lines: string[] = [];
		let index: number;
		while ((index = this.buffer.indexOf("\n")) !== -1) {
			let line = this.buffer.slice(0, index);
			this.buffer = this.buffer.slice(index + 1);
			if (line.endsWith("\r")) line = line.slice(0, -1);
			if (line.length > 0) lines.push(line);
		}
		return lines;
	}

	/** Flush a trailing record that has no terminating LF (e.g. on stream end). */
	flush(): string[] {
		const rest = this.buffer.endsWith("\r") ? this.buffer.slice(0, -1) : this.buffer;
		this.buffer = '';
		return rest.length > 0 ? [rest] : [];
	}
}

export function serializeRecord(record: unknown): string {
	return JSON.stringify(record) + "\n";
}
