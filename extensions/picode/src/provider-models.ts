/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as path from 'node:path';
import { isRecord, NO_KEY_PLACEHOLDER, readJsonObject, writeIfChanged } from './declarations.ts';
import { probeEndpoint, type EndpointModel } from './endpoint.ts';
import { NAN_PROVIDER_ID } from './usage-data.ts';

/**
 * Keeping a provider's model list current, and taking a provider out again.
 *
 * Both are edits to one file. A provider whose models are declared in the profile's `models.json`
 * (`omni` is one: a server on the local network with 141 models) only learns about a model its
 * endpoint starts offering when that list is fetched again — the list on disk is a photograph, and
 * the sequence of events here is "ask the endpoint, add what it names, keep everything else".
 *
 * Removing is the mirror image: the entry and its stored key leave the two files pi reads, so the
 * provider is gone from the gallery, from the model list and from what the chat can pick. Only
 * providers **PiCode can point at an address for** are removed here; a subscription is a
 * credential, and that is `logout`'s job.
 *
 * No `vscode` import: the merge rules are pure and the one network call is `probeEndpoint`'s, so
 * this file runs under `node --test` without an editor.
 */

/** One provider that was asked for its model list. */
export interface ProviderRefreshRow {
	readonly id: string;
	/** The ids the endpoint named that the entry did not declare. */
	readonly added: readonly string[];
	/** How many models the entry has now. */
	readonly total: number;
	/** Why the endpoint could not be asked, when it could not. */
	readonly error?: string;
	/**
	 * A refusal the owner can act on: the service said no to the key it was sent, or it was sent
	 * the placeholder a keyless provider gets and has nothing of its own. Decided here so the
	 * panel can say what to do instead of only that nothing came back.
	 */
	readonly reason?: 'refused' | 'no-key';
}

/** What one refresh did, across every provider with an address. */
export interface ProviderRefreshAnswer {
	readonly added: number;
	readonly providers: readonly ProviderRefreshRow[];
}

/** A provider of `models.json` whose own endpoint can be asked what it offers. */
interface AddressableProvider {
	readonly id: string;
	readonly baseUrl: string;
	readonly apiKey?: string;
}

/** Every provider that names an address and a dialect — the ones an endpoint can answer for. */
function addressableProviders(models: Record<string, unknown>, auth: Record<string, unknown>): AddressableProvider[] {
	const providers = isRecord(models['providers']) ? models['providers'] : {};
	const found: AddressableProvider[] = [];
	for (const [id, entry] of Object.entries(providers)) {
		// NaN's provider belongs to gentle-pi and its models.json entry is only the chat models
		// this file filled in; asking it here would add its audio and image entries as models that
		// cannot chat. `refreshNanProviderModels` below is its one door.
		if (id === NAN_PROVIDER_ID) {
			continue;
		}
		if (!isRecord(entry) || typeof entry['baseUrl'] !== 'string' || typeof entry['api'] !== 'string') {
			continue;
		}
		found.push({ id, baseUrl: entry['baseUrl'], apiKey: credentialOf(entry, auth, id) });
	}
	return found;
}

/**
 * The key to send to a provider, the way pi picks it.
 *
 * The stored credential in `auth.json` comes **first** — pi's own composition lets a sign-in
 * override the provider's configured key, which is what makes **Change key** work on a server
 * declared in `models.json`: the new key lands in `auth.json`, and the placeholder the old entry
 * still carries in `models.json` (or any key it had before) must not shadow it.
 *
 * Without a stored credential the entry's own `apiKey` is read: a literal, or `$NAME` from the
 * environment. `!command` is not run — this file exists to list models, and running a shell
 * command from here would be a door nobody asked for. The placeholder a keyless provider gets
 * is not a credential and is never sent as one.
 */
function credentialOf(entry: Record<string, unknown>, auth: Record<string, unknown>, id: string): string | undefined {
	const stored = auth[id];
	if (isRecord(stored) && typeof stored['key'] === 'string' && stored['key'].trim().length > 0) {
		return stored['key'].trim();
	}
	const declared = entry['apiKey'];
	if (typeof declared !== 'string' || declared.length === 0 || declared === NO_KEY_PLACEHOLDER) {
		return undefined;
	}
	if (declared.startsWith('$')) {
		return process.env[declared.slice(1).replace(/^\{|\}$/g, '')];
	}
	if (declared.startsWith('!')) {
		return undefined;
	}
	return declared;
}

/** The model ids an entry already declares, in the order the file has them. */
function declaredIds(entry: Record<string, unknown>): string[] {
	const models = Array.isArray(entry['models']) ? entry['models'] : [];
	return models.flatMap(model => (isRecord(model) && typeof model['id'] === 'string' ? [model['id']] : []));
}

/**
 * The entry with the models the endpoint named that it did not declare.
 *
 * Additions only, and on purpose: this runs over a file the owner may have written by hand, with
 * per-model settings pi itself reads (`contextWindow`, `reasoning`, `samplingParamsByThinkingLevel`
 * …). An id the endpoint stops mentioning stays, because a server that answered half a list — a
 * slow start, a rate limit, a filter — must not take a model away from somebody who was using it.
 * The order is the endpoint's, after what the file already had, so a new model lands where the
 * person looks for it and nothing above it moves.
 */
export function withFetchedModels(entry: Record<string, unknown>, fetched: readonly (string | EndpointModel)[]): { entry: Record<string, unknown>; added: string[] } {
	const known = new Set(declaredIds(entry));
	const wanted = fetched.flatMap(model => {
		const entry = typeof model === 'string' ? { id: model } : model;
		return entry.id.length > 0 && !known.has(entry.id) ? [entry] : [];
	});
	const added = wanted.map(model => model.id);
	if (wanted.length === 0) {
		return { entry, added };
	}
	const models = Array.isArray(entry['models']) ? entry['models'] : [];
	return {
		entry: {
			...entry,
			// The provider's own label is kept when it sent one; with none the id is the only name.
			models: [...models, ...wanted.map(model => ({ id: model.id, ...(model.name === undefined ? {} : { name: model.name }) }))],
		},
		added,
	};
}

/** Whether an object carries this key itself — `in` also finds everything on `Object.prototype`. */
function owns(record: Record<string, unknown>, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(record, key);
}

/** `models.json` without one provider, keeping every other one. `undefined` when it was not there. */
export function withoutProvider(models: Record<string, unknown>, providerId: string): Record<string, unknown> | undefined {
	if (!isRecord(models['providers']) || !owns(models['providers'], providerId)) {
		return undefined;
	}
	const providers = { ...models['providers'] };
	delete providers[providerId];
	return { ...models, providers };
}

/**
 * Asks every provider with an address what it offers, and writes down what it did not have.
 *
 * One provider that cannot answer does not stop the others: each row carries its own error and
 * the file is written once, at the end, only if something changed.
 */
export async function refreshProviderModels(profileDir: string): Promise<ProviderRefreshAnswer> {
	const modelsFile = path.join(profileDir, 'models.json');
	const models = readJsonObject(modelsFile) ?? {};
	const auth = readJsonObject(path.join(profileDir, 'auth.json')) ?? {};
	const providers = isRecord(models['providers']) ? { ...models['providers'] } : {};
	const rows: ProviderRefreshRow[] = [];
	let changed = false;

	for (const provider of addressableProviders(models, auth)) {
		const entry = providers[provider.id];
		if (!isRecord(entry)) {
			continue;
		}
		const probe = await probeEndpoint(provider.baseUrl, provider.apiKey);
		if (!probe.ok) {
			const reason = provider.apiKey === undefined
				? 'no-key' as const
				: probe.status === 401 || probe.status === 403 ? 'refused' as const : undefined;
			rows.push({
				id: provider.id, added: [], total: declaredIds(entry).length,
				error: probe.error ?? 'the address did not answer',
				...(reason === undefined ? {} : { reason }),
			});
			continue;
		}
		const merged = withFetchedModels(entry, probe.entries);
		if (merged.added.length > 0) {
			providers[provider.id] = merged.entry;
			changed = true;
		}
		rows.push({ id: provider.id, added: merged.added, total: declaredIds(merged.entry).length });
	}

	if (changed) {
		writeIfChanged(modelsFile, { ...models, providers });
	}
	return { added: rows.reduce((sum, row) => sum + row.added.length, 0), providers: rows };
}

/**
 * Takes one provider out of the profile: its models and its stored key.
 *
 * Both files are written only when something was actually there, and the files pi has not been
 * told about stay as they are. `true` means the provider is gone; `false` means there was nothing
 * left to remove — which for a subscription is the truth, since its credential is not a
 * declaration.
 */
export function removeProviderFromProfile(profileDir: string, providerId: string): boolean {
	let removed = false;
	const modelsFile = path.join(profileDir, 'models.json');
	const models = readJsonObject(modelsFile);
	if (models !== undefined) {
		const next = withoutProvider(models, providerId);
		if (next !== undefined) {
			writeIfChanged(modelsFile, next);
			removed = true;
		}
	}
	const authFile = path.join(profileDir, 'auth.json');
	const auth = readJsonObject(authFile);
	if (auth !== undefined && owns(auth, providerId)) {
		const next = { ...auth };
		delete next[providerId];
		writeIfChanged(authFile, next);
		removed = true;
	}
	return removed;
}

/* ------------------------------------------------------------------ NaN's own catalogue */

/**
 * NaN's provider lives in gentle-pi, and gentle-pi keeps a hand-written table of its chat models.
 * The service adds models faster than that table: its own `/v1/models` already lists them, and
 * gentle-pi drops every id it does not have in the table. This is the door for the missing ones —
 * NaN's chat entries are written into the profile's `models.json` under the provider, where pi
 * composes them onto gentle-pi's provider: the same address, the same stored key, the same stream.
 *
 * NaN also lists voice, embeddings, image and video entries, and those are not models a chat can
 * pick. Only the kinds known not to chat are left out: a model that takes text and also sees images,
 * or one of a kind the service adds later, stays in the list.
 */

/** The service's `mode` values for models that cannot hold a conversation. */
const NAN_MODES_WITHOUT_CHAT: ReadonlySet<string> = new Set([
	'audio_speech', 'audio_transcription', 'embedding', 'image_edit', 'image_generation',
	'moderation', 'ocr', 'rerank', 'video_generation',
]);

export const NAN_BASE_URL = 'https://api.nan.builders/v1';

/** One chat model of NaN's own catalogue, as the service describes it. */
export interface NanChatModel {
	readonly id: string;
	readonly name: string;
	readonly reasoning: boolean;
	readonly input: readonly string[];
	readonly contextWindow: number;
	readonly maxTokens: number;
	/** Whether the model takes tools on the API Pi calls for it. */
	readonly toolCalling: boolean;
	/** API override when the model's tools run on another NaN endpoint (`openai-responses`). */
	readonly api?: 'openai-responses';
	readonly thinkingLevelMap?: Readonly<Record<string, string | null>>;
}

/**
 * The API a model's function tools live on, from the endpoints the service lists for them.
 *
 * NaN's `/v1/models` row says which endpoints take function tools (`function_calling_endpoints`).
 * When it names `/responses` and not `/chat/completions`, Pi calls the Responses API for that
 * model so its tools work; otherwise the provider's chat-completions default stays. `undefined`
 * when the service did not say, so the model's own `supports_function_calling` decides.
 */
function nanResponsesApiOf(rawEndpoints: unknown): 'openai-responses' | undefined {
	if (!Array.isArray(rawEndpoints)) {
		return undefined;
	}
	const endpoints = rawEndpoints
		.filter((value): value is string => typeof value === 'string')
		.map(value => value.trim().replace(/\/+$/, '').toLowerCase())
		.filter(value => value.length > 0);
	if (endpoints.length === 0) {
		return undefined;
	}
	const onCompletions = endpoints.some(endpoint => endpoint.endsWith('/chat/completions'));
	const onResponses = endpoints.some(endpoint => endpoint.endsWith('/responses'));
	return onResponses && !onCompletions ? 'openai-responses' : undefined;
}

/** A positive, finite number, or the fallback. */
function positiveNumber(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * pi's thinking-level map for a model, from the levels the service says it accepts.
 *
 * pi asks for `off` and the effort levels; the service names "off" as `none` and leaves out the
 * ones a model does not take. A level the service does not list is turned off rather than passed
 * through, because a request with an effort the model refuses is an error, not a fallback.
 * `undefined` when the service did not say, so pi keeps its own defaults.
 */
function thinkingLevelMapOf(raw: unknown): Record<string, string | null> | undefined {
	if (!Array.isArray(raw)) {
		return undefined;
	}
	const levels = raw.filter((value): value is string => typeof value === 'string');
	if (levels.length === 0) {
		return undefined;
	}
	const map: Record<string, string | null> = { off: levels.includes('none') ? 'none' : null };
	for (const level of ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']) {
		map[level] = levels.includes(level) ? level : null;
	}
	return map;
}

/**
 * The chat models of NaN's `/v1/models` answer.
 *
 * Nothing is invented: an id, a name and the numbers the service sent. A row whose
 * `mode` cannot chat is skipped; one without a `mode`, or with a `mode` not known here, is kept.
 */
export function parseNanChatModels(payload: unknown): NanChatModel[] {
	const rows = isRecord(payload) && Array.isArray(payload['data']) ? payload['data'] : [];
	const seen = new Set<string>();
	const models: NanChatModel[] = [];
	for (const row of rows) {
		if (!isRecord(row)) {
			continue;
		}
		const id = typeof row['id'] === 'string' ? row['id'].trim() : '';
		if (id.length === 0 || seen.has(id)) {
			continue;
		}
		const mode = typeof row['mode'] === 'string' ? row['mode'] : undefined;
		if (mode !== undefined && NAN_MODES_WITHOUT_CHAT.has(mode)) {
			continue;
		}
		seen.add(id);
		const thinkingLevelMap = thinkingLevelMapOf(row['reasoning_effort_levels']);
		const api = nanResponsesApiOf(row['function_calling_endpoints']) ?? (mode === 'responses' ? 'openai-responses' : undefined);
		const label = typeof row['display_name'] === 'string' && row['display_name'].trim().length > 0 ? row['display_name'].trim() : id;
		models.push({
			id,
			name: label,
			reasoning: row['supports_reasoning'] !== false,
			input: row['supports_vision'] === true ? ['text', 'image'] : ['text'],
			contextWindow: positiveNumber(row['context_window'], 128_000),
			maxTokens: positiveNumber(row['max_output_tokens'], 16_384),
			toolCalling: api !== undefined || row['supports_function_calling'] !== false,
			...(api === undefined ? {} : { api }),
			...(thinkingLevelMap === undefined ? {} : { thinkingLevelMap }),
		});
	}
	return models;
}

/** The fields of a model already in pi that a newer definition must not lose. */
export interface NanModelBase {
	readonly id: string;
	readonly thinkingLevelMap?: unknown;
	readonly compat?: unknown;
}

/** One model as `models.json` holds it. */
function nanModelJson(model: NanChatModel, base: NanModelBase | undefined): Record<string, unknown> {
	const thinkingLevelMap = model.thinkingLevelMap ?? (isRecord(base?.thinkingLevelMap) ? base.thinkingLevelMap : undefined);
	return {
		id: model.id,
		name: model.name,
		reasoning: model.reasoning,
		input: [...model.input],
		contextWindow: model.contextWindow,
		maxTokens: model.maxTokens,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		...(model.api !== undefined ? { api: model.api } : model.toolCalling ? {} : { api: 'openai-completions' }),
		...(model.toolCalling ? {} : { toolCalling: false }),
		...(thinkingLevelMap === undefined ? {} : { thinkingLevelMap: { ...thinkingLevelMap } }),
		...(isRecord(base?.compat) ? { compat: { ...base.compat } } : {}),
	};
}

/** The stored NaN key, or `undefined` when the service is not connected here. */
function nanApiKey(profileDir: string): string | undefined {
	const auth = readJsonObject(path.join(profileDir, 'auth.json'));
	const stored = auth?.[NAN_PROVIDER_ID];
	if (isRecord(stored) && typeof stored['key'] === 'string' && stored['key'].trim().length > 0) {
		return stored['key'].trim();
	}
	// A key that only lives in the environment is deliberately left alone: writing the models.json
	// entry without a stored credential makes pi give it the placeholder key, which then shadows
	// `NAN_API_KEY` and breaks a setup that works today.
	return undefined;
}

/**
 * Writes the service's chat models into the profile under the NaN provider, keeping every other
 * provider alone.
 *
 * Every chat model is written on every refresh — gentle-pi's own table includes — because the
 * service's answer is the one place where contexto, salida, visión y herramientas are stated per
 * model, and gentle-pi's table had gone stale on all four: it says some models take images that
 * do not, and misses models the service added. A model the service stops listing keeps the
 * definition it had, so a half answer cannot take one away from a chat that is using it.
 *
 * `base` is what pi already had for the provider: a model whose service answer does not carry
 * effort levels keeps the `thinkingLevelMap` pi already used, and a `compat` the model had stays.
 */
export function syncNanModels(
	profileDir: string,
	models: readonly NanChatModel[],
	base: readonly NanModelBase[] = [],
): { readonly added: readonly string[]; readonly changed: boolean } {
	if (models.length === 0) {
		return { added: [], changed: false };
	}
	const modelsFile = path.join(profileDir, 'models.json');
	const file = readJsonObject(modelsFile) ?? {};
	const providers = isRecord(file['providers']) ? { ...file['providers'] } : {};
	const existing = isRecord(providers[NAN_PROVIDER_ID]) ? providers[NAN_PROVIDER_ID] : {};
	const current = Array.isArray(existing['models']) ? [...existing['models']] : [];
	const baseById = new Map(base.map(entry => [entry.id, entry]));
	const next = [...current];
	const added: string[] = [];
	let changed = false;
	for (const model of models) {
		const definition = nanModelJson(model, baseById.get(model.id));
		const index = next.findIndex(entry => isRecord(entry) && entry['id'] === model.id);
		if (index >= 0) {
			if (JSON.stringify(next[index]) !== JSON.stringify(definition)) {
				next[index] = definition;
				changed = true;
			}
		} else {
			next.push(definition);
			added.push(model.id);
			changed = true;
		}
	}
	if (!changed) {
		return { added: [], changed: false };
	}
	providers[NAN_PROVIDER_ID] = {
		...existing,
		baseUrl: typeof existing['baseUrl'] === 'string' && existing['baseUrl'].length > 0 ? existing['baseUrl'] : NAN_BASE_URL,
		api: typeof existing['api'] === 'string' && existing['api'].length > 0 ? existing['api'] : 'openai-completions',
		models: next,
	};
	writeIfChanged(modelsFile, { ...file, providers });
	return { added, changed: true };
}

/**
 * Whether the profile's NaN entries predate PiCode reading the service's tool endpoints: an
 * older write stored a model without tools as `toolCalling: false` and no `api`. Current writes
 * state an `api` for those too (`openai-responses` when the tools live on `/responses`,
 * `openai-completions` when the model truly has none), so this only matches the stale shape.
 */
export function nanProfileNeedsRefresh(profileDir: string): boolean {
	const file = readJsonObject(path.join(profileDir, 'models.json'));
	const providers = file !== undefined && isRecord(file['providers']) ? file['providers'] : undefined;
	const entry = providers !== undefined ? providers[NAN_PROVIDER_ID] : undefined;
	if (!isRecord(entry) || !Array.isArray(entry['models'])) {
		return false;
	}
	return entry['models'].some(model => isRecord(model) && model['toolCalling'] === false && typeof model['api'] !== 'string');
}

/**
 * Refreshes a profile still holding those older NaN entries, once, asking the service for its
 * current catalogue. A no-op for a current profile, or when NaN is not connected or unreachable.
 * `options` carries the address, key and fetch for tests.
 */
export async function refreshStaleNanProfile(
	profileDir: string,
	options: { readonly baseUrl?: string; readonly fetchImpl?: typeof fetch; readonly apiKey?: string } = {},
): Promise<ProviderRefreshRow | undefined> {
	if (!nanProfileNeedsRefresh(profileDir)) {
		return undefined;
	}
	const file = readJsonObject(path.join(profileDir, 'models.json'));
	const providers = file !== undefined && isRecord(file['providers']) ? file['providers'] : undefined;
	const entry = providers !== undefined ? providers[NAN_PROVIDER_ID] : undefined;
	const stored = isRecord(entry) && Array.isArray(entry['models']) ? entry['models'] : [];
	const known: NanModelBase[] = stored.flatMap(model => {
		if (!isRecord(model) || typeof model['id'] !== 'string') {
			return [];
		}
		return [{
			id: model['id'],
			...(model['thinkingLevelMap'] === undefined ? {} : { thinkingLevelMap: model['thinkingLevelMap'] }),
			...(model['compat'] === undefined ? {} : { compat: model['compat'] }),
		}];
	});
	return refreshNanProviderModels(profileDir, known, options);
}

/**
 * Asks NaN what it offers and writes what is true about each chat model into the profile.
 *
 * `known` is what pi's runtime already offers for NaN (gentle-pi's table plus whatever this
 * already wrote) — its ids tell the report which models are genuinely new, and its fields give
 * the definition what the service does not say. `undefined` when NaN is not connected here or
 * nothing is known about it, so a profile without NaN never gets an entry written for it.
 */
export async function refreshNanProviderModels(
	profileDir: string,
	known: readonly NanModelBase[],
	options: { readonly baseUrl?: string; readonly fetchImpl?: typeof fetch; readonly apiKey?: string } = {},
): Promise<ProviderRefreshRow | undefined> {
	if (known.length === 0) {
		return undefined;
	}
	const apiKey = options.apiKey ?? nanApiKey(profileDir);
	if (apiKey === undefined) {
		return undefined;
	}
	const baseUrl = (options.baseUrl ?? NAN_BASE_URL).replace(/\/$/, '');
	const fetchImpl = options.fetchImpl ?? fetch;
	let models: readonly NanChatModel[];
	try {
		const response = await fetchImpl(`${baseUrl}/models`, {
			headers: { accept: 'application/json', authorization: `Bearer ${apiKey}` },
		});
		if (!response.ok) {
			const reason = response.status === 401 || response.status === 403 ? 'refused' as const : undefined;
			return {
				id: NAN_PROVIDER_ID, added: [], total: known.length,
				error: `the service answered ${response.status}`,
				...(reason === undefined ? {} : { reason }),
			};
		}
		models = parseNanChatModels(await response.json());
	} catch {
		return { id: NAN_PROVIDER_ID, added: [], total: known.length, error: 'the service could not be reached' };
	}
	const knownIds = new Set(known.map(entry => entry.id));
	const fresh = models.filter(model => !knownIds.has(model.id)).map(model => model.id);
	const synced = syncNanModels(profileDir, models, known);
	return { id: NAN_PROVIDER_ID, added: fresh, total: Math.max(known.length, synced.changed ? models.length : known.length) };
}
