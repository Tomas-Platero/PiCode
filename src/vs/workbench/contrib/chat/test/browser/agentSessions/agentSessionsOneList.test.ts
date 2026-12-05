/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../../../base/test/common/utils.js';
import { AgentSessionProviders } from '../../../browser/agentSessions/agentSessions.js';
import { AgentSessionStatus } from '../../../browser/agentSessions/agentSessionsModel.js';
import { DEFAULT_EXCLUDES, normalizedExcludes, PI_TRANSCRIPT_SESSION_PROVIDER, RETIRED_SESSION_PROVIDERS } from '../../../browser/agentSessions/agentSessionsFilter.js';
import { IAgentSession } from '../../../browser/agentSessions/agentSessionsModel.js';
import { isListedSession } from '../../../../picode/browser/picodeAgentSearch.js';

/**
 * The owner retired the whole question of which list the panel shows.
 * The panel shows **the one list** — pi's own transcripts, which are the conversations — and the
 * retired provider (`Local`, the editor's duplicate record) never appears and is never offered
 * as a filter.
 */
suite('Agent Sessions Filter — one list, no filter', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('the one list is pi’s transcripts, and only pi’s', () => {
		// The retired providers start excluded and pi starts visible; nothing else starts hidden.
		assert.deepStrictEqual([...DEFAULT_EXCLUDES.providers].sort(), [...RETIRED_SESSION_PROVIDERS].sort());
		assert.ok(!DEFAULT_EXCLUDES.providers.includes(PI_TRANSCRIPT_SESSION_PROVIDER));
	});

	test('pi can never be hidden, however the filter was stored', () => {
		// An install that still offered the provider toggles may have stored `pi` hidden and a
		// retired provider visible; normalization must undo both, not trust the stored state.
		const stored = normalizedExcludes({
			providers: [PI_TRANSCRIPT_SESSION_PROVIDER, AgentSessionProviders.AgentHostCopilot],
			states: [],
			archived: true,
			read: false,
			repositoryGroupCapped: true,
		});
		assert.ok(!stored.providers.includes(PI_TRANSCRIPT_SESSION_PROVIDER));
		for (const retired of RETIRED_SESSION_PROVIDERS) {
			assert.ok(stored.providers.includes(retired));
		}
		// A provider the one-list rule says nothing about keeps its own stored state.
		assert.ok(stored.providers.includes(AgentSessionProviders.AgentHostCopilot));
	});

	test('the stored state is carried through, not replaced', () => {
		// Normalization only fixes the providers; the state toggles are the owner's own choices.
		const stored = normalizedExcludes({
			providers: [],
			states: [AgentSessionStatus.Failed],
			archived: false,
			read: true,
			repositoryGroupCapped: false,
		});
		assert.deepStrictEqual(stored.states, [AgentSessionStatus.Failed]);
		assert.strictEqual(stored.archived, false);
		assert.strictEqual(stored.read, true);
		assert.strictEqual(stored.repositoryGroupCapped, false);
	});

	test('search, Ctrl+P and the inbox list each conversation once', () => {
		// Every chat has a pi transcript and the editor's own `Local` record; only the transcript is listed.
		const session = (providerType: string, archived = false) => ({ providerType, isArchived: () => archived }) as unknown as IAgentSession;
		assert.strictEqual(isListedSession(session(PI_TRANSCRIPT_SESSION_PROVIDER)), true);
		for (const retired of RETIRED_SESSION_PROVIDERS) {
			assert.strictEqual(isListedSession(session(retired)), false);
		}
		assert.strictEqual(isListedSession(session(PI_TRANSCRIPT_SESSION_PROVIDER, true)), false);
	});
});
