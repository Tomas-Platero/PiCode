/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Spreadsheets and Word documents are shown inside PiCode: read from their bytes (they are zip
 * files of XML) and turned into plain, escaped HTML. Nothing in the file may become markup or code.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { csvRows, docxHtml, tableHtml, xlsxSheets } from '../src/office-preview.ts';

function zip(files: Record<string, string>): Buffer {
	const parts: Buffer[] = [];
	const directory: Buffer[] = [];
	let offset = 0;
	for (const [name, content] of Object.entries(files)) {
		const raw = Buffer.from(content, 'utf8');
		const data = deflateRawSync(raw);
		const nameBytes = Buffer.from(name, 'utf8');
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(8, 8);
		local.writeUInt32LE(crc32(raw), 14);
		local.writeUInt32LE(data.length, 18);
		local.writeUInt32LE(raw.length, 22);
		local.writeUInt16LE(nameBytes.length, 26);
		parts.push(local, nameBytes, data);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(8, 10);
		central.writeUInt32LE(crc32(raw), 16);
		central.writeUInt32LE(data.length, 20);
		central.writeUInt32LE(raw.length, 24);
		central.writeUInt16LE(nameBytes.length, 28);
		central.writeUInt32LE(offset, 42);
		directory.push(central, nameBytes);
		offset += 30 + nameBytes.length + data.length;
	}
	const index = Buffer.concat(directory);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(Object.keys(files).length, 8);
	end.writeUInt16LE(Object.keys(files).length, 10);
	end.writeUInt32LE(index.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...parts, index, end]);
}

test('csv: quotes, commas inside a value and line breaks inside quotes', () => {
	assert.deepEqual(csvRows('name,note\r\n"Ana, B","said ""hi""\nbye"\r\n'), [['name', 'note'], ['Ana, B', 'said "hi"\nbye']]);
});

test('csv: a semicolon file (Spanish Excel) is split on semicolons', () => {
	assert.deepEqual(csvRows('a;b;c\n1,5;2;3\n'), [['a', 'b', 'c'], ['1,5', '2', '3']]);
});

test('xlsx: every sheet by name, with shared texts, numbers, gaps, dates and percentages', () => {
	const sheets = xlsxSheets(zip({
		'xl/workbook.xml': '<workbook><sheets><sheet name="Sales &amp; more" sheetId="1" r:id="rId1"/><sheet name="Empty" sheetId="2" r:id="rId2"/></sheets></workbook>',
		'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
		'xl/sharedStrings.xml': '<sst><si><t>Month</t></si><si><r><t>To</t></r><r><t>tal</t></r></si></sst>',
		'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>',
		'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" s="1"><v>46082</v></c><c r="B3" s="2"><v>0.25</v></c><c r="C3" t="inlineStr"><is><t>ok</t></is></c><c r="D3" t="b"><v>1</v></c></row></sheetData></worksheet>',
		'xl/worksheets/sheet2.xml': '<worksheet><sheetData/></worksheet>',
	}));
	assert.deepEqual(sheets.map(sheet => sheet.name), ['Sales & more', 'Empty']);
	assert.deepEqual(sheets[0].rows, [['Month', '', 'Total'], [], ['2026-03-01', '25%', 'ok', 'TRUE']]);
	assert.deepEqual(sheets[1].rows, []);
});

test('a long table is cut and says so', () => {
	const rows = csvRows(Array.from({ length: 20 }, (_, index) => String(index)).join('\n'), 5);
	assert.equal(rows.length, 5);
});

test('cell text is never markup', () => {
	const html = tableHtml([['<img src=x onerror=alert(1)>']]);
	assert.ok(!html.includes('<img'));
	assert.ok(html.includes('&lt;img'));
});

test('docx: headings by style name, bold and italics, lists, tables; deleted text stays out', () => {
	const html = docxHtml(zip({
		'word/styles.xml': '<w:styles><w:style w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style></w:styles>',
		'word/document.xml': '<w:document><w:body>'
			+ '<w:p><w:pPr><w:pStyle w:val="Ttulo1"/></w:pPr><w:r><w:t>Brief</w:t></w:r></w:p>'
			+ '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Bold </w:t></w:r><w:r><w:rPr><w:i/><w:b w:val="0"/></w:rPr><w:t>slant</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>'
			+ '<w:p><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>one</w:t></w:r></w:p>'
			+ '<w:p><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr><w:hyperlink><w:r><w:t>two</w:t></w:r></w:hyperlink></w:p>'
			+ '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>cell &lt;b&gt;</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
			+ '</w:body></w:document>',
	}));
	assert.equal(html, '<h1>Brief</h1><p><strong>Bold </strong><em>slant</em></p><ul><li>one</li><li>two</li></ul><table><tr><td><p>cell &lt;b&gt;</p></td></tr></table>');
});

test('a file that is not really a document throws instead of showing rubbish', () => {
	assert.throws(() => docxHtml(Buffer.from('not a zip')));
	assert.throws(() => xlsxSheets(zip({ 'other.txt': 'x' })));
});
