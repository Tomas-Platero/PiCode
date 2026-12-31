/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Runs the small tasks of `helper-models.ts`: reads which model is chosen, asks it, and offers the
 * editor's pages (issues, voice, agent profiles, skills) the commands they need.
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { PiModel, PiServices } from './agent';
import type { SkillResource } from './customizations';
import { cleanDescription, countSkillUses, foundSkills, HELPER_MODELS_SETTING, helperChoice, ISSUE_DETAIL_PROMPT, ISSUE_SPLIT_PROMPT, issueRequest, issueSteps, MEMORY_PROMPT, memoryRequest, memorySearches, plainAnswer, profilePrompt, profileRequest, SKILL_FIND_PROMPT, skillReviewPrompt, spokenParts, TONE_PROMPT, VISION_PROMPT, VOICE_PROMPT, voiceRequest, type FoundSkill, type HelperChoice, type HelperTask, type SpokenPart } from './helper-models';
import { LIGHT_MODEL_SETTING } from './light-model';
import type { PiImage } from './chat-images';
import { useSampling } from './mcp-sampling';

export function chosenHelper(task: HelperTask): HelperChoice {
	const settings = vscode.workspace.getConfiguration();
	return helperChoice(task, settings.get(HELPER_MODELS_SETTING), settings.get(LIGHT_MODEL_SETTING));
}

/** The model picked for a task; `undefined` for none, for "off" and for one its provider no longer offers. */
export function helperModel(task: HelperTask, services: PiServices | undefined, chatModel: PiModel | undefined): PiModel | undefined {
	const choice = chosenHelper(task);
	return choice === 'chat' ? chatModel : choice === undefined || choice === 'off' ? undefined : services?.modelRuntime.getModel(choice.provider, choice.id);
}

type Answer = Awaited<ReturnType<PiServices['modelRuntime']['completeSimple']>>;

export interface HelperRequest {
	readonly system: string;
	readonly text: string;
	readonly image?: PiImage;
	readonly signal?: AbortSignal;
	readonly timeoutMs?: number;
	/** Gets the answer to write its cost down. */
	readonly record?: (answer: Answer) => void;
}

/** One plain request to a model: no tools and nothing of the chat. Throws when it does not answer. */
export async function askModel(services: PiServices, model: PiModel, request: HelperRequest): Promise<string> {
	const signals = [AbortSignal.timeout(request.timeoutMs ?? 120_000), ...(request.signal === undefined ? [] : [request.signal])];
	const answer = await services.modelRuntime.completeSimple(model, {
		systemPrompt: request.system,
		messages: [{ role: 'user', content: request.image === undefined ? request.text : [{ type: 'text', text: request.text }, request.image], timestamp: Date.now() }],
	}, { signal: AbortSignal.any(signals) });
	if (answer.stopReason === 'error' || answer.stopReason === 'aborted') {
		throw new Error(answer.errorMessage ?? vscode.l10n.t('It did not answer.'));
	}
	request.record?.(answer);
	const text = answer.content.map(block => block.type === 'text' ? block.text : '').join('');
	if (plainAnswer(text).length === 0) {
		throw new Error(vscode.l10n.t('It did not answer.'));
	}
	return text;
}

/** Asks the task's model and, if it cannot answer, the chat's: a helper never costs the person the answer. */
export async function askHelper(task: HelperTask, services: PiServices, chatModel: PiModel | undefined, request: HelperRequest, log: (line: string) => void): Promise<string> {
	const model = helperModel(task, services, chatModel) ?? chatModel;
	if (model === undefined) {
		throw new Error(vscode.l10n.t('Pick a model for this chat first.'));
	}
	try {
		return await askModel(services, model, request);
	} catch (error) {
		if (chatModel === undefined || model === chatModel || request.signal?.aborted === true) {
			throw error;
		}
		log(`helper ${task}: ${model.provider}/${model.id} did not answer, the chat's model does it: ${error instanceof Error ? error.message : String(error)}`);
		return askModel(services, chatModel, request);
	}
}

/** What an image shows, from the model picked for images; `undefined` when there is none or it cannot say. */
export async function describeImage(services: PiServices | undefined, image: PiImage, log: (line: string) => void, options: Pick<HelperRequest, 'signal' | 'record'> = {}): Promise<string | undefined> {
	const model = helperModel('vision', services, undefined);
	if (services === undefined || model === undefined) {
		return undefined;
	}
	try {
		return plainAnswer(await askModel(services, model, { ...options, system: VISION_PROMPT, text: 'Describe this image.', image })) || undefined;
	} catch (error) {
		log(`helper vision: ${error instanceof Error ? error.message : String(error)}`);
		return undefined;
	}
}

/** Better searches for the memory, when a model is picked for it; none when it cannot help in time. */
export async function memorySearchesFor(services: PiServices, chatModel: PiModel | undefined, text: string, log: (line: string) => void): Promise<readonly string[]> {
	const model = helperModel('memory', services, chatModel);
	if (model === undefined) {
		return [];
	}
	try {
		return memorySearches(await askModel(services, model, { system: MEMORY_PROMPT, text: memoryRequest(text), timeoutMs: 8_000 }));
	} catch (error) {
		log(`helper memory: ${error instanceof Error ? error.message : String(error)}`);
		return [];
	}
}

export interface HelperHost {
	/** What reaches the models, and the model of the chat in use. */
	models(): Promise<{ readonly services: PiServices; readonly chatModel: PiModel | undefined }>;
	log(line: string): void;
}

const SKILL_REVIEW_SCHEME = 'picode-skill-review';
const REVIEW_DAYS = 90;
const SKILLS_SITE = 'https://www.skills.sh';

async function skillUses(profileDir: string): Promise<Map<string, number>> {
	const uses = new Map<string, number>();
	const from = Date.now() - REVIEW_DAYS * 86_400_000;
	const root = path.join(profileDir, 'sessions');
	for (const project of await fsp.readdir(root).catch(() => [])) {
		for (const file of await fsp.readdir(path.join(root, project)).catch(() => [])) {
			const full = path.join(root, project, file);
			if (file.endsWith('.jsonl') && await fsp.stat(full).then(stat => stat.mtimeMs, () => 0) >= from) {
				countSkillUses(await fsp.readFile(full, 'utf8').catch(() => ''), uses);
			}
		}
	}
	return uses;
}

async function searchSkills(searches: readonly string[]): Promise<readonly FoundSkill[]> {
	const answers = await Promise.all(searches.map(async search => {
		const response = await fetch(`${SKILLS_SITE}/api/search?q=${encodeURIComponent(search)}&limit=20`, { signal: AbortSignal.timeout(15_000) });
		if (!response.ok) {
			throw new Error(`skills.sh ${response.status}`);
		}
		return foundSkills(await response.json());
	}));
	return [...new Map(answers.flat().map(skill => [skill.id, skill])).values()];
}

/** The commands behind the tasks that belong to a page of the editor. */
export function registerHelpers(host: HelperHost): vscode.Disposable[] {
	const ask = async (task: HelperTask, system: string, text: string, signal?: AbortSignal) => {
		const { services, chatModel } = await host.models();
		return askHelper(task, services, chatModel, { system, text, ...(signal === undefined ? {} : { signal }) }, host.log);
	};
	const failed = (what: string, error: unknown) => {
		const message = error instanceof Error ? error.message : String(error);
		host.log(`${what}: ${message}`);
		return message;
	};

	useSampling({
		enabled: () => chosenHelper('mcp') !== undefined,
		answer: async (system, messages, maxTokens) => {
			const { services, chatModel } = await host.models();
			const model = helperModel('mcp', services, chatModel);
			if (model === undefined) {
				throw new Error('No model is available.');
			}
			const text = messages.length === 1 ? messages[0].text : messages.map(message => `${message.role}: ${message.text}`).join('\n\n');
			// The answer is trimmed to what the server asked for: about four characters a token.
			return { text: plainAnswer(await askModel(services, model, { system: system ?? 'Answer the request.', text })).slice(0, maxTokens * 4), model: `${model.provider}/${model.id}` };
		},
	});

	const reviews = new Map<string, string>();
	return [
		vscode.workspace.registerTextDocumentContentProvider(SKILL_REVIEW_SCHEME, { provideTextDocumentContent: uri => reviews.get(uri.path) ?? '' }),

		vscode.commands.registerCommand('picode.helper.memorySearches', async (text: unknown): Promise<readonly string[]> => {
			if (typeof text !== 'string' || chosenHelper('memory') === undefined) {
				return [];
			}
			const { services, chatModel } = await host.models();
			return memorySearchesFor(services, chatModel, text, host.log);
		}),

		// Reading aloud: the words first, then the tone. Whatever fails, the text is read as it is.
		vscode.commands.registerCommand('picode.helper.speech', async (text: unknown): Promise<readonly SpokenPart[]> => {
			if (typeof text !== 'string' || text.trim().length === 0) {
				return [];
			}
			const plain: readonly SpokenPart[] = [{ text, tone: 'neutral' }];
			const [voice, tone] = [chosenHelper('voice'), chosenHelper('voiceTone')];
			if ((voice === undefined || voice === 'off') && tone === undefined) {
				return plain;
			}
			let words = text;
			try {
				const { services, chatModel } = await host.models();
				const voiceModel = helperModel('voice', services, chatModel);
				if (voiceModel !== undefined) {
					words = plainAnswer(await askModel(services, voiceModel, { system: VOICE_PROMPT, text: voiceRequest(text), timeoutMs: 20_000 })) || text;
				}
				const toneModel = helperModel('voiceTone', services, chatModel);
				return toneModel === undefined ? [{ text: words, tone: 'neutral' }] : spokenParts(await askModel(services, toneModel, { system: TONE_PROMPT, text: voiceRequest(words), timeoutMs: 20_000 }), words);
			} catch (error) {
				failed('helper voice', error);
				return [{ text: words, tone: 'neutral' }];
			}
		}),

		vscode.commands.registerCommand('picode.helper.issue', async (request: { kind?: unknown; title?: unknown; body?: unknown } | undefined): Promise<{ text?: string; steps?: readonly string[]; error?: string }> => {
			const text = issueRequest(String(request?.title ?? ''), String(request?.body ?? ''));
			try {
				if (request?.kind === 'split') {
					const steps = issueSteps(await ask('issueSplit', ISSUE_SPLIT_PROMPT, text));
					return steps.length > 0 ? { steps } : { error: vscode.l10n.t('It did not answer.') };
				}
				const detail = plainAnswer(await ask('issueDetail', ISSUE_DETAIL_PROMPT, text));
				return detail.length > 0 ? { text: detail } : { error: vscode.l10n.t('It did not answer.') };
			} catch (error) {
				return { error: failed('helper issue', error) };
			}
		}),

		vscode.commands.registerCommand('picode.helper.profile', async (profile: unknown): Promise<{ text?: string; error?: string }> => {
			try {
				const text = cleanDescription(await ask('profile', profilePrompt(vscode.env.language), profileRequest(profile)));
				return text === undefined ? { error: vscode.l10n.t('It did not answer.') } : { text };
			} catch (error) {
				return { error: failed('helper profile', error) };
			}
		}),

		vscode.commands.registerCommand('picode.skills.find', async () => {
			const wanted = await vscode.window.showInputBox({ title: vscode.l10n.t('Find a skill'), prompt: vscode.l10n.t('What do you want PiCode to get better at?'), placeHolder: vscode.l10n.t('For example: review the accessibility of a web page') });
			if (wanted === undefined || wanted.trim().length === 0) {
				return;
			}
			try {
				const found = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Looking for skills…') }, async () => {
					// Without a model, what the person wrote is the search.
					const searches = await ask('skillFind', SKILL_FIND_PROMPT, wanted).then(memorySearches, error => { failed('helper skills', error); return []; });
					return searchSkills(searches.length > 0 ? searches : [wanted]);
				});
				if (found.length === 0) {
					void vscode.window.showInformationMessage(vscode.l10n.t('No skills found. Try saying it another way.'));
					return;
				}
				const picked = await vscode.window.showQuickPick(found.map(skill => ({ label: `$(lightbulb) ${skill.name}`, description: skill.source, detail: vscode.l10n.t('{0} installs', skill.installs.toLocaleString(vscode.env.language)), skill })), { title: vscode.l10n.t('Skills on skills.sh'), placeHolder: vscode.l10n.t('Pick one to read about it in your browser'), matchOnDescription: true });
				if (picked !== undefined) {
					await vscode.env.openExternal(vscode.Uri.parse(`${SKILLS_SITE}/${picked.skill.id}`));
				}
			} catch (error) {
				failed('helper skills', error);
				void vscode.window.showWarningMessage(vscode.l10n.t('Skills could not be searched right now. Check your connection and try again.'));
			}
		}),

		vscode.commands.registerCommand('picode.skills.review', async () => {
			const { skills, profileDir } = await vscode.commands.executeCommand<{ skills: readonly SkillResource[]; profileDir: string }>('picode.skills.installed');
			if (skills.length === 0) {
				void vscode.window.showInformationMessage(vscode.l10n.t('You have no skills to review yet.'));
				return;
			}
			try {
				const text = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Reviewing your skills…') }, async () => {
					const uses = await skillUses(profileDir);
					const list = skills.map(skill => ({ name: skill.name, description: skill.description?.slice(0, 400) ?? '', uses: uses.get(skill.name) ?? uses.get(path.basename(path.dirname(skill.file))) ?? 0 }));
					return plainAnswer(await ask('skillReview', skillReviewPrompt(vscode.env.language), `<skills>\n${JSON.stringify(list)}\n</skills>`));
				});
				const uri = vscode.Uri.from({ scheme: SKILL_REVIEW_SCHEME, path: `/${vscode.l10n.t('Skill review')} ${new Date().toLocaleTimeString(vscode.env.language).replace(/[:/\\]/g, '.')}.md` });
				reviews.set(uri.path, `# ${vscode.l10n.t('Skill review')}\n\n${text}\n`);
				await vscode.commands.executeCommand('markdown.showPreview', uri);
			} catch (error) {
				void vscode.window.showWarningMessage(vscode.l10n.t('PiCode could not review your skills: {0}', failed('helper skills', error)));
			}
		}),
	];
}
