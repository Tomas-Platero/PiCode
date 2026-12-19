/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Settings PiCode's Remote Mobile panel owns and the phone reflects. They travel from the editor
 * (configuration) to the bridge child and the phone; the phone never widens them.
 */

export interface ModelRef {
	readonly provider: string;
	readonly modelId: string;
}

export interface MobileVoiceSettings {
	/** Master switch on the PC: false hides/disables the microphone on the phone. */
	readonly enabled: boolean;
	/** A fixed dictation language (for example `es`), or absent to follow the phone's language. */
	readonly language?: string;
	/** Whether the phone may ask for live interim sketches while speaking. */
	readonly interim: boolean;
}

export interface MobileSharedSettings {
	/** `provider/model` for new phone sessions; absent for the pi profile default. */
	readonly defaultModel?: string;
	/** Thinking level for new phone sessions; absent for the profile default. */
	readonly defaultThinking?: string;
	/** Start new phone sessions in plan mode. */
	readonly defaultPlan: boolean;
	readonly voice: MobileVoiceSettings;
}

/** The same settings as the phone receives them (`mobile_settings` frame). */
export interface MobileSharedSettingsWire {
	readonly defaultModel?: string;
	readonly defaultThinking?: string;
	readonly defaultPlan: boolean;
	readonly voiceEnabled: boolean;
	readonly voiceLanguage?: string;
	readonly voiceInterim: boolean;
}

export const DEFAULT_SHARED_SETTINGS: MobileSharedSettings = {
	defaultPlan: false,
	voice: { enabled: true, interim: true },
};

export const THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

export function parseModelRef(raw: string | undefined): ModelRef | undefined {
	if (raw === undefined) {
		return undefined;
	}
	const text = raw.trim();
	const slash = text.indexOf('/');
	if (slash <= 0 || slash === text.length - 1) {
		return undefined;
	}
	const provider = text.slice(0, slash);
	const modelId = text.slice(slash + 1);
	if (!/^[A-Za-z0-9_.-]{1,64}$/.test(provider) || modelId.length > 200 || !/^[A-Za-z0-9_.\/:@-]+$/.test(modelId)) {
		return undefined;
	}
	return { provider, modelId };
}

export function normalizeThinking(raw: string | undefined): string | undefined {
	const value = raw?.trim().toLowerCase();
	return value !== undefined && (THINKING_LEVELS as readonly string[]).includes(value) ? value : undefined;
}

export function normalizeLanguage(raw: string | undefined): string | undefined {
	const value = raw?.trim();
	return value !== undefined && /^[a-zA-Z]{2,3}(-[A-Za-z0-9]+)?$/.test(value) ? value : undefined;
}

/** Accepts both the nested form sent between PiCode processes and the flat config form; bad values fall back safely. */
export function normalizeSharedSettings(value: unknown): MobileSharedSettings {
	const input = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
	const voice = typeof input['voice'] === 'object' && input['voice'] !== null ? input['voice'] as Record<string, unknown> : {};
	const text = (raw: unknown) => typeof raw === 'string' ? raw.trim() : undefined;
	const bool = (raw: unknown, fallback: boolean) => typeof raw === 'boolean' ? raw : fallback;
	const model = text(input['defaultModel']);
	const thinking = normalizeThinking(text(input['defaultThinking']));
	const language = normalizeLanguage(text(voice['language']) ?? text(input['voiceLanguage']));
	return {
		...(parseModelRef(model) ? { defaultModel: model } : {}),
		...(thinking !== undefined ? { defaultThinking: thinking } : {}),
		defaultPlan: bool(input['defaultPlan'], false),
		voice: {
			enabled: bool(voice['enabled'] ?? input['voiceEnabled'], true),
			...(language !== undefined ? { language } : {}),
			interim: bool(voice['interim'] ?? input['voiceInterim'], true),
		},
	};
}

export function sharedSettingsWire(settings: MobileSharedSettings): MobileSharedSettingsWire {
	return {
		...(settings.defaultModel !== undefined ? { defaultModel: settings.defaultModel } : {}),
		...(settings.defaultThinking !== undefined ? { defaultThinking: settings.defaultThinking } : {}),
		defaultPlan: settings.defaultPlan,
		voiceEnabled: settings.voice.enabled,
		...(settings.voice.language !== undefined ? { voiceLanguage: settings.voice.language } : {}),
		voiceInterim: settings.voice.interim,
	};
}

export function newSessionDefaults(settings: MobileSharedSettings): { model?: ModelRef; thinking?: string; plan: boolean } {
	return {
		...(parseModelRef(settings.defaultModel) ? { model: parseModelRef(settings.defaultModel) } : {}),
		...(settings.defaultThinking !== undefined ? { thinking: settings.defaultThinking } : {}),
		plan: settings.defaultPlan,
	};
}
