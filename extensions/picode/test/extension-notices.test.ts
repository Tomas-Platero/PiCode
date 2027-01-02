/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The notices the chat does not show, run on its own.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAgentModelsNotice, isExpectedHelperNotice, isSessionTransportNotice, isSkillRegistryNotice, isStartupHousekeepingNotice, styledExtensionNotice } from '../src/extension-notices.ts';

test('the notice about the helper program that the product does not install is dropped', () => {
	const notice = 'Gentle AI: receipt-driven-development status is unavailable: native `gentle-ai review mode status` failed (package-local-binary-missing): package-local-binary-missing: Gentle AI v4.2.0 is not installed at D:\\x\\gentle-ai.exe. If GENTLE_PI_SKIP_GENTLE_AI_INSTALL is set, remove or unset it.';
	assert.equal(isExpectedHelperNotice(notice), true);
	assert.equal(isExpectedHelperNotice('Gentle AI v4.2.0 is not installed at C:\\somewhere'), true);
});

test('every other notice is shown', () => {
	assert.equal(isExpectedHelperNotice('Skill registry refreshed (41 skills)'), false);
	assert.equal(isExpectedHelperNotice('Gentle AI activity push failed: boom'), false);
	assert.equal(isExpectedHelperNotice(''), false);
});

test('gentle-pi\'s start-up housekeeping report is not shown', () => {
	assert.equal(isStartupHousekeepingNotice('el Gentleman applied saved model config to 6 agent(s). Global delegation/review assets ready: 10 new agent(s), 1 new chain(s), 2 new support file(s).'), true);
	assert.equal(isStartupHousekeepingNotice('Global delegation/review assets ready: 2 new agent(s)'), true);
	assert.equal(isStartupHousekeepingNotice('Applied saved model config to 1 agent(s).'), true);
});

test('a notice that asks for something is still shown', () => {
	assert.equal(isStartupHousekeepingNotice('Gentle AI activity push failed: boom'), false);
	assert.equal(isStartupHousekeepingNotice('Skill registry refreshed (41 skills)'), false);
	assert.equal(isStartupHousekeepingNotice(''), false);
});

test('agents\' models that could not be put back are a notice for the log', () => {
	assert.equal(isAgentModelsNotice('el Gentleman model config sweep failed: EPERM: operation not permitted, rename \'C:\\p\\agents\\.67ad.tmp\' -> \'C:\\p\\agents\\review-reliability.md\''), true);
	assert.equal(isAgentModelsNotice('el Gentleman skipped model config because models.json is invalid JSON or not an object.'), false, 'that one can be fixed by the person');
});

test('a failed start of the channel between sessions is a notice for the log', () => {
	assert.equal(isSessionTransportNotice('Session transport startup failed: phase=start class=rejected code=protocol lastStartupMarker=script-entered bootstrap=diagnostic-other.'), true);
	assert.equal(isSessionTransportNotice('Session transport startup failed: phase=listener diagnostics=unavailable.'), true);
	assert.equal(isSessionTransportNotice('Session message could not be delivered'), false);
	assert.equal(isSessionTransportNotice(''), false);
});

test('the note that a chat started with its profile and nothing changed is dropped', () => {
	assert.equal(isStartupHousekeepingNotice('el Gentleman started with profile "current".\nprofile "current" has no orchestrator model; this session keeps its current model.'), true);
	assert.equal(isStartupHousekeepingNotice('el Gentleman started with profile "work".'), true);
});

test('the note that a profile moved the chat to another model, or could not, is still shown', () => {
	assert.equal(isStartupHousekeepingNotice('el Gentleman started with profile "work".\nThis session now runs on openai/gpt-5 · high.'), false);
	assert.equal(isStartupHousekeepingNotice('el Gentleman started with profile "work".\nopenai/gpt-5 is not in the model catalog; this session keeps its current model.'), false);
	assert.equal(isStartupHousekeepingNotice('el Gentleman started with profile "work".\nno authentication is configured for openai; this session keeps its current model.'), false);
});

test('a one-line notice is shown in bold', () => {
	assert.equal(styledExtensionNotice('Skill registry refreshed (18 skills)'), '**Skill registry refreshed (18 skills)**');
});

test('a report keeps its order: sections, their rows and the closing lines stay where the extension put them (/nan-usage)', () => {
	const report = [
		'💳 Credits',
		'  [███░░░░░░░░░░░░░░░░░] 13.7% used · 956.7 / 7000 (6043.3 remaining)',
		'  Period: 2026-11-19 → 2026-12-19 UTC',
		'⏱️  Next billing reset: 2026-11-30 UTC (1d 7h 42m 56s)',
		'⚡ Usage',
		'  deepseek-v4-flash · 2415.0M in / 903.0M cached / 9.9M out · 777.5 (cr)',
		'  glm5.3 · 7.5M in / 6.9M cached / 0.1M out · 105.2 (cr)',
		'Total credits consumed: 1403.2 (cr)',
		'💡 Source: GET /v1/usage',
	].join('\n');
	assert.equal(styledExtensionNotice(report), [
		'**💳 Credits**',
		'',
		'- [███░░░░░░░░░░░░░░░░░] 13.7% used · 956.7 / 7000 (6043.3 remaining)',
		'- Period: 2026-11-19 → 2026-12-19 UTC',
		'- ⏱️  Next billing reset: 2026-11-30 UTC (1d 7h 42m 56s)',
		'',
		'**⚡ Usage**',
		'',
		'- deepseek-v4-flash · 2415.0M in / 903.0M cached / 9.9M out · 777.5 (cr)',
		'- glm5.3 · 7.5M in / 6.9M cached / 0.1M out · 105.2 (cr)',
		'- Total credits consumed: 1403.2 (cr)',
		'- 💡 Source: GET `/v1/usage`',
	].join('\n'));
});

test('a status keeps its rows as a list and its advice after them, with commands as code (/nan-mcp status)', () => {
	const status = [
		'nan-mcp-server bridge: enabled — default (bridge is enabled by default), registered (native).',
		'  Media spawn command: npx -y nan-mcp-server@1.5.0.',
		'  API key: resolved.',
		'Configure with /nan-mcp enable|disable [nan-mcp-server]; no target for the media server.',
	].join('\n');
	assert.equal(styledExtensionNotice(status), [
		'**nan-mcp-server bridge: enabled — default (bridge is enabled by default), registered (native).**',
		'',
		'- Media spawn command: npx -y nan-mcp-server@1.5.0.',
		'- API key: resolved.',
		'',
		'Configure with `/nan-mcp` enable|disable [nan-mcp-server]; no target for the media server.',
	].join('\n'));
});

test('the old shape still reads the same: a heading, its rows, then what to run', () => {
	assert.equal(styledExtensionNotice('Cache stats:\nhits: 10\nmisses: 2\nRun /cache-reset to start over.'), [
		'**Cache stats**',
		'',
		'- hits: 10',
		'- misses: 2',
		'',
		'Run `/cache-reset` to start over.',
	].join('\n'));
});

test('a plain line that looks like markdown is not turned into a heading or a list', () => {
	assert.equal(styledExtensionNotice('Done\n# not a heading\n1. not a list'), '**Done**\n\n\# not a heading\n\n1\. not a list');
});

test('the skills list another chat was writing is not a problem to tell', () => {
	assert.equal(isSkillRegistryNotice('Skill registry is unavailable: .atl/skill-registry.md is not writable (EPERM). Restore write access, then run /skill-registry:refresh.'), true);
	assert.equal(isSkillRegistryNotice('Skill registry refreshed (7 skills)'), true);
	assert.equal(isSkillRegistryNotice('Skill registry: 7 skill(s) written to .atl/skill-registry.md'), false, 'the answer to the command');
});
