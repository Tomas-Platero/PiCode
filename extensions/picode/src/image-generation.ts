/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Image generation on a ChatGPT subscription: the chat's models only answer with text, but the
 * Codex endpoint they run on also serves OpenAI's `image_generation` tool, billed to the same plan.
 * This extension gives pi a `generate_image` tool that asks for exactly that, with the sign-in pi
 * already holds, and only while the chat's model is an `openai-codex` one, so no other provider is
 * ever charged for it.
 *
 * Written here instead of shipping a community package: the one reviewed (`pi-codex-image-tool`)
 * also rewrote the service tier of every Codex request, overriding pi's own fast mode, and saved to
 * `/tmp`, which is the drive root on Windows.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export const IMAGE_TOOL = 'generate_image';
export const CODEX_PROVIDER = 'openai-codex';
export const IMAGE_SIZES = ['1024x1024', '1024x1536', '1536x1024'] as const;
type ImageSize = (typeof IMAGE_SIZES)[number];

const JWT_AUTH_CLAIM = 'https://api.openai.com/auth';

export interface ImageModel {
	readonly provider: string;
	readonly id: string;
	readonly api?: string;
	readonly baseUrl: string;
}

export interface ImageToolContext {
	readonly cwd: string;
	readonly model?: ImageModel;
	readonly modelRegistry: {
		getApiKeyAndHeaders(model: ImageModel): Promise<{ ok: true; apiKey?: string; headers?: Record<string, string | null>; baseUrl?: string } | { ok: false; error: string }>;
	};
}

interface PromptImage { readonly data: string; readonly mimeType: string }

export interface ImageGenerationPi {
	on(event: 'session_start', handler: (event: unknown, ctx: { model?: ImageModel }) => void): unknown;
	on(event: 'model_select', handler: (event: { model?: ImageModel }) => void): unknown;
	on(event: 'before_agent_start', handler: (event: { images?: readonly PromptImage[] }) => void): unknown;
	getActiveTools(): string[];
	/** pi 1.8: spend the session's messages do not carry; left out by older pi. */
	appendUsage?(record: { kind: string; provider: string; model: string; usage: ImageUsage; note?: string }): void;
	setActiveTools(names: string[]): void;
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		promptSnippet?: string;
		promptGuidelines?: string[];
		parameters: unknown;
		execute(toolCallId: string, params: unknown, signal?: AbortSignal, onUpdate?: unknown, ctx?: ImageToolContext): Promise<ImageToolResult>;
	}): void;
}

/** What one image cost, in pi's usage shape. On the ChatGPT plan the money is the plan's: cost is 0. */
export interface ImageUsage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	totalTokens: number;
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
}

export interface ImageToolResult {
	content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[];
	details: { file?: string; size: ImageSize };
}

export interface ImageGenerationHooks {
	/** Where images go unless the user names a folder: inside PiCode's own profile. */
	readonly imagesDir: string;
	/** The network call; a stand-in in tests. */
	readonly fetch?: typeof fetch;
	/** Today's stamp for file names; a stand-in in tests. */
	readonly now?: () => number;
}

interface ImageParams {
	readonly prompt: string;
	readonly size?: ImageSize;
	readonly folder?: string;
	readonly inputImages?: readonly string[];
}

const PARAMETERS = {
	type: 'object',
	properties: {
		prompt: { type: 'string', description: 'A detailed description of the image to create, or of the change to make to the input images.' },
		size: { type: 'string', enum: [...IMAGE_SIZES], description: 'Square, portrait or landscape. Defaults to 1024x1024.' },
		folder: { type: 'string', description: 'Only when the user asks to save the image in a specific folder. Relative paths start at the project folder.' },
		inputImages: { type: 'array', items: { type: 'string' }, description: 'Paths of images to edit or use as references. Images attached to the message are included already.' },
	},
	required: ['prompt'],
};

export function isCodexModel(model: ImageModel | undefined): model is ImageModel {
	return model?.provider === CODEX_PROVIDER;
}

/** The Responses endpoint of a Codex model, the same way pi resolves it. */
export function responsesUrl(baseUrl: string): string {
	const base = baseUrl.replace(/\/+$/, '');
	if (base.endsWith('/codex/responses')) {
		return base;
	}
	return base.endsWith('/codex') ? `${base}/responses` : `${base}/codex/responses`;
}

function accountIdOf(token: string): string | undefined {
	try {
		const payload = token.split('.')[1];
		return payload ? JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))?.[JWT_AUTH_CLAIM]?.chatgpt_account_id : undefined;
	} catch {
		return undefined;
	}
}

/** The request pi would send for this model, asking only for the image tool. No service tier: pi's own fast mode decides that for the chat. */
export function imageRequestBody(model: ImageModel, prompt: string, size: ImageSize, images: readonly { mimeType: string; data: string }[]): unknown {
	return {
		model: model.id,
		store: false,
		stream: true,
		instructions: 'Create the image the user describes.',
		input: [{
			role: 'user',
			content: [
				{ type: 'input_text', text: prompt },
				...images.map(image => ({ type: 'input_image', image_url: `data:${image.mimeType};base64,${image.data}`, detail: 'auto' })),
			],
		}],
		tools: [{ type: 'image_generation', size }],
		tool_choice: { type: 'image_generation' },
	};
}

/** The finished image of a streamed answer, or the reason there is none. */
/**
 * The tokens the image took, from the answer's last event (`response.usage`), or `undefined` when the
 * answer does not say: nothing is estimated.
 */
export function usageOfStream(text: string): ImageUsage | undefined {
	let found: ImageUsage | undefined;
	for (const block of text.split(/\r?\n\r?\n/)) {
		const data = block.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
		if (!data || data === '[DONE]') {
			continue;
		}
		let usage: Record<string, unknown> | undefined;
		try {
			usage = JSON.parse(data)?.response?.usage;
		} catch {
			continue;
		}
		const input = typeof usage?.['input_tokens'] === 'number' ? usage['input_tokens'] : undefined;
		const output = typeof usage?.['output_tokens'] === 'number' ? usage['output_tokens'] : undefined;
		if (input === undefined && output === undefined) {
			continue;
		}
		const cached = typeof (usage?.['input_tokens_details'] as Record<string, unknown> | undefined)?.['cached_tokens'] === 'number'
			? (usage!['input_tokens_details'] as Record<string, number>)['cached_tokens']
			: 0;
		found = {
			input: (input ?? 0) - cached,
			output: output ?? 0,
			cacheRead: cached,
			cacheWrite: 0,
			totalTokens: (input ?? 0) + (output ?? 0),
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		};
	}
	return found;
}

export function imageOfStream(text: string): { data: string } | { error: string } {
	let error: string | undefined;
	let partial: string | undefined;
	for (const block of text.split(/\r?\n\r?\n/)) {
		const data = block.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
		if (!data || data === '[DONE]') {
			continue;
		}
		let event: Record<string, any>;
		try {
			event = JSON.parse(data);
		} catch {
			continue;
		}
		const item = event.item ?? {};
		if (item.type === 'image_generation_call' && typeof item.result === 'string' && item.result.length > 0) {
			return { data: item.result };
		}
		for (const output of event.response?.output ?? []) {
			if (output?.type === 'image_generation_call' && typeof output.result === 'string' && output.result.length > 0) {
				return { data: output.result };
			}
		}
		if (typeof event.partial_image_b64 === 'string') {
			partial = event.partial_image_b64;
		}
		const failure = event.response?.error ?? event.error;
		if (failure && typeof failure === 'object') {
			error = [failure.code, failure.message].filter(part => typeof part === 'string').join(': ') || error;
		}
	}
	if (partial !== undefined) {
		return { data: partial };
	}
	return { error: error ?? 'The answer had no image in it.' };
}

function mimeTypeOf(base64: string): { mimeType: string; extension: string } {
	if (base64.startsWith('/9j/')) {
		return { mimeType: 'image/jpeg', extension: 'jpg' };
	}
	if (base64.startsWith('UklGR')) {
		return { mimeType: 'image/webp', extension: 'webp' };
	}
	return { mimeType: 'image/png', extension: 'png' };
}

function inputMimeTypeOf(data: Buffer): string | undefined {
	if (data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
		return 'image/png';
	}
	if (data[0] === 0xff && data[1] === 0xd8) {
		return 'image/jpeg';
	}
	if (data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP') {
		return 'image/webp';
	}
	return undefined;
}

function failed(text: string, size: ImageSize): ImageToolResult {
	return { content: [{ type: 'text', text }], details: { size } };
}

export function imageGenerationExtension(hooks: ImageGenerationHooks): { name: string; hidden: true; factory: (pi: ImageGenerationPi) => void } {
	const doFetch = hooks.fetch ?? fetch;
	const now = hooks.now ?? Date.now;
	return {
		name: 'picode-image-generation',
		hidden: true,
		factory: pi => {
			let promptImages: readonly PromptImage[] = [];
			const sync = (model: ImageModel | undefined): void => {
				const active = pi.getActiveTools();
				const has = active.includes(IMAGE_TOOL);
				if (isCodexModel(model) && !has) {
					pi.setActiveTools([...active, IMAGE_TOOL]);
				} else if (!isCodexModel(model) && has) {
					pi.setActiveTools(active.filter(name => name !== IMAGE_TOOL));
				}
			};
			pi.registerTool({
				name: IMAGE_TOOL,
				label: 'Generate image',
				description: 'Create or edit an image with the ChatGPT plan the chat already uses. Returns the image and the file it was saved to.',
				promptSnippet: `${IMAGE_TOOL}: create or edit an image (billed to the user's ChatGPT plan).`,
				promptGuidelines: [
					`Use ${IMAGE_TOOL} whenever the user asks to create, draw, render or edit an image. Prefer it to any other image service.`,
					'Write a detailed prompt. Images attached to the message are passed along on their own.',
				],
				parameters: PARAMETERS,
				execute: async (_toolCallId, raw, signal, _onUpdate, ctx) => {
					const params = raw as ImageParams;
					const size: ImageSize = IMAGE_SIZES.includes(params.size as ImageSize) ? params.size as ImageSize : '1024x1024';
					const model = ctx?.model;
					if (!ctx || !isCodexModel(model)) {
						return failed('Image generation needs a ChatGPT (openai-codex) model selected in the chat.', size);
					}
					const auth = await ctx.modelRegistry.getApiKeyAndHeaders(model);
					if (!auth.ok) {
						return failed(`Could not use the ChatGPT sign-in: ${auth.error}`, size);
					}
					const images: { mimeType: string; data: string }[] = promptImages.map(image => ({ mimeType: image.mimeType, data: image.data }));
					for (const input of params.inputImages ?? []) {
						const file = path.resolve(ctx.cwd, input.replace(/^@/, ''));
						let data: Buffer;
						try {
							data = fs.readFileSync(file);
						} catch {
							return failed(`Could not read the image ${input}.`, size);
						}
						const mimeType = inputMimeTypeOf(data);
						if (mimeType === undefined) {
							return failed(`${input} is not a PNG, JPEG or WebP image.`, size);
						}
						images.push({ mimeType, data: data.toString('base64') });
					}

					const headers = new Headers();
					for (const [key, value] of Object.entries(auth.headers ?? {})) {
						if (typeof value === 'string') {
							headers.set(key, value);
						}
					}
					if (auth.apiKey) {
						headers.set('authorization', `Bearer ${auth.apiKey}`);
						const accountId = accountIdOf(auth.apiKey);
						if (accountId) {
							headers.set('chatgpt-account-id', accountId);
						}
					}
					headers.set('OpenAI-Beta', 'responses=experimental');
					headers.set('originator', 'pi');
					headers.set('accept', 'text/event-stream');
					headers.set('content-type', 'application/json');

					let response: Response;
					try {
						response = await doFetch(responsesUrl(auth.baseUrl ?? model.baseUrl), {
							method: 'POST',
							headers,
							body: JSON.stringify(imageRequestBody(model, params.prompt, size, images)),
							signal,
						});
					} catch (error) {
						return failed(`Could not reach ChatGPT: ${error instanceof Error ? error.message : String(error)}`, size);
					}
					const text = await response.text();
					if (!response.ok) {
						return failed(`ChatGPT did not make the image (${response.status}): ${text.slice(0, 500)}`, size);
					}
					const image = imageOfStream(text);
					if ('error' in image) {
						return failed(`ChatGPT did not make the image: ${image.error}`, size);
					}

					// The image's tokens go into the session's usage (pi 1.8), so its stats count them too.
					const usage = usageOfStream(text);
					if (usage !== undefined) {
						pi.appendUsage?.({ kind: 'image', provider: model.provider, model: model.id, usage, note: 'Image' });
					}

					const { mimeType, extension } = mimeTypeOf(image.data);
					const folder = params.folder ? path.resolve(ctx.cwd, params.folder) : hooks.imagesDir;
					const file = path.join(folder, `image-${now()}.${extension}`);
					fs.mkdirSync(folder, { recursive: true });
					fs.writeFileSync(file, Buffer.from(image.data, 'base64'));
					return {
						content: [{ type: 'text', text: `Image saved to ${file}` }, { type: 'image', data: image.data, mimeType }],
						details: { file, size },
					};
				},
			});
			pi.on('before_agent_start', event => { promptImages = event.images ?? []; });
			pi.on('session_start', (_event, ctx) => { sync(ctx.model); });
			pi.on('model_select', event => { sync(event.model); });
		},
	};
}
