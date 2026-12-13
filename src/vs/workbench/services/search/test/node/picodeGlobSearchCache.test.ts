/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The search behind the chat's `@` list is a glob with a cache key. Asking twice for the same name
 * has to answer the same; a plain name still comes from the cache.
 */

import assert from 'assert';
import { test } from 'node:test';
import { URI } from '../../../../../base/common/uri.js';
import { IFileQuery, IRawFileMatch, ISearchEngine, ISearchEngineSuccess, isSerializedFileMatch, QueryType } from '../../common/search.js';
import { SearchService } from '../../node/rawSearchService.js';

let searches = 0;

class OneFile implements ISearchEngine<IRawFileMatch> {
	search(onResult: (match: IRawFileMatch) => void, _onProgress: unknown, done: (error: Error | null, complete: ISearchEngineSuccess) => void): void {
		searches++;
		onResult({ relativePath: 'README.md', searchPath: undefined });
		done(null, { limitHit: false, messages: [], stats: { cmdTime: 0, fileWalkTime: 0, directoriesWalked: 0, filesWalked: 0 } });
	}
	cancel(): void { }
}

async function find(service: SearchService, query: Partial<IFileQuery>): Promise<string[]> {
	const found: string[] = [];
	await service.doFileSearchWithEngine(OneFile, { type: QueryType.File, folderQueries: [{ folder: URI.file('/work') }], sortByScore: true, cacheKey: 'chat', ...query }, progress => {
		for (const item of Array.isArray(progress) ? progress : [progress]) {
			if (isSerializedFileMatch(item)) {
				found.push(item.path);
			}
		}
	});
	return found;
}

test('asking twice for the same file by glob finds it twice', async () => {
	const service = new SearchService();
	const glob = { filePattern: '{**/*R*E*A*D*/**,**/*R*E*A*D*}', shouldGlobMatchFilePattern: true };
	assert.deepStrictEqual(await find(service, glob), ['README.md']);
	assert.deepStrictEqual(await find(service, glob), ['README.md']);
});

test('a plain name is still answered from the cache', async () => {
	const service = new SearchService();
	searches = 0;
	assert.deepStrictEqual(await find(service, { filePattern: 'read' }), ['README.md']);
	assert.deepStrictEqual(await find(service, { filePattern: 'readme' }), ['README.md']);
	assert.strictEqual(searches, 1);
});
