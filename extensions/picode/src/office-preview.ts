/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Reads CSV, Excel (`.xlsx`) and Word (`.docx`) files so PiCode can show them without another
 * program. A simple reading, not a faithful one: text, tables, headings, lists and pictures.
 * Everything that comes out of a file is escaped; the file never supplies markup.
 */

import { inflateRawSync } from 'node:zlib';

export const MAX_ROWS = 1000;
const MAX_COLUMNS = 60;
const MAX_SHEETS = 20;
/** One unpacked part of a document; a file that claims more is refused. */
const MAX_PART_BYTES = 40 * 1024 * 1024;
const MAX_PICTURE_BYTES = 3 * 1024 * 1024;
const MAX_ALL_PICTURES_BYTES = 12 * 1024 * 1024;

export function escapeText(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// -- CSV ------------------------------------------------------------------------------------------

/** The separator the first line uses most: Excel writes `;` where the comma is the decimal mark. */
function separatorOf(text: string): string {
	const first = text.slice(0, text.indexOf('\n') + 1 || text.length).replace(/"[^"]*"/g, '');
	const count = (mark: string): number => first.split(mark).length - 1;
	return [';', '\t'].reduce((best, mark) => count(mark) > count(best) ? mark : best, ',');
}

export function csvRows(text: string, maxRows = MAX_ROWS): string[][] {
	const source = text.replace(/^﻿/, '');
	const separator = separatorOf(source);
	const rows: string[][] = [];
	let row: string[] = [];
	let value = '';
	let quoted = false;
	for (let i = 0; i < source.length && rows.length < maxRows; i++) {
		const char = source[i];
		if (quoted) {
			if (char !== '"') {
				value += char;
			} else if (source[i + 1] === '"') {
				value += '"';
				i++;
			} else {
				quoted = false;
			}
		} else if (char === '"' && value === '') {
			quoted = true;
		} else if (char === separator) {
			row.push(value);
			value = '';
		} else if (char === '\n') {
			row.push(value);
			rows.push(row);
			row = [];
			value = '';
		} else if (char !== '\r') {
			value += char;
		}
	}
	if (rows.length < maxRows && (value !== '' || row.length > 0)) {
		rows.push([...row, value]);
	}
	return rows;
}

export function tableHtml(rows: readonly (readonly string[])[]): string {
	const width = Math.min(MAX_COLUMNS, rows.reduce((most, row) => Math.max(most, row.length), 0));
	const body = rows.map(row => `<tr>${Array.from({ length: width }, (_, i) => `<td>${escapeText(row[i] ?? '')}</td>`).join('')}</tr>`);
	return `<table>${body.join('')}</table>`;
}

// -- Zip and XML ----------------------------------------------------------------------------------

/** The parts of a zip file, unpacked when asked for. */
function openZip(bytes: Buffer): (name: string) => Buffer | undefined {
	let end = bytes.length - 22;
	while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) {
		end--;
	}
	if (end < 0) {
		throw new Error('Not a zip file');
	}
	const entries = new Map<string, { method: number; size: number; offset: number }>();
	let at = bytes.readUInt32LE(end + 16);
	for (let i = 0, count = bytes.readUInt16LE(end + 10); i < count; i++) {
		const nameLength = bytes.readUInt16LE(at + 28);
		entries.set(bytes.toString('utf8', at + 46, at + 46 + nameLength), {
			method: bytes.readUInt16LE(at + 10),
			size: bytes.readUInt32LE(at + 20),
			offset: bytes.readUInt32LE(at + 42),
		});
		at += 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
	}
	return name => {
		const entry = entries.get(name);
		if (entry === undefined) {
			return undefined;
		}
		const start = entry.offset + 30 + bytes.readUInt16LE(entry.offset + 26) + bytes.readUInt16LE(entry.offset + 28);
		const data = bytes.subarray(start, start + entry.size);
		return entry.method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_PART_BYTES });
	};
}

interface XmlNode {
	readonly tag: string;
	readonly attributes: Record<string, string>;
	readonly children: (XmlNode | string)[];
}

function decode(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, name: string) => {
		if (name[0] !== '#') {
			return { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }[name.toLowerCase()] ?? whole;
		}
		const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
		return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
	});
}

/** Enough XML for what Office writes. Namespace prefixes are dropped: `w:p` is `p`. */
function parseXml(source: string): XmlNode {
	const root: XmlNode = { tag: '', attributes: {}, children: [] };
	const open: XmlNode[] = [root];
	for (const match of source.matchAll(/<(\/?)([^\s/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|<[!?][^>]*>|([^<]+)/g)) {
		const [, closing, name, rawAttributes, selfClosing, text] = match;
		if (text !== undefined) {
			open[open.length - 1].children.push(decode(text));
		} else if (name === undefined) {
			continue;
		} else if (closing) {
			if (open.length > 1) {
				open.pop();
			}
		} else {
			const attributes: Record<string, string> = {};
			for (const [, key, double, single] of rawAttributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
				attributes[key.slice(key.indexOf(':') + 1)] = decode(double ?? single);
				if (key.startsWith('r:')) {
					attributes[key] = decode(double ?? single);
				}
			}
			const node: XmlNode = { tag: name.slice(name.indexOf(':') + 1), attributes, children: [] };
			open[open.length - 1].children.push(node);
			if (!selfClosing) {
				open.push(node);
			}
		}
	}
	return root;
}

function elements(node: XmlNode): XmlNode[] {
	return node.children.filter((child): child is XmlNode => typeof child !== 'string');
}

function find(node: XmlNode, tag: string): XmlNode | undefined {
	for (const child of elements(node)) {
		const found = child.tag === tag ? child : find(child, tag);
		if (found !== undefined) {
			return found;
		}
	}
	return undefined;
}

function findAll(node: XmlNode, tag: string, into: XmlNode[] = []): XmlNode[] {
	for (const child of elements(node)) {
		if (child.tag === tag) {
			into.push(child);
		} else {
			findAll(child, tag, into);
		}
	}
	return into;
}

function textOf(node: XmlNode): string {
	return node.children.map(child => typeof child === 'string' ? child : textOf(child)).join('');
}

function xmlPart(part: (name: string) => Buffer | undefined, name: string): XmlNode | undefined {
	const bytes = part(name);
	return bytes === undefined ? undefined : parseXml(bytes.toString('utf8'));
}

/** `Id` → target, from a `.rels` part. */
function relations(rels: XmlNode | undefined): Map<string, string> {
	return new Map(rels === undefined ? [] : findAll(rels, 'Relationship').map(node => [node.attributes['Id'], node.attributes['Target']]));
}

// -- Excel ----------------------------------------------------------------------------------------

export interface Sheet {
	readonly name: string;
	readonly rows: string[][];
	readonly cut: boolean;
}

type CellStyle = 'plain' | 'date' | 'percent';

function cellStyles(styles: XmlNode | undefined): CellStyle[] {
	if (styles === undefined) {
		return [];
	}
	const codes = new Map(findAll(styles, 'numFmt').map(node => [Number(node.attributes['numFmtId']), node.attributes['formatCode'] ?? '']));
	const list = find(styles, 'cellXfs');
	return (list === undefined ? [] : elements(list)).map(node => {
		const id = Number(node.attributes['numFmtId']);
		// Text between quotes or brackets in a format is a label, not a date part.
		const code = (codes.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]/g, '');
		if (id === 9 || id === 10 || code.includes('%')) {
			return 'percent';
		}
		return (id >= 14 && id <= 17) || id === 22 || /[yd]/i.test(code) ? 'date' : 'plain';
	});
}

/** Excel counts days from the end of 1899. */
function dateOf(serial: number): string {
	const iso = new Date(Math.round((serial - 25569) * 86_400_000)).toISOString();
	return serial % 1 === 0 ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

/** `C7` → 2. */
function columnOf(reference: string): number {
	let column = 0;
	for (const letter of /^[A-Z]*/.exec(reference)![0]) {
		column = column * 26 + letter.charCodeAt(0) - 64;
	}
	return column - 1;
}

function cellText(cell: XmlNode, shared: readonly string[], styles: readonly CellStyle[]): string {
	const type = cell.attributes['t'];
	if (type === 'inlineStr') {
		return findAll(cell, 't').map(textOf).join('');
	}
	const node = elements(cell).find(child => child.tag === 'v');
	const value = node === undefined ? '' : textOf(node);
	if (value === '') {
		return '';
	}
	if (type === 's') {
		return shared[Number(value)] ?? '';
	}
	if (type === 'b') {
		return value === '1' ? 'TRUE' : 'FALSE';
	}
	if (type !== undefined && type !== 'n') {
		return value;
	}
	const number = Number(value);
	const style = styles[Number(cell.attributes['s'] ?? 0)] ?? 'plain';
	if (!Number.isFinite(number)) {
		return value;
	}
	if (style === 'percent') {
		return `${Number((number * 100).toFixed(2))}%`;
	}
	if (style === 'date' && number > 0 && number < 2_958_466) {
		return dateOf(number);
	}
	// 0.1 + 0.2 reads 0.3, as it does in Excel.
	return String(Number(number.toPrecision(15)));
}

export function xlsxSheets(bytes: Buffer): Sheet[] {
	const part = openZip(bytes);
	const workbook = xmlPart(part, 'xl/workbook.xml');
	if (workbook === undefined) {
		throw new Error('Not a spreadsheet');
	}
	const targets = relations(xmlPart(part, 'xl/_rels/workbook.xml.rels'));
	const strings = xmlPart(part, 'xl/sharedStrings.xml');
	const shared = strings === undefined ? [] : findAll(strings, 'si').map(item => elements(item)
		// `rPh` is the pronunciation of the text above it, not more text.
		.filter(child => child.tag !== 'rPh')
		.map(child => child.tag === 't' ? textOf(child) : findAll(child, 't').map(textOf).join(''))
		.join(''));
	const styles = cellStyles(xmlPart(part, 'xl/styles.xml'));
	return findAll(workbook, 'sheet').slice(0, MAX_SHEETS).map(entry => {
		const target = targets.get(entry.attributes['r:id']) ?? '';
		const sheet = xmlPart(part, target.startsWith('/') ? target.slice(1) : `xl/${target}`);
		const rows: string[][] = [];
		let cut = false;
		for (const row of sheet === undefined ? [] : findAll(sheet, 'row')) {
			const index = Number(row.attributes['r'] ?? rows.length + 1) - 1;
			if (index >= MAX_ROWS) {
				cut = true;
				break;
			}
			while (rows.length < index) {
				rows.push([]);
			}
			const values: string[] = [];
			for (const cell of elements(row).filter(child => child.tag === 'c')) {
				const column = cell.attributes['r'] === undefined ? values.length : columnOf(cell.attributes['r']);
				if (column < 0 || column >= MAX_COLUMNS) {
					cut = true;
					continue;
				}
				while (values.length < column) {
					values.push('');
				}
				values[column] = cellText(cell, shared, styles);
			}
			rows.push(values);
		}
		return { name: entry.attributes['name'] ?? '', rows, cut };
	});
}

// -- Word -----------------------------------------------------------------------------------------

const PICTURE_TYPES: Readonly<Record<string, string>> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };

interface DocContext {
	/** Style id → heading level. */
	readonly headings: ReadonlyMap<string, number>;
	readonly picture: (relationId: string) => string;
}

function isOn(properties: XmlNode | undefined, tag: string): boolean {
	const node = properties === undefined ? undefined : elements(properties).find(child => child.tag === tag);
	return node !== undefined && !['0', 'false', 'none'].includes(node.attributes['val'] ?? '');
}

function runHtml(run: XmlNode, context: DocContext): string {
	let html = '';
	for (const child of elements(run)) {
		if (child.tag === 't') {
			html += escapeText(textOf(child));
		} else if (child.tag === 'tab') {
			html += '&emsp;';
		} else if (child.tag === 'br') {
			html += '<br>';
		} else if (child.tag === 'drawing') {
			html += findAll(child, 'blip').map(blip => context.picture(blip.attributes['r:embed'] ?? blip.attributes['embed'])).join('');
		}
	}
	if (html === '') {
		return '';
	}
	const properties = elements(run).find(child => child.tag === 'rPr');
	for (const [tag, element] of [['u', 'u'], ['i', 'em'], ['b', 'strong']] as const) {
		if (isOn(properties, tag)) {
			html = `<${element}>${html}</${element}>`;
		}
	}
	return html;
}

/** The runs of a paragraph, wherever they sit (links, tracked insertions, content controls). */
function inlineHtml(node: XmlNode, context: DocContext): string {
	return elements(node).map(child => {
		if (child.tag === 'r') {
			return runHtml(child, context);
		}
		return child.tag === 'pPr' || child.tag === 'del' ? '' : inlineHtml(child, context);
	}).join('');
}

function blocksHtml(node: XmlNode, context: DocContext): string {
	let html = '';
	let inList = false;
	for (const child of elements(node)) {
		const properties = elements(child).find(entry => entry.tag === 'pPr');
		const listItem = child.tag === 'p' && properties !== undefined && find(properties, 'numPr') !== undefined;
		if (inList && !listItem) {
			html += '</ul>';
			inList = false;
		}
		if (child.tag === 'p') {
			const text = inlineHtml(child, context);
			const style = properties === undefined ? undefined : find(properties, 'pStyle')?.attributes['val'];
			const level = style === undefined ? undefined : context.headings.get(style);
			if (listItem) {
				html += `${inList ? '' : '<ul>'}<li>${text}</li>`;
				inList = true;
			} else if (text !== '') {
				html += level === undefined ? `<p>${text}</p>` : `<h${level}>${text}</h${level}>`;
			}
		} else if (child.tag === 'tbl') {
			const rows = elements(child).filter(entry => entry.tag === 'tr').map(row =>
				`<tr>${elements(row).filter(entry => entry.tag === 'tc').map(cell => `<td>${blocksHtml(cell, context)}</td>`).join('')}</tr>`);
			html += `<table>${rows.join('')}</table>`;
		} else if (child.tag === 'sdt' || child.tag === 'sdtContent' || child.tag === 'ins') {
			html += blocksHtml(child, context);
		}
	}
	return inList ? `${html}</ul>` : html;
}

/** Heading styles by their built-in name: the id is translated by Word (`Ttulo1`), the name is not. */
function headingStyles(styles: XmlNode | undefined): Map<string, number> {
	const headings = new Map<string, number>();
	for (const style of styles === undefined ? [] : findAll(styles, 'style')) {
		const name = find(style, 'name')?.attributes['val']?.toLowerCase() ?? '';
		const level = name === 'title' ? 1 : Number(/^heading ([1-6])$/.exec(name)?.[1] ?? 0);
		if (level > 0) {
			headings.set(style.attributes['styleId'], level);
		}
	}
	return headings;
}

/** The body of a Word document as HTML. */
export function docxHtml(bytes: Buffer): string {
	const part = openZip(bytes);
	const document = xmlPart(part, 'word/document.xml');
	const body = document === undefined ? undefined : find(document, 'body');
	if (body === undefined) {
		throw new Error('Not a Word document');
	}
	const targets = relations(xmlPart(part, 'word/_rels/document.xml.rels'));
	let pictureBytes = 0;
	return blocksHtml(body, {
		headings: headingStyles(xmlPart(part, 'word/styles.xml')),
		picture: id => {
			const target = targets.get(id);
			const type = target === undefined ? undefined : PICTURE_TYPES[target.slice(target.lastIndexOf('.') + 1).toLowerCase()];
			const data = type === undefined ? undefined : part(target!.startsWith('/') ? target!.slice(1) : `word/${target}`);
			if (data === undefined || data.length > MAX_PICTURE_BYTES || pictureBytes + data.length > MAX_ALL_PICTURES_BYTES) {
				return '';
			}
			pictureBytes += data.length;
			return `<img alt="" src="data:${type};base64,${data.toString('base64')}">`;
		},
	});
}
