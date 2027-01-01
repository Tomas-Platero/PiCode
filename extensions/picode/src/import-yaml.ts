/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Reads the part of YAML that Hermes's settings and the headers of agent files use: nested maps and
 * lists, one-line lists and maps, quoted and folded texts, and block texts. What it does not know
 * (anchors, tags) is left out instead of guessed, and broken text never throws.
 */

export type YamlValue = string | number | boolean | null | undefined | YamlValue[] | { [key: string]: YamlValue };

interface Line {
	readonly indent: number;
	readonly text: string;
}

const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#[\]{},&*!|>%@`-][^#]*?|-[^\s#][^#]*?):(?:\s+(.*))?$/;
const MAX_DEPTH = 40;

export function parseYaml(text: string): Record<string, YamlValue> {
	const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((line): Line => ({ indent: /^ */.exec(line)![0].length, text: line.trim() }));
	const value = new Reader(lines).block(0, 0);
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
}

class Reader {
	private at = 0;
	private readonly lines: Line[];

	constructor(lines: Line[]) {
		this.lines = lines;
	}

	/** The next line with something on it, without moving past it. */
	private peek(): Line | undefined {
		while (this.at < this.lines.length && (this.lines[this.at].text === '' || this.lines[this.at].text.startsWith('#') || /^(---|\.\.\.)$/.test(this.lines[this.at].text))) {
			this.at += 1;
		}
		return this.lines[this.at];
	}

	/** A map or a list whose lines start at `least` or further in. */
	block(least: number, depth: number): YamlValue {
		const first = this.peek();
		if (first === undefined || first.indent < least || depth > MAX_DEPTH) {
			return null;
		}
		return first.text === '-' || first.text.startsWith('- ') ? this.list(first.indent, depth) : this.map(first.indent, depth);
	}

	private list(indent: number, depth: number): YamlValue[] {
		const items: YamlValue[] = [];
		for (let line = this.peek(); line !== undefined && line.indent === indent && (line.text === '-' || line.text.startsWith('- ')); line = this.peek()) {
			const rest = line.text.slice(1).trim();
			if (rest === '' || rest.startsWith('#')) {
				this.at += 1;
				items.push(this.block(indent + 1, depth + 1));
			} else if (KEY.test(rest) && !/^["'].*["']$/.test(rest)) {
				// `- name: x`: a map that starts on the same line as its dash.
				const inner = indent + (line.text.length - rest.length);
				this.lines[this.at] = { indent: inner, text: rest };
				items.push(this.map(inner, depth + 1));
			} else {
				this.at += 1;
				items.push(this.scalar(rest, indent));
			}
		}
		return items;
	}

	private map(indent: number, depth: number): Record<string, YamlValue> {
		const map: Record<string, YamlValue> = {};
		for (let line = this.peek(); line !== undefined && line.indent >= indent; line = this.peek()) {
			const match = line.indent === indent ? KEY.exec(line.text) : null;
			this.at += 1;
			if (match === null) {
				continue;
			}
			const key = String(simple(match[1]));
			const rest = (match[2] ?? '').trim();
			let value: YamlValue;
			if (rest === '' || rest.startsWith('#')) {
				const next = this.peek();
				// A list may start right under its key, without going further in.
				value = next !== undefined && next.indent === indent && next.text.startsWith('-') && !KEY.test(next.text) || next?.indent === indent && next.text.startsWith('- ') ? this.list(indent, depth + 1) : this.block(indent + 1, depth + 1);
			} else {
				value = this.scalar(rest, indent);
			}
			if (key !== '__proto__' && value !== undefined) {
				map[key] = value;
			}
		}
		return map;
	}

	/** A value that starts after its key or dash and may go on in the lines below, further in. */
	private scalar(start: string, indent: number): YamlValue {
		if (/^[|>][+-]?\d*\s*(#.*)?$/.test(start)) {
			return this.blockText(start.startsWith('>'), indent);
		}
		if (/^[&*!%@`]/.test(start)) {
			while (this.at < this.lines.length && this.peek() !== undefined && this.peek()!.indent > indent) {
				this.at += 1;
			}
			return undefined;
		}
		let text = start;
		const open = /^["'[{]/.test(start);
		while (open ? !closed(text) : true) {
			const next = open ? this.lines[this.at] : this.peek();
			if (next === undefined || (next.indent <= indent && next.text !== '')) {
				break;
			}
			this.at += 1;
			text = open && /\\$/.test(text) ? text.slice(0, -1) + next.text.replace(/^\\ /, ' ') : `${text} ${next.text}`;
		}
		return open && !closed(text) ? undefined : simple(text);
	}

	private blockText(folded: boolean, indent: number): string {
		const taken: Line[] = [];
		while (this.at < this.lines.length && (this.lines[this.at].text === '' || this.lines[this.at].indent > indent)) {
			taken.push(this.lines[this.at]);
			this.at += 1;
		}
		const base = Math.min(...taken.filter(line => line.text !== '').map(line => line.indent));
		const text = taken.map(line => line.text === '' ? '' : ' '.repeat(line.indent - base) + line.text).join('\n').trimEnd();
		return folded ? text.replace(/([^\n])\n(?=[^\n ])/g, '$1 ') : text;
	}
}

/** Where a quoted text or a one-line list ends, or -1 while it is still open. */
function endOf(text: string): number {
	const stack: string[] = [];
	for (let at = 0; at < text.length; at++) {
		const char = text[at];
		if ((char === '"' || char === '\'') && (at === 0 || /[\s,:[{]/.test(text[at - 1]))) {
			let end = at + 1;
			for (; end < text.length; end++) {
				if (char === '"' && text[end] === '\\') {
					end += 1;
				} else if (text[end] === char) {
					if (char === '\'' && text[end + 1] === '\'') {
						end += 1;
						continue;
					}
					break;
				}
			}
			if (end >= text.length) {
				return -1;
			}
			at = end;
		} else if (char === '[' || char === '{') {
			stack.push(char);
		} else if (char === ']' || char === '}') {
			stack.pop();
		}
		if (stack.length === 0) {
			return at;
		}
	}
	return -1;
}

function closed(text: string): boolean {
	return endOf(text) !== -1;
}

/** The parts of a one-line list or map, split by its own commas. */
function parts(inside: string): string[] {
	const found: string[] = [];
	let from = 0;
	let depth = 0;
	let quote = '';
	for (let at = 0; at < inside.length; at++) {
		const char = inside[at];
		if (quote !== '') {
			if (quote === '"' && char === '\\') {
				at += 1;
			} else if (char === quote) {
				quote = '';
			}
		} else if ((char === '"' || char === '\'') && inside.slice(from, at).trim().replace(/^.*:\s+/, '') === '') {
			quote = char;
		} else if (char === '[' || char === '{') {
			depth += 1;
		} else if (char === ']' || char === '}') {
			depth -= 1;
		} else if (char === ',' && depth === 0) {
			found.push(inside.slice(from, at));
			from = at + 1;
		}
	}
	found.push(inside.slice(from));
	return found.map(part => part.trim()).filter(part => part !== '');
}

function simple(raw: string, depth = 0): YamlValue {
	const text = raw.trim();
	if (/^["'[{]/.test(text)) {
		const end = endOf(text);
		if (end === -1 || depth > MAX_DEPTH) {
			return undefined;
		}
		const inside = text.slice(1, end);
		if (text[0] === '\'') {
			return inside.replace(/''/g, '\'');
		}
		if (text[0] === '"') {
			try {
				return JSON.parse(`"${inside.replace(/\\x([0-9a-fA-F]{2})/g, '\\u00$1').replace(/\t/g, '\\t')}"`) as string;
			} catch {
				return inside;
			}
		}
		if (text[0] === '[') {
			return parts(inside).map(part => simple(part, depth + 1));
		}
		const map: Record<string, YamlValue> = {};
		for (const part of parts(inside)) {
			const match = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^:]+):(?:\s*(.*))?$/.exec(part);
			if (match !== null && match[1].trim() !== '__proto__') {
				map[String(simple(match[1], depth + 1))] = simple(match[2] ?? '', depth + 1);
			}
		}
		return map;
	}
	const plain = text.replace(/\s+#.*$/, '');
	if (plain === '' || plain === '~' || plain === 'null') {
		return null;
	}
	if (/^(true|false)$/i.test(plain)) {
		return plain.toLowerCase() === 'true';
	}
	return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(plain) ? Number(plain) : plain;
}
