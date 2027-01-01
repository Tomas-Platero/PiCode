/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import { settingsForFolder } from './folder-trust';
import * as os from 'node:os';
import {
	bindSessionExtensions,
	type TurnHolder,
	loadSdk,
	pinAgentDir,
	runTurn,
	usageHeadersExtension,
	chatModelExtension,
	modelName,
	recoveryExtension,
	type AgentDeps,
	type PiInlineExtension,
	type PiSdk,
	type PiServices,
	type PiSession,
} from './agent';
import { contextBlockFor } from './editor-context';
import { withContext } from './context';
import { readPiChatSettings } from './piConfig';
import { chatAgentDir, internalProfileDir, piRuntimeRoot, resolveProjectScope } from './runtime';
import { resolveSessionCwd } from './session-cwd';
import { lostFolderOf } from './session-folder';
import { piProjectSlug, sessionHeader } from './sessions-provider';
import { isPicodeWorktree } from './session-worktree';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ensureProfilePackages } from './packages-install';
import { locateNpmCli } from './npm-run';
import { bundledSkillPaths } from './bundled-skills';
import { asPiCustomTools, piToolsFromEditor, type ToolTokenHolder } from './mcp';
import { windowPastConversationTools } from './past-conversations-window';
import {
	decisionFromAnswer,
	isReadOnlyShellCommand,
	PERMISSION_ALLOW,
	PERMISSION_QUESTION_ID,
	permissionLevelOf,
	shouldAsk,
} from './permissions';
import { modelRefOf } from './providerIds';
import { sessionProblems, unseenProblems, type SessionProblem } from './session-problems';
import { VENDOR } from './providers';
import { isMemoryWriteCall, memoryCard } from './memory-cards';

/**
 * Continuing a conversation the panel lists.
 *
 * The transcripts pi writes live in the profile and survive the window; they are the panel's
 * one list. Opening one builds an in-process pi session **on that transcript**
 * (`SessionManager.open`), so the next prompt appends to the same file and the conversation goes
 * on — same model it was saved with (pi restores it, and says so when it had to fall back), same
 * tools, same permission gate the live chat has.
 *
 * The live chat (`agent.ts`) keeps its single session and its own turn queue; this module runs
 * **beside** it with a session per transcript, one turn chain per session, its own permission
 * context and its own MCP token holder — so a resumed conversation never reaches into the live
 * chat's state, and the other way round.
 */

/** One live pi session bound to a transcript, with everything needed to run its next turn. */
interface ResumedSession {
	readonly session: PiSession;
	readonly sdk: PiSdk;
	readonly services: PiServices;
	readonly sessionManager: ReturnType<PiSdk['SessionManager']['create']>;
	/** The pieces the session was built against: a change rebuilds, exactly as the live chat does. */
	readonly agentDir: string | undefined;
	readonly scopeKey: string;
	/** Where the conversation runs: its own branch copy when it had one, the window's folder otherwise. */
	readonly cwd: string;
	/** The MCP tool holder this session's tools read; set per turn, never shared with the live chat. */
	readonly toolToken: ToolTokenHolder;
	/** One turn at a time on this transcript, for the same reason the live chat queues. */
	chain: Promise<void>;
	/** What pi found wrong while building it (a model it could not restore…), said on the first turn. */
	problems: SessionProblem[];
}

/** Problems already said in this window for resumed conversations. */
const shownResumeProblems = new Set<string>();

/** The sessions this window holds open, by transcript path. */
const resumed = new Map<string, ResumedSession>();

/** The turn in flight on a resumed session, which is where its permission gate reads. */
const resumeTurnContext: TurnHolder = {};

/**
 * The permission gate of a resumed session — the same contract as the live chat's
 * (`agent.ts` `permissionExtension`), bound to this module's turn context instead of the live
 * chat's. Fail-open on its own breakage, honoring an explicit Deny, exactly as there.
 */
function resumePermissionExtension(log: (line: string) => void): PiInlineExtension {
	return {
		name: 'picode-permissions',
		hidden: true,
		factory: pi => {
			void pi.on('tool_call', async event => {
				const confirmMemory = vscode.workspace.getConfiguration('picode.memory').get<boolean>('confirmSave', false) && isMemoryWriteCall(event.toolName, event.input);
				if (!confirmMemory && (!shouldAsk(resumeTurnContext.current?.level, event.toolName) || isReadOnlyShellCommand(event.toolName, event.input))) {
					return undefined;
				}
				const stream = resumeTurnContext.current?.stream;
				if (stream === undefined || typeof stream.questionCarousel !== 'function') {
					return confirmMemory ? { block: true, reason: 'Memory approval is unavailable' } : undefined;
				}
				try {
					const answer = await stream.questionCarousel([new vscode.ChatQuestion(
						PERMISSION_QUESTION_ID,
						vscode.ChatQuestionType.SingleSelect,
						confirmMemory ? vscode.l10n.t('Save this memory?') : vscode.l10n.t('PiCode wants to run {0}', event.toolName),
						{
							message: confirmMemory ? memoryCard(event.toolName, event.input)?.running : undefined,
							options: [
								{ id: 'allow', label: vscode.l10n.t('Allow'), value: PERMISSION_ALLOW },
								{ id: 'deny', label: vscode.l10n.t('Deny'), value: 'deny' },
							],
						},
					)]);
					return decisionFromAnswer(answer, event.toolName);
				} catch (error) {
					log(`resumed-session permission question failed: ${error instanceof Error ? error.message : String(error)}`);
					return confirmMemory ? { block: true, reason: 'Memory approval failed' } : undefined;
				}
			});
		},
	};
}

/** The branch copy a conversation ran in, when it is a PiCode worktree that is still there. */
function worktreeOfTranscript(file: string): string | undefined {
	try {
		const firstLine = fs.readFileSync(file, 'utf8').split(/\r?\n/, 1)[0];
		const cwd = sessionHeader(firstLine)?.['cwd'];
		return typeof cwd === 'string' && isPicodeWorktree(cwd) && fs.existsSync(cwd) ? cwd : undefined;
	} catch {
		return undefined;
	}
}

/** The session of one transcript, built once and rebuilt when what it binds to moved. */
async function resumedSessionOf(file: string, deps: AgentDeps): Promise<ResumedSession> {
	const scope = resolveProjectScope();
	const picked = resolveSessionCwd(scope.folders, os.homedir());
	const cwd = worktreeOfTranscript(file) ?? picked.cwd;
	const agentDir = chatAgentDir(deps.distributionRoot);
	const scopeKey = `${scope.mode}\u0000${cwd}\u0000${scope.folders.join('\u0000')}\u0000${scope.area?.slug ?? ''}`;
	const existing = resumed.get(file);
	if (existing !== undefined && existing.scopeKey === scopeKey && existing.agentDir === agentDir) {
		return existing;
	}
	existing?.session.dispose();
	resumed.delete(file);

	const loaded = await loadSdk(deps.distributionRoot, deps.log);
	if (loaded === undefined) {
		throw new Error('this editor has no pi to talk to');
	}
	await ensureProfilePackages({ profileDir: internalProfileDir(deps.distributionRoot), runtimeRoot: piRuntimeRoot(deps.distributionRoot), npmCli: locateNpmCli(), log: deps.log });
	pinAgentDir(agentDir);
	const toolToken: ToolTokenHolder = {};
	const services = await loaded.sdk.createAgentSessionServices({
		cwd,
		...(agentDir === undefined ? {} : { agentDir }),
		...settingsForFolder(loaded.sdk, cwd, agentDir),
		resourceLoaderOptions: {
			extensionFactories: [...loaded.builtins, resumePermissionExtension(deps.log), usageHeadersExtension(), chatModelExtension(), recoveryExtension(resumeTurnContext, deps.log)],
			additionalSkillPaths: bundledSkillPaths(path.join(__dirname, '..')),
			// No terminal for git or npm here: output kept, no password prompts (see agent.ts).
			packageCommandOutput: 'capture',
		},
	});
	// The transcript carries its own model and thinking level in its header; pi restores them
	// (and reports a fallback when the saved model is gone). The editor's MCP servers ride along
	// as custom tools, exactly as the live chat gives them.
	// The transcript's own folder as the session directory: since pi 1.8 an `open` without one files
	// `/new`, `/fork` and `/clone` in the default folder of `cwd`, away from the conversation they came from.
	const sessionManager = loaded.sdk.SessionManager.open(file, path.dirname(file), cwd);
	const settings = readPiChatSettings(key => vscode.workspace.getConfiguration('picode').get(key));
	const created = await loaded.sdk.createAgentSessionFromServices({
		services,
		sessionManager,
		customTools: [
			...piToolsFromEditor(toolToken, { mcp: settings.mcpEnabled }),
			...asPiCustomTools(windowPastConversationTools(agentDir, () => file)),
		],
		...(settings.disabledTools.length === 0 ? {} : { excludeTools: [...settings.disabledTools] }),
	});
	await bindSessionExtensions(created.session, deps.log, resumeTurnContext);
	const entry: ResumedSession = {
		session: created.session,
		sdk: loaded.sdk,
		services,
		sessionManager,
		agentDir,
		scopeKey,
		cwd,
		toolToken,
		chain: Promise.resolve(),
		problems: sessionProblems({
			diagnostics: services.diagnostics,
			extensionErrors: services.resourceLoader.getExtensions().errors,
			modelFallbackMessage: created.modelFallbackMessage,
		}),
	};
	for (const problem of entry.problems) {
		deps.log(`pi resumed session (${problem.kind}): ${problem.text}`);
	}
	resumed.set(file, entry);
	return entry;
}

/**
 * The request handler of one transcript: the prompt appends to the conversation it opens.
 * `vscode.ChatRequestHandler`, shaped for the content provider's session.
 */
export function piResumeRequestHandler(file: string, deps: AgentDeps): vscode.ChatRequestHandler {
	return async (request, _context, response, token) => {
		let answeredBy: string | undefined;
		const prompt = typeof request.prompt === 'string' && request.prompt.trim().length > 0 ? request.prompt : undefined;
		if (prompt === undefined) {
			return {};
		}
		try {
			const resumedSession = await resumedSessionOf(file, deps);
			resumedSession.toolToken.current = request.toolInvocationToken;
			resumeTurnContext.current = {
				stream: response,
				level: permissionLevelOf(request.permissionLevel, vscode.workspace.getConfiguration('chat').get('permissions.default')),
			};
			for (const problem of unseenProblems(resumedSession.problems, shownResumeProblems)) {
				response.warning(problem.text);
			}
			resumedSession.problems = [];
			const scope = resolveProjectScope();
			const picked = resolveSessionCwd(scope.folders, os.homedir());
			const settings = readPiChatSettings(key => vscode.workspace.getConfiguration('picode').get(key));
			const context = settings.attachContext ? contextBlockFor(scope, picked, request.references, settings.contextMode) : undefined;
			const framed = withContext(prompt, context, 'internal');
			// The chat's model picker reaches pi here too, exactly as in the live chat: a session
			// that answered with the previous model while the picker said otherwise is the defect
			// that fix closes.
			const model = modelRefOf(request.model, VENDOR);
			if (model !== undefined) {
				const chosen = resumedSession.services.modelRuntime.getModel(model.providerId, model.modelId);
				const current = resumedSession.session.model;
				const standIn = current !== undefined && resumeTurnContext.recovery?.standIn(`${model.providerId}/${model.modelId}`, `${current.provider}/${current.id}`) === true;
				if (chosen !== undefined && current !== chosen && !standIn) {
					await resumedSession.session.setModel(chosen);
				}
			}
			// One turn at a time on this transcript, and the turn and its ending stay paired —
			// the same discipline the live chat keeps for its own session.
			const previous = resumedSession.chain;
			let release!: () => void;
			resumedSession.chain = new Promise<void>(resolve => { release = resolve; });
			try {
				await previous.catch(() => undefined);
				if (token.isCancellationRequested) {
					return {};
				}
				await runTurn(resumedSession.session, framed, response, token, settings.showReasoning, deps.log, resumedSession.cwd, [], resumeTurnContext, undefined, request.prompt, (request as { sessionResource?: vscode.Uri }).sessionResource?.toString());
				answeredBy = modelName(resumedSession.session.model);
			} finally {
				release();
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			deps.log(`resumed turn failed: ${message}`);
			response.markdown(`\n\n> ${vscode.l10n.t('PiCode: the conversation could not continue — {0}', message)}\n`);
		}
		return answeredBy === undefined ? {} : { details: answeredBy };
	};
}

/** The sessions this window holds open, dropped when the extension shuts down. */
export function disposeResumedSessions(): void {
	for (const entry of resumed.values()) {
		entry.session.dispose();
	}
	resumed.clear();
}

/** Transcripts whose lost folder the owner already answered for in this window. */
const lostFolderAnswered = new Map<string, string | undefined>();

/**
 * The transcript to open, after asking about a folder that is gone.
 *
 * Carrying on here keeps the file as it is. Copying writes a new conversation in the open
 * folder, so the next time it opens without asking. `undefined` means the owner backed out.
 * The answer is remembered for this window, so reopening the same row does not ask again.
 */
export async function transcriptAfterLostFolderQuestion(file: string, headerCwd: unknown, deps: AgentDeps): Promise<string | undefined> {
	if (lostFolderAnswered.has(file)) {
		return lostFolderAnswered.get(file);
	}
	const scope = resolveProjectScope();
	const picked = resolveSessionCwd(scope.folders, os.homedir());
	const lost = lostFolderOf(headerCwd, picked.cwd);
	if (lost === undefined) {
		return file;
	}
	const keep = vscode.l10n.t('Continue here');
	const copy = vscode.l10n.t('Copy to this folder');
	const answer = await vscode.window.showWarningMessage(
		vscode.l10n.t('The folder of this conversation is no longer there.'),
		{ modal: true, detail: vscode.l10n.t('Continue here to keep going in the folder that is open now, or copy the conversation into it so it opens without asking next time.') },
		keep,
		copy,
	);
	let result: string | undefined;
	if (answer === keep) {
		result = file;
	} else if (answer === copy) {
		try {
			const loaded = await loadSdk(deps.distributionRoot, deps.log);
			const agentDir = chatAgentDir(deps.distributionRoot);
			if (loaded === undefined || agentDir === undefined) {
				throw new Error('this editor has no pi to copy with');
			}
			const sessionDir = path.join(agentDir, 'sessions', scope.area?.slug ?? piProjectSlug(picked.cwd));
			const forked = loaded.sdk.SessionManager.forkFrom(file, picked.cwd, sessionDir);
			result = forked.getSessionFile() ?? file;
		} catch (error) {
			deps.log(`copying a conversation to this folder failed: ${error instanceof Error ? error.message : String(error)}`);
			void vscode.window.showWarningMessage(vscode.l10n.t('The conversation could not be copied. It keeps going in its own place.'));
			result = file;
		}
	}
	// Backing out is not remembered: opening the row again asks again.
	if (result !== undefined) {
		lostFolderAnswered.set(file, result);
	}
	return result;
}
