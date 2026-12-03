/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { parse, ParseError } from '../../../base/common/json.js';
import { applyEdits, setProperty } from '../../../base/common/jsonEdit.js';
import { appendArgvProperties, repairArgvLocaleComma } from '../picodeArgv.js';

const DEFAULT_ARGV = [
	'// NOTE: Changing this file requires a restart of PiCode.',
	'{',
	'	// Use software rendering instead of hardware accelerated rendering.',
	'	// "disable-hardware-acceleration": true',
	'}'
].join('\n');

const CRASH_LINES = [
	'',
	'	// Allows to disable crash reporting.',
	'	"enable-crash-reporter": false,',
	'',
	'	"crash-reporter-id": "id"'
];

function errorsOf(text: string): ParseError[] {
	const errors: ParseError[] = [];
	parse(text, errors, { allowTrailingComma: true, disallowComments: false });
	return errors;
}

suite('PiCode argv.json', () => {

	test('crash reporter settings after a first-run locale keep the file valid', () => {
		const withLocale = applyEdits(DEFAULT_ARGV, setProperty(DEFAULT_ARGV, ['locale'], 'es', { tabSize: 4, insertSpaces: false, eol: '\n' }));
		const text = appendArgvProperties(withLocale, CRASH_LINES);
		assert.deepStrictEqual(errorsOf(text), []);
		assert.deepStrictEqual(parse(text), { locale: 'es', 'enable-crash-reporter': false, 'crash-reporter-id': 'id' });
	});

	test('the default file without properties still gets the settings', () => {
		const text = appendArgvProperties(DEFAULT_ARGV, CRASH_LINES);
		assert.deepStrictEqual(errorsOf(text), []);
		assert.deepStrictEqual(parse(text), { 'enable-crash-reporter': false, 'crash-reporter-id': 'id' });
	});

	test('a file broken by the old order is repaired', () => {
		const broken = [
			'{',
			'	"locale": "es"',
			'	// "disable-hardware-acceleration": true,',
			'',
			'	"enable-crash-reporter": false,',
			'	"crash-reporter-id": "id"',
			'}'
		].join('\n');
		const repaired = repairArgvLocaleComma(broken);
		assert.ok(repaired);
		assert.deepStrictEqual(errorsOf(repaired), []);
		assert.deepStrictEqual(parse(repaired), { locale: 'es', 'enable-crash-reporter': false, 'crash-reporter-id': 'id' });
	});

	test('a valid file is left alone', () => {
		assert.strictEqual(repairArgvLocaleComma('{\n\t"locale": "es"\n}'), undefined);
	});
});
