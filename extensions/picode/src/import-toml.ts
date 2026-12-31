/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Just enough TOML to read Codex's own files (`config.toml`, `agents/*.toml`): tables, dotted and
 * quoted keys, the four string forms, numbers, booleans, arrays and inline tables. Arrays of tables
 * and dates are kept out of the way instead of failing. A line it cannot read is skipped, so one odd
 * setting never hides the rest of the file.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export type TomlValue = string | number | boolean | TomlValue[] | TomlTable;
export interface TomlTable { [key: string]: TomlValue }

const ESCAPES: Readonly<Record<string, string>> = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\' };

function table(): TomlTable {
	return Object.create(null) as TomlTable;
}

function isTable(value: TomlValue | undefined): value is TomlTable {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class Reader {
	private at = 0;
	private readonly text: string;

	constructor(text: string) {
		this.text = text;
	}

	document(): TomlTable {
		const root = table();
		let current = root;
		while (this.at < this.text.length) {
			this.blank(true);
			if (this.at >= this.text.length) {
				break;
			}
			const start = this.at;
			try {
				if (this.text.startsWith('[[', this.at)) {
					// An array of tables: read into a table nobody looks at.
					this.at += 2;
					this.keys();
					this.expect(']]');
					current = table();
				} else if (this.text[this.at] === '[') {
					this.at += 1;
					const keys = this.keys();
					this.expect(']');
					current = this.descend(root, keys);
				} else {
					this.pair(current);
				}
				this.endOfLine();
			} catch {
				this.at = start;
				const next = this.text.indexOf('\n', this.at);
				this.at = next === -1 ? this.text.length : next + 1;
			}
		}
		return root;
	}

	private blank(lines: boolean): void {
		while (this.at < this.text.length) {
			const char = this.text[this.at];
			if (char === ' ' || char === '\t' || (lines && (char === '\n' || char === '\r'))) {
				this.at += 1;
			} else if (char === '#') {
				const next = this.text.indexOf('\n', this.at);
				this.at = next === -1 ? this.text.length : next;
			} else {
				return;
			}
		}
	}

	private endOfLine(): void {
		this.blank(false);
		if (this.at < this.text.length && this.text[this.at] !== '\n' && this.text[this.at] !== '\r') {
			throw new Error('unexpected text');
		}
	}

	private expect(token: string): void {
		this.blank(false);
		if (!this.text.startsWith(token, this.at)) {
			throw new Error(`expected ${token}`);
		}
		this.at += token.length;
	}

	private keys(): string[] {
		const keys: string[] = [];
		do {
			this.blank(false);
			const char = this.text[this.at];
			if (char === '"' || char === '\'') {
				keys.push(this.string());
			} else {
				const match = /^[A-Za-z0-9_-]+/.exec(this.text.slice(this.at, this.at + 256));
				if (match === null) {
					throw new Error('expected a key');
				}
				this.at += match[0].length;
				keys.push(match[0]);
			}
			this.blank(false);
		} while (this.text[this.at] === '.' && ++this.at);
		return keys;
	}

	private descend(from: TomlTable, keys: readonly string[]): TomlTable {
		let current = from;
		for (const key of keys) {
			const next = current[key];
			if (next === undefined) {
				const created = table();
				current[key] = created;
				current = created;
			} else if (isTable(next)) {
				current = next;
			} else {
				throw new Error('the key already has a value');
			}
		}
		return current;
	}

	private pair(into: TomlTable): void {
		const keys = this.keys();
		this.expect('=');
		const value = this.value();
		this.descend(into, keys.slice(0, -1))[keys[keys.length - 1]] = value;
	}

	private value(): TomlValue {
		this.blank(false);
		const char = this.text[this.at];
		if (char === '"' || char === '\'') {
			return this.string();
		}
		if (char === '[') {
			this.at += 1;
			const items: TomlValue[] = [];
			for (this.blank(true); this.text[this.at] !== ']'; this.blank(true)) {
				items.push(this.value());
				this.blank(true);
				if (this.text[this.at] === ',') {
					this.at += 1;
				} else if (this.text[this.at] !== ']') {
					throw new Error('expected , or ]');
				}
			}
			this.at += 1;
			return items;
		}
		if (char === '{') {
			this.at += 1;
			const into = table();
			for (this.blank(true); this.text[this.at] !== '}'; this.blank(true)) {
				this.pair(into);
				this.blank(true);
				if (this.text[this.at] === ',') {
					this.at += 1;
				} else if (this.text[this.at] !== '}') {
					throw new Error('expected , or }');
				}
			}
			this.at += 1;
			return into;
		}
		const match = /^[^\s,\]}#=]+/.exec(this.text.slice(this.at, this.at + 256));
		if (match === null) {
			throw new Error('expected a value');
		}
		this.at += match[0].length;
		if (match[0] === 'true' || match[0] === 'false') {
			return match[0] === 'true';
		}
		const number = Number(match[0].replace(/_/g, ''));
		return Number.isNaN(number) ? match[0] : number;
	}

	private string(): string {
		const quote = this.text[this.at];
		const long = quote.repeat(3);
		if (this.text.startsWith(long, this.at)) {
			this.at += 3;
			if (this.text.startsWith('\r\n', this.at)) {
				this.at += 2;
			} else if (this.text[this.at] === '\n') {
				this.at += 1;
			}
			return this.until(long, quote === '"', true);
		}
		this.at += 1;
		return this.until(quote, quote === '"', false);
	}

	private until(end: string, escapes: boolean, lines: boolean): string {
		let out = '';
		while (this.at < this.text.length) {
			if (this.text.startsWith(end, this.at)) {
				this.at += end.length;
				return out;
			}
			const char = this.text[this.at++];
			if (char === '\n' && !lines) {
				break;
			}
			if (char !== '\\' || !escapes) {
				out += char;
				continue;
			}
			const code = this.text[this.at++];
			if (code === 'u' || code === 'U') {
				const size = code === 'u' ? 4 : 8;
				out += String.fromCodePoint(parseInt(this.text.slice(this.at, this.at + size), 16));
				this.at += size;
			} else if (ESCAPES[code] !== undefined) {
				out += ESCAPES[code];
			} else if (lines && /\s/.test(code)) {
				// A backslash at the end of a line joins it with the next one.
				while (this.at < this.text.length && /\s/.test(this.text[this.at])) {
					this.at += 1;
				}
			} else {
				throw new Error('unknown escape');
			}
		}
		throw new Error('the text does not end');
	}
}

export function parseToml(text: string): TomlTable {
	return new Reader(text).document();
}
