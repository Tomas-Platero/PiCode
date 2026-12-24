/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { test } from 'node:test';
import { cloudCall, cloudEntries, directChildren, downloadUrlIn, previewCall, previewOf } from '../src/cloud-files.ts';

test('each service gets its own tool: folders, Drive\'s recent files, and searches', () => {
	assert.deepStrictEqual(cloudCall('dropbox', {}), { tool: 'list_folder', args: { path: '' } });
	assert.deepStrictEqual(cloudCall('dropbox', { folder: 'ns:1//Work', query: ' plan ' }), { tool: 'search', args: { query: 'plan', max_results: 50 } });
	assert.strictEqual(cloudCall('google-drive', {})?.tool, 'list_recent_files');
	assert.deepStrictEqual(cloudCall('google-drive', { query: "Tom's notes" })?.args.query, "title contains 'Tom\\'s notes'");
	assert.strictEqual(cloudCall('slack', {}), undefined);
});

test('a Dropbox answer reads into folders first, with sizes and dates', () => {
	const answer = { content: [{ type: 'text', text: JSON.stringify({ entries: [
		{ file_id: 'id:2', name: 'b.txt', object_type: 'file', path: 'ns:1//b.txt', file: { size: 17 }, modified_time: '2026-12-23T15:42:39Z' },
		{ file_id: 'id:1', name: 'Work', object_type: 'folder', path: 'ns:1//Work', folder: {} },
	] }) }] };
	assert.deepStrictEqual(cloudEntries(answer), [
		{ id: 'id:1', name: 'Work', folder: true, path: 'ns:1//Work' },
		{ id: 'id:2', name: 'b.txt', folder: false, path: 'ns:1//b.txt', modified: '2026-12-23T15:42:39Z', size: 17 },
	]);
});

test('a Drive answer in structured content reads too, and rows without an id are skipped', () => {
	const answer = { structuredContent: { files: [
		{ id: 'f1', title: 'Plan', mimeType: 'application/vnd.google-apps.folder' },
		{ id: 'f2', title: 'notes.txt', mimeType: 'text/plain', fileSize: '120', modifiedTime: '2026-12-01T00:00:00Z' },
		{ title: 'broken' },
	] } };
	assert.deepStrictEqual(cloudEntries(answer).map(entry => [entry.name, entry.folder, entry.size]), [['Plan', true, undefined], ['notes.txt', false, 120]]);
	assert.deepStrictEqual(cloudEntries({ content: [{ type: 'text', text: 'not json' }] }), []);
});

test('only a folder\'s own entries stay, not the deeper mounts Dropbox adds', () => {
	const entry = (path: string) => ({ id: path, name: path, folder: true, path });
	const listed = [entry('ns:1//Apps'), entry('ns:1//Apps/Tool'), entry('ns:1//Photos')];
	assert.deepStrictEqual(directChildren(listed).map(item => item.path), ['ns:1//Apps', 'ns:1//Photos']);
	assert.deepStrictEqual(directChildren(listed, 'ns:1//Apps').map(item => item.path), ['ns:1//Apps/Tool']);
});

test('previews: text for documents, the bytes for small images, nothing for audio or big images', () => {
	const file = (name: string, size = 100) => ({ id: 'id:9', name, folder: false, path: `/${name}`, size });
	assert.deepStrictEqual(previewCall('dropbox', file('notes.txt')), { tool: 'get_file_content', args: { path_or_file_id: 'id:9' }, image: false });
	assert.deepStrictEqual(previewCall('dropbox', file('photo.PNG')), { tool: 'download_link', args: { entries: ['id:9'] }, image: true });
	assert.deepStrictEqual(previewCall('google-drive', file('plan.pdf'))?.tool, 'read_file_content');
	assert.strictEqual(previewCall('dropbox', file('song.ogg')), undefined);
	assert.strictEqual(previewCall('dropbox', file('huge.jpg', 50 * 1024 * 1024)), undefined);
	assert.strictEqual(previewCall('dropbox', { ...file('Work'), folder: true }), undefined);
});

test('a preview answer reads into text, an image, or nothing', () => {
	const text = previewOf({ id: 'a', name: 'a.txt', folder: false, path: 'a' }, { structuredContent: { content: 'Hola desde picode\n', content_link: 'https://x', status: 'success' } });
	assert.deepStrictEqual(text, { kind: 'text', text: 'Hola desde picode\n', more: false });
	const image = previewOf({ id: 'b', name: 'b.png', folder: false, path: 'b' }, {}, new Uint8Array([137, 80, 78, 71]));
	assert.deepStrictEqual(image, { kind: 'image', dataUrl: 'data:image/png;base64,iVBORw==' });
	const long = previewOf({ id: 'c', name: 'c.md', folder: false, path: 'c' }, { content: [{ type: 'text', text: 'x'.repeat(5000) }] });
	assert.strictEqual(long.kind === 'text' && long.more && long.text.length, 4000);
	assert.deepStrictEqual(previewOf({ id: 'd', name: 'd.png', folder: false, path: 'd' }, { content: [] }), { kind: 'none' });
	assert.strictEqual(downloadUrlIn({ structuredContent: { entries: [{ download_url: 'https://dl.example/file' }] } }), 'https://dl.example/file');
});
