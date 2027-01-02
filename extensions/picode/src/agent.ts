/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { logLine } from './log-line';
import { agentProfilesExtension } from './agent-profiles-live';
import { agentProgressExtension } from './agent-progress-live';
import { GENTLE_REVIEW_SETTING, hasUnmanagedGentleRuntime, prepareGentleReview } from './gentle-review-runtime';
import * as vscode from 'vscode';
import { withContext } from './context';
import { chatConfirm } from './mcp-confirm';
import { isInsideAnyFolder, parseOutsidePathRequest, SharedAsks } from './outside-path';
import { worktreeOfSession, changedFiles, currentBranch, noteTurnBranch, projectOfSession, renameRecordedBranch, titleOfSession, updateSessionGitStore, withTitle } from './session-git';
import { transcriptFolder, writeNamedTranscript } from './session-transcript';
import { branchSlugOf, isPlaceholderBranch, openWorktree, placeholderBranch, renameBranch, repoRootOf, setActiveChatFolder } from './session-worktree';
import { contextBlockFor } from './editor-context';
import { imagesOf, type PiImage } from './chat-images';
import { generatedImagesOf, isImageCreationTool } from './generated-images';
import { readPiChatSettings, THINKING_LEVELS } from './piConfig';
import { compareModels, MAX_COMPARED_MODELS, MIN_COMPARED_MODELS, renderComparison } from './compare-models';
import { listModels } from './wizard-models';
import { chatAgentDir, internalProfileDir, piRuntimeRoot, readRuntimeMode, resolveProjectScope, sdkEntryCandidates, sessionWindow } from './runtime';
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs';
import { mcpBuiltinWithExistingCwd } from './mcp-cwd';
import { mcpServerNameOfTool } from './mcp-provider';
import { contextBreakdown, type IContextBreakdown } from './context-breakdown';
import { foldersFrom, projectFolderOf, resolveSessionCwd } from './session-cwd';
import { bundledSkillPaths } from './bundled-skills';
import { readAppClients } from './app-clients';
import { readGoogleClient } from './google-plugins';
import { loadedSkillAliases, NO_PLUGINS, type PluginSkill, pluginMcpExtension, PLUGINS_LIST_COMMAND, pluginsSignature, readPlugins } from './plugins';
import { asPiCustomTools, piToolsFromEditor, type ToolTokenHolder } from './mcp';
import { windowPastConversationTools } from './past-conversations-window';
import { scheduleMessageTool } from './schedule-tool';
import { mcpHealth } from './mcp-health';
import { mcpNotice, mcpNoticeLine } from './mcp-notice';
import { sessionProblems, unseenProblems, type SessionProblem } from './session-problems';
import { recordLoadFailures } from './package-warnings';
import {
	decisionFromAnswer,
	isReadOnlyShellCommand,
	permissionLevelOf,
	PERMISSION_ALLOW,
	PERMISSION_QUESTION_ID,
	shouldAsk,
} from './permissions';
import { BROWSER_TOOL_IDS, editorTools, toolSetSignature, type EditorToolInfo } from './mcpTools';
import { toolInputText, toolOutputText, toolProgress } from './progress';
import { appendDelta, CommandRunTracker, commandEnded, commandStarted, extractCommandText, extractStreamText, forgetCommand, isStreamedCommand, type CommandRun } from './command-output';
import { firstCacheMiss, piNotice, type PiNotices } from './pi-notices';
import { computerLabels } from './computer-labels';
import { COMPUTER_ACTION_TOOL, COMPUTER_SCREENSHOT_TOOL, COMPUTER_SETTING, COMPUTER_TOOLS, computerControlExtension } from './computer-control';
import { createComputerHelper, type ComputerHelper } from './computer-helper';
import { isMemoryTool, isMemoryWriteCall, memoryCard, memoryCardData, memoryToolCard, type MemoryCard, type MemoryCardState } from './memory-cards';
import { LateTurnCollector, type LateTurnEvent } from './late-turn';
import { commandCardFiles } from './command-card-files';
import { showLiveOutput } from './live-output-panel';
import { filesMadeSince } from './artifacts';
import { AgentCardBook, agentsBlock, commandCardBlock, CommandCardBook, filesBlock, isSubagentTool, jobCardBlock, JobCardBook, toolActivity, type AgentCardRow, type CommandCardRow, type JobCardRow } from './agent-cards';
import { TODO_TOOL_NAME, TodoTracker, todoFromResult, type TodoBoard } from './agent-todo';
import { BackgroundJobTracker, backgroundJobRows, finishedJobRows, backgroundJobStartOf, gentleJobEndedBy, gentleJobOfToolResult, type BackgroundJob, type JobOutcome } from './background-jobs';
import {
	beforeUriPathOf,
	countLineChanges,
	TurnEditLedger,
	forgetUndoableTurn,
	isFileMutationTool,
	mutatedPathOf,
	PICODE_BEFORE_SCHEME,
	rememberTurnForUndo,
	undoableTurn,
	undoEdits,
	wasUndone,
} from './chat-edits';
import { beginSnapshot, recordedTurn, snapshotUri, storedContent, undoRecordedTurn, type RunningSnapshot } from './time-machine-live';
import { markUnread } from './unread-live';
import { copyToCloud } from './cloud-copies';
import { confirmModelSwitch, recordAnswer } from './pulse-live';
import { CommandProof, REPORT_CHECKS_SETTING, REPORT_CHECKS_TOOL, reportChecksExtension, type CheckItem, type JudgedCheck } from './report-checks';
import {
	BACKGROUND_TOOL,
	backgroundCallOf,
	backgroundCompletionOf,
	backgroundResultOf,
	backgroundStartFrom,
	completionOutcome,
	isBackgroundTool,
	jobCardRefOf,
	OUTPUT_TAIL_BYTES,
	outputTail,
	runningResultLine,
	type BackgroundCall,
} from './background-cards';
import { builtinsModuleOf, loadPiSdk, piBuiltinExtensions, type OfficialSdk } from './piSdk';
import { setStartupState, trackStartup } from './startup-status';
import { canPrepareSession, createWarmup } from './agent-warmup';
import { loadOneByOne, preloadElsewhere } from './agent-preload';
import { recordTiming } from './perf-timings';
import { isFolderTrusted, settingsForFolder } from './folder-trust';
import { ensureProfilePackages } from './packages-install';
import { classifyRecoveryResponse, confirmEngineRecovery, confirmNpmRecovery, confirmRuntimeRecovery, hasUpdatedExtensionError, pendingEngineRecovery, pendingEngineVersion, pendingNpmRecovery, pendingRuntimeRecovery, recoverNpmOnStartup, recoverRuntimeOnStartup, RecoveryBusyError, recoveryReadyForHost, rememberFailedVersions, restoreNpmRecovery, restoreRuntimeRecovery } from './update-recovery';
import { compareVersions } from './memory-update';
import { activeMemoryVersion, awaitMemoryReady, restoreMemoryEngine } from './engram-activation';
import { locateNpmCli } from './npm-run';
import { piProjectSlug, windowSessionsReport } from './sessions-provider';
import { forwardPromptToPhone, isPhoneOwned, transcriptKeyOf } from './phone-chat-sync';
import { findTaskSession, TASK_ENTRY_TYPE, taskStatus, type SessionEntryLike, type TaskMark } from './agent-bridge-task';
import { chatSlashCommandsOf, piArgumentCompletionsOf, piCommandsOfRunner, type PiCommand } from './command-registry';
import { modelRefOf } from './providerIds';
import { VENDOR } from './providers';
import { gentleAgents, isActiveStatus } from './gentle-agents-store';
import { isRunning as isAgentTaskRunning, isTaskId, transcriptOf as transcriptOfTask, transcriptOfJson as transcriptOfTaskJson, transcriptText } from './agent-transcript';
import { chatsToRelease, goesOnInTranscript, needsNewTranscript, takeTurn } from './live-chats';
import { taskBoardData } from './tasks-view';
import { conversationName, isSlashCommand } from './context';
import { isAgentModelsCommand } from './gentle-models';
import { keepBackgroundChoice } from './gentle-settings';
import { isAgentModelsNotice, isExpectedHelperNotice, isSessionTransportNotice, isSkillRegistryNotice, isStartupHousekeepingNotice, styledExtensionNotice } from './extension-notices';
import { recordUsageHeaders } from './subscription-usage';
import { backupModelRefs, BACKUP_MODELS_SETTING, ChatRecovery, chatRecoveryExtension, type RecoveryNotice } from './chat-recovery';
import { describeFailure } from './subagent-failure';
import { CHAT_MODEL_ENV } from './subagent-model-fallback';
import { conversationExportFormat, displayedCustomText, EDITOR_COMMANDS, editorCommandDestination, isKnownCommand, isListedCommand, LEARNED_TERMINAL_ONLY, panelText, parseSlash, routeSlash, sessionStatsMarkdown, type SlashContext, type UnavailableCommand, withColonForm } from './chat-commands';
import { LearnedCommands, terminalOnlyVerdict } from './learned-commands';
import { EXIT_PLAN_TOOL, PRESENT_PLAN_TOOL, isPlanning, planModeExtension, setPlanning, type PlanResultDetails } from './plan-mode';
import { OPEN_PLAN_COMMAND, planLabels, plansDirOf, recordPlanSteps, showChatPlan } from './plan-mode-ui';
import { SUMMARIZE_AT_SETTING, roomInUse, summarizeLimit } from './compaction-limit';
import { APPROVAL_PROMPT, approvalRequest, helperVisionExtension, imageNote, isSafeVerdict, plainAnswer, riskCheckExtension, seesImages } from './helper-models';
import { askHelper, askModel, chosenHelper, describeImage, helperModel, memorySearchesFor, registerHelpers } from './helper-run';
import { riskOf } from './goal-guard';
import { cleanTitle, lightSummaryExtension, TITLE_PROMPT, titleRequest, type Summarize } from './light-model';
import { PROPOSE_NEW_SESSION_TOOL, newSessionOfferExtension, type NewSessionResultDetails } from './new-session-offer';
import { OPEN_CHAT_SESSION_COMMAND, newSessionLabels, newSessionOffersEnabled, permissionLabels, startSessionWithBrief } from './new-session-offer-ui';
import { pieceSeparator } from './answer-text';
import { appendSystemSources } from './instructions';
import { chatStyleExtension } from './chat-style';
import type { Risk } from './goal-guard';
import { GOAL_TOOL, goalExtension, parseGoalArgs, previewShows } from './goal-mode';
import { type MomentumSession, setUnfinishedWorkCheck, UNFINISHED_WORK_SETTING } from './unfinished-work';
import { configuredGoalSteps, goals, goalStatusText, recallGoal, registerGoalMode, riskQuestion } from './goal-mode-ui';
import { ASK_PERMISSION_TOOL, askPermissionExtension, type PermissionResultDetails } from './ask-permission';
import { SIGN_IN_TOOL, signInExtension, type SignInResultDetails } from './sign-in';
import { signInHooks } from './sign-in-ui';
import { PROPOSE_INSTRUCTION_TOOL, instructionProposalExtension, type InstructionResultDetails } from './instruction-proposal';
import { instructionLabels, instructionProposalsEnabled } from './instructions-ui';
import { learnSkillExtension, SAVE_SKILL_TOOL, type SkillResultDetails } from './learn-skill';
import { closeSkillDraft, learnRequest, readSkillDraft, showSkillDraft, skillLabels } from './learn-skill-ui';
import { imageGenerationExtension } from './image-generation';
import { summariseSessionUsage, type SessionUsage } from './session-usage';
import { commitMessageRequest, COMMIT_MESSAGE_PROMPT, messageSources } from './review-repo';
import { cleanEnhanced, ENHANCE_CANCEL_COMMAND, ENHANCE_COMMAND, ENHANCE_SYSTEM_PROMPT, enhanceRequest, matchingMemories, projectInstructions, referencedPaths, type EnhanceFile } from './prompt-enhance';
export type { SessionUsage };

/**
 * `@pi` inside the editor's own chat.
 *
 * This is what makes the chat exist at all. The editor only shows its chat when it has an
 * agent to talk to — with Copilot gone and nobody registered, it hides the view. Registering
 * here supplies that agent, and it is supplied the way this product wants it: **as the
 * editor's agent**, not as a panel, a tab or a window of our own. Nothing is drawn by this
 * file; the conversation happens in Chat.
 *
 * The owner's requirement behind it is blunt and it is the shape of this module: *"I want it
 * to work, without me having to configure anything beyond the provider"*. So
 * nothing here asks the owner anything. It finds pi by itself, opens a session by itself, and
 * the only thing the owner ever fills in is which provider to talk to.
 *
 * ## What the chat and pi share
 *
 * Four things travel between them, and each one is a decision the owner already made in the
 * editor:
 *
 * - **the model**: the one selected in the chat is the one pi runs, and switching it mid
 *   conversation switches pi's session too. A picker that did not reach pi would be a lie;
 * - **the thinking level**: `Settings > Chat > Pi`, left to pi's own default when unset;
 * - **the context**: the folder, the open file and the selection travel with the prompt when
 *   `picode.context.attach` is on, so "fix this" means the file he is looking at;
 * - **the thinking**: pi's reasoning is written into the chat only if `picode.pi.reasoning` says
 *   so, because it is long and most of the time he does not want it.
 */

/* ------------------------------------------------------------------ *
 * The pi types this module calls, typed structurally
 * ------------------------------------------------------------------ */

interface PiDelta {
	readonly type: string;
	readonly contentIndex?: number;
	readonly delta?: string;
}

interface PiEvent {
	readonly type: string;
	readonly message?: { readonly role?: unknown; readonly errorMessage?: unknown };
	readonly assistantMessageEvent?: PiDelta;
	readonly toolCallId?: string;
	readonly toolName?: string;
	readonly args?: unknown;
	readonly result?: unknown;
	readonly partialResult?: unknown;
	readonly isError?: boolean;
}

/**
 * pi's `Model`, opaque here: it is handed back to pi and never inspected.
 *
 * pi's own type, named from pi's own signature (`createAgentSessionFromServices`' `model`) —
 * the model a session runs on is pi's object from `modelRuntime.getModel`, so this is the
 * exact type, not a copy of its fields that the next pin could contradict.
 */
export type PiModel = NonNullable<Parameters<OfficialSdk['createAgentSessionFromServices']>[0]['model']>;

/** The `tool_call` event pi hands an extension, reduced to what a permission asks: which tool, with what. */
interface PiToolCallEvent {
	readonly toolName: string;
	readonly input?: unknown;
}

/** What a `tool_call` handler may return: block with a reason, or nothing to let it run. */
interface PiToolCallResult {
	block?: boolean;
	reason?: string;
}

/**
 * pi's extension API, reduced to the events this bridge listens on.
 *
 * `before_agent_start` is how a section reaches the system prompt: pi hands the pending options
 * before every prompt and whatever is written into `sections` is rendered as `<name>…</name>`
 * (`system-prompt.js`). The tool list is read at the same moment, because the memory protocol is
 * only offered when the tools it names are actually there.
 */
interface PiExtensionApi {
	on(event: 'tool_call', handler: (event: PiToolCallEvent) => Promise<PiToolCallResult | undefined>): () => void;
	on(event: 'before_agent_start', handler: (event: PiBeforeAgentStartEvent, ctx: { readonly model?: PiModelRef }) => void | Promise<void>): () => void;
	on(event: 'model_select', handler: (event: { readonly model?: PiModelRef }) => void): () => void;
	on(event: 'after_provider_response', handler: (event: { readonly headers: Record<string, string> }) => void): () => void;
	getAllTools(): readonly PiKnownTool[];
}

/** The name of a model as its provider writes it, shown under the answer it gave. */
export function modelName(model: unknown): string | undefined {
	const { name, id } = (model ?? {}) as { name?: unknown; id?: unknown };
	return typeof name === 'string' && name.length > 0 ? name : typeof id === 'string' && id.length > 0 ? id : undefined;
}

interface PiModelRef {
	readonly provider: string;
	readonly id: string;
}

interface PiBeforeAgentStartEvent {
	readonly systemPromptOptions: { readonly sections: Record<string, string> };
}

interface PiKnownTool {
	readonly name: string;
}

/**
 * A factory pi's built-in extensions return: it registers that extension's tools on the session.
 *
 * The shape of every entry of pi's `builtInExtensions` list, too — the chat hands pi's own entries
 * to the session unchanged, beside this editor's own factory.
 */
type PiExtensionFactory = (pi: PiExtensionApi) => void | Promise<void>;

/** pi's inline extension shape (`resourceLoaderOptions.extensionFactories`). */
export interface PiInlineExtension {
	name: string;
	factory: PiExtensionFactory;
	hidden?: boolean;
	/** Marks the entry as the code of a `builtin:<name>` path — what makes pi's map take it. */
	builtin?: true;
	/** See pi's `InlineExtension`: another extension registering the same name replaces this one. */
	replaceable?: boolean;
}

/** pi's session manager instance, created once and handed back to pi across a session's rebuilds. */

/** pi's own session: exactly what `createAgentSessionFromServices` answers with. */
type OfficialSession = Awaited<ReturnType<OfficialSdk['createAgentSessionFromServices']>>['session'];

/** pi's own UI context: what `bindExtensions` declares its `uiContext` to be. */
type OfficialUiContext = NonNullable<Parameters<NonNullable<OfficialSession['bindExtensions']>>[0]['uiContext']>;

export interface PiSession {
	readonly sessionId: string;
	readonly isStreaming: boolean;
	readonly model?: PiModel;
	readonly sessionManager?: { getEntries(): readonly unknown[]; getBranch?(): readonly unknown[] };
	readonly thinkingLevel?: string;
	/**
	 * Send a prompt. While {@link isStreaming}, pi **requires** the queueing choice and refuses the
	 * prompt without it — «Agent is already processing. Specify streamingBehavior ('steer' or
	 * 'followUp') to queue the message» — which is what the owner read when he asked how it was going
	 * while a background job's result was being processed.
	 */
	prompt(text: string, options?: { readonly streamingBehavior?: 'steer' | 'followUp'; readonly images?: readonly PiImage[] }): Promise<void>;
	abort(): Promise<void>;
	subscribe(listener: (event: PiEvent) => void): () => void;
	setModel(model: PiModel): Promise<void>;
	setThinkingLevel(level: string): void;
	/**
	 * Starts the session's extensions, and **that** is what emits `session_start`. Absent in a pi
	 * old enough not to have it, so the caller checks — see `bindSessionExtensions`.
	 *
	 * The bindings parameter is pi's own (`ExtensionBindings`, named from pi's method): what the
	 * chat's question carousel stands in for is documented where it is built.
	 */
	bindExtensions?(bindings: Parameters<NonNullable<OfficialSession['bindExtensions']>>[0]): Promise<void>;
	/**
	 * The tools the running session exposes, by name. Present in pi 1.1.0; read defensively
	 * (optional call) because the SDK is loaded at runtime and older pins may lack it. The
	 * `mcp__<server>__<tool>` names are how the session's **connected** MCP servers are
	 * discovered — servers no file declares, brought in by pi extensions and plugins.
	 */
	getAllTools?(): ReadonlyArray<{ readonly name: string; readonly description?: string; readonly parameters?: unknown }>;
	/** The tools declared to the model, a subset of {@link getAllTools}. */
	getActiveToolNames?(): string[];
	/** The system text as the model gets it; what the Context block of Status splits into parts. */
	readonly systemPrompt?: string;
	readonly messages?: readonly unknown[];
	getContextUsage?(): { readonly tokens: number | null; readonly contextWindow: number; readonly percent: number | null } | undefined;
	/** The thinking levels the session's model accepts (pi 1.6: GPT-6.2 refuses `off` and `minimal`). */
	getAvailableThinkingLevels?(): readonly string[];
	readonly settingsManager?: { getCompactionSettings?(model?: PiModel): { readonly reserveTokens: number } | undefined };
	/** Names the conversation: what another session sees it as, and what its transcript records. */
	setSessionName?(name: string): void;
	/** The members the editor's answers to pi's terminal commands use (`chat-commands.ts`); optional, read defensively. */
	readonly sessionName?: string;
	compact?(customInstructions?: string): Promise<unknown>;
	getSessionStats?(): PiSessionStats;
	exportToHtml?(outputPath?: string): Promise<string>;
	exportToJsonl?(outputPath?: string): string;
	getLastAssistantText?(): string | undefined;
	readonly promptTemplates?: ReadonlyArray<{ readonly name: string; readonly description?: string; readonly argumentHint?: string }>;
	readonly resourceLoader?: { getSkills?(): { readonly skills: ReadonlyArray<{ readonly name: string; readonly baseDir?: string }> } };
	dispose(): void;
}

/** pi's `getSessionStats()`, reduced to what `/session` shows. */
interface PiSessionStats {
	readonly userMessages?: number;
	readonly assistantMessages?: number;
	readonly toolCalls?: number;
	readonly tokens?: { readonly input?: number; readonly output?: number; readonly cacheRead?: number };
	readonly cost?: number;
	readonly contextUsage?: { readonly percent?: number | null };
}

/**
 * pi's runtime services for one working directory: **pi's own type**.
 *
 * What is created here and what is handed back to pi (`createAgentSessionFromServices`)
 * therefore round-trips exactly, and the reads this editor makes of it — `modelRuntime.getModel`,
 * `diagnostics` — are pi's own members rather than a copy of them written down here.
 */
export type PiServices = Awaited<ReturnType<OfficialSdk['createAgentSessionServices']>>;

export interface PiSdk {
	/** Told whether the folder is trusted, so pi does not load an untrusted folder's `.pi`. */
	SettingsManager: OfficialSdk['SettingsManager'];
	/** The options this editor passes: inline extensions of this embedded session (the permission gate and pi's MCP) (`resourceLoaderOptions`, see `mcp.ts`). */
	createAgentSessionServices: OfficialSdk['createAgentSessionServices'];
	/** What this editor passes: `customTools` are the editor's MCP tools given to pi as its own (see `mcp.ts`), `excludeTools` the agent tools that stay off (see `piConfig.ts`). */
	createAgentSessionFromServices: OfficialSdk['createAgentSessionFromServices'];
	// `sessionDir` is pi's optional override; without it pi resolves the machine's
	// default, which is right for the external pi and a leak for the internal one.
	// The internal mode passes pi's own default **shape**: the per-project folder
	// under this profile's `sessions/` (see the sessionManager creation below).
	SessionManager: OfficialSdk['SessionManager'];
	/** The agent's own summary of a conversation, for writing it with the light model (`light-model.ts`). */
	compact?: OfficialSdk['compact'];
}

/**
 * pi's entry, loaded and checked for the two methods an agent turn needs — **and** the built-in
 * extension entries pi ships beside it.
 *
 * The built-ins are the piece a session cannot work without and also cannot invent: pi builds its
 * built-in map **from the factories the caller passes** (`resource-loader.js` line 246), so a session
 * built with only this editor's factories would have no `builtin:mcp`, no `/mcp`, and no MCP servers
 * connected at all. pi's own CLI avoids that by prepending its built-in list to the caller's
 * factories (`dist/main.js:451`); the list lives in `dist/extensions/index.js` beside the entry and
 * is loaded from the **same install** the SDK was, so the session never mixes one pi's built-ins
 * into another's. What loads then follows pi's own rules: every built-in is enabled by default
 * unless the profile's `extensions` setting excludes it (`package-manager.js` line 738), so the
 * owner's `pi config` choices — including `-builtin:mcp` — stay in charge without this editor
 * taking a position on individual names, which would go stale at the next pi version.
 *
 * A built-in module that is missing or unreadable is logged, not fatal: the session still runs,
 * its MCP is simply absent, and the host guard (`mcp-host-support`) tells the owner why.
 */
interface PiSdkWithBuiltins {
	sdk: PiSdk;
	builtins: readonly PiInlineExtension[];
}

export async function loadSdk(distributionRoot: string, log: (line: string) => void): Promise<PiSdkWithBuiltins | undefined> {
	await awaitMemoryReady();
	const loaded = await loadPiSdk<Partial<PiSdk>>(sdkEntryCandidates(distributionRoot));
	if ('problem' in loaded) {
		log(loaded.problem);
		return undefined;
	}
	if (typeof loaded.sdk?.createAgentSessionServices !== 'function' || typeof loaded.sdk.createAgentSessionFromServices !== 'function') {
		return undefined;
	}
	// The built-in module beside the entry that was actually loaded, so the factories handed to the
	// session are the ones this pi knows by name (`builtin:mcp` resolves against this same map).
	const builtinsLoad = await loadPiSdk<{ builtInExtensions?: unknown }>([builtinsModuleOf(loaded.entry)]);
	if ('problem' in builtinsLoad) {
		log(`pi built-in extensions: ${builtinsLoad.problem} — the session runs without them (no MCP connector)`);
		return { sdk: loaded.sdk as PiSdk, builtins: [] };
	}
	const read = piBuiltinExtensions(builtinsLoad.sdk);
	for (const skip of read.skipped) {
		log(`pi built-in extensions: skipped ${skip}`);
	}
	// The one built-in this editor re-wraps: pi's `mcp` extension decides each stdio server's
	// working directory and spawns the server there, and when that directory is not on disk Node
	// answers `spawn node ENOENT` — or `spawn C:\WINDOWS\system32\cmd.exe ENOENT` for the `.cmd`
	// shims cross-spawn routes through cmd.exe — naming eight healthy commands for one missing
	// directory (the multi-root workspace keeps a folder in `workspaceFolders` after it is moved,
	// renamed or deleted). The wrapper keeps pi's own extension and only guards the transport's
	// `cwd`: a missing directory never stops a server, and the sentence the owner reads names the
	// directory, not the command. Everything else — config, OAuth, `/mcp` — stays pi's.
	const mcp = await mcpBuiltinWithExistingCwd(loaded.entry, log);
	const builtins = mcp === undefined ? read.builtins : read.builtins.map(entry => (entry.name === 'mcp' ? mcp : entry));
	return { sdk: loaded.sdk as PiSdk, builtins };
}

/**
 * The card a memory write gets: the call while it runs, and the same card once the engine answers.
 *
 * This is the one place the transcript answers *did it keep that?* in words instead of in a tool
 * name: while the store is being written the row says what is being kept, and when it ends it says
 * it was kept and where. The body stays the ordinary card's — the call's arguments and the engine's
 * answer — so the detail is still one click away and nothing is hidden behind a friendly sentence.
 */
function pushMemoryCard(
	stream: vscode.ChatResponseStream,
	toolCallId: string,
	card: MemoryCard,
	state: MemoryCardState,
	args: unknown,
	result: unknown,
	log: (line: string) => void,
): void {
	try {
		const part = new vscode.ChatToolInvocationPart(card.toolName, toolCallId);
		part.invocationMessage = card.running;
		part.pastTenseMessage = state === 'failed' ? card.failed : card.done;
		part.toolSpecificData = memoryCardData(toolInputText(args), toolOutputText(result));
		part.enablePartialUpdate = true;
		part.isComplete = state !== 'running';
		part.isError = state === 'failed';
		stream.push(part);
	} catch (error) {
		// The card is a window onto the work; losing the window must not end the turn.
		log(`memory card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/**
 * The fallback card for a background job when its live card cannot be drawn (no chat to tie it to).
 *
 * The live card is the `picode-job` block the chat reads from the connector while the job runs. This
 * is only the old collapsed tool row, kept so a job outside a chat still leaves a trace.
 */
function pushBackgroundCard(stream: vscode.ChatResponseStream, toolCallId: string, call: BackgroundCall, jobNumber: string | undefined, log: (line: string) => void, failed = false): void {
	try {
		const subagent = new vscode.ChatSubagentToolInvocationData(
			jobNumber === undefined ? vscode.l10n.t('Starting in the background') : vscode.l10n.t('Running in the background'),
			call.label ?? vscode.l10n.t('background job'),
			call.command ?? '',
			failed ? vscode.l10n.t('failed') : runningResultLine(jobNumber),
		);
		const part = new vscode.ChatToolInvocationPart(BACKGROUND_TOOL, toolCallId);
		part.toolSpecificData = subagent;
		part.enablePartialUpdate = true;
		part.isComplete = false;
		stream.push(part);
	} catch (error) {
		log(`background card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/* ------------------------------------------------------------------ *
 * The tools, as the chat can see them
 * ------------------------------------------------------------------ */

/**
 * Pushes one tool card: the same line the progress pill showed, kept in the transcript.
 *
 * The progress line is gone as soon as the tool ends, so a turn that read four files and ran one
 * command left no trace in the answer of what it actually did. This card is that trace, and it is
 * the chat's own generic tool row (`ChatSimpleToolResultData`): collapsed to one line, with the
 * call's arguments and the tool's answer behind it, so the transcript stays readable while the
 * detail is still one click away.
 *
 * The start and the end are the same card updated in place — same `toolCallId`, same
 * `enablePartialUpdate` — so a call reads as one row that ends, not as two rows that repeat.
 */
function pushToolCard(
	stream: vscode.ChatResponseStream,
	toolName: string,
	toolCallId: string,
	args: unknown,
	result: unknown,
	isError: boolean,
	log: (line: string) => void,
): void {
	try {
		const line = toolProgress(toolName, args);
		const part = new vscode.ChatToolInvocationPart(toolName, toolCallId);
		part.invocationMessage = line;
		part.pastTenseMessage = isError ? vscode.l10n.t('{0} — failed', line) : line;
		part.toolSpecificData = { input: toolInputText(args, toolName), output: toolOutputText(result) };
		part.enablePartialUpdate = true;
		part.isComplete = result !== undefined;
		part.isError = isError;
		if (isImageCreationTool(toolName)) {
			if (isError) {
				part.isComplete = true;
				part.pastTenseMessage = vscode.l10n.t('Image generation failed');
			} else if (part.isComplete) {
				part.pastTenseMessage = vscode.l10n.t('Image generation finished');
			} else {
				part.invocationMessage = new vscode.MarkdownString('$(loading~spin) ', true).appendText(line);
				part.pastTenseMessage = undefined;
			}
		}
		stream.push(part);
	} catch (error) {
		// The card is a window onto the work; losing the window must not end the turn.
		log(`tool card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/**
 * Whether a tool already gets a card of its own.
 *
 * A background job and a memory call have richer cards (`background-cards.ts`,
 * `memory-cards.ts`), and the editor writes its own row for each browser call
 * ("Opened Demo shop"): a generic row beside them would say the same thing twice,
 * the second time by the tool's code name.
 */
function hasOwnToolCard(toolName: string): boolean {
	return BROWSER_TOOL_IDS.has(toolName) || isBackgroundTool(toolName) || isSubagentTool(toolName) || isMemoryTool(toolName) || toolName === PRESENT_PLAN_TOOL || toolName === EXIT_PLAN_TOOL || toolName === PROPOSE_NEW_SESSION_TOOL || toolName === ASK_PERMISSION_TOOL || toolName === SIGN_IN_TOOL || toolName === GOAL_TOOL || toolName === PROPOSE_INSTRUCTION_TOOL || toolName === SAVE_SKILL_TOOL || toolName === REPORT_CHECKS_TOOL || COMPUTER_TOOLS.includes(toolName);
}

/** The one helper of the editor, started the first time a chat uses the computer. */
let computerHelper: ComputerHelper | undefined;

function computerExtension(turn: TurnHolder, log: (line: string) => void): PiInlineExtension {
	// `out/` is one level down from the connector's `computer/` folder.
	computerHelper ??= createComputerHelper(path.join(__dirname, '..', 'computer'), () => vscode.l10n.t('Stop'), log);
	return computerControlExtension({
		enabled: () => vscode.workspace.getConfiguration().get<boolean>(COMPUTER_SETTING, false),
		helper: computerHelper,
		ask: async (title, options) => selectAnswerText(await askExtensionInChat(turn, 'select', title, undefined, options, log)),
		labels: computerLabels(),
	}) as unknown as PiInlineExtension;
}

/** The row of a computer tool: what PiCode did, said in words. */
function pushComputerCard(stream: vscode.ChatResponseStream, toolCallId: string, toolName: string, args: unknown, result: unknown, isError: boolean, done: boolean, log: (line: string) => void): void {
	try {
		const details = (result as { details?: { app?: string; refused?: boolean } } | undefined)?.details;
		const app = details?.app ?? vscode.l10n.t('a window');
		const action = (args as { action?: unknown } | undefined)?.action;
		const running = toolName === COMPUTER_SCREENSHOT_TOOL ? vscode.l10n.t('Looking at a window')
			: toolName === COMPUTER_ACTION_TOOL ? vscode.l10n.t('Using a window') : vscode.l10n.t('Listing the open windows');
		const finished = isError || details?.refused ? vscode.l10n.t('Could not use {0}', app)
			: toolName === COMPUTER_SCREENSHOT_TOOL ? vscode.l10n.t('Looked at {0}', app)
				: toolName !== COMPUTER_ACTION_TOOL ? vscode.l10n.t('Listed the open windows')
					: action === 'type' ? vscode.l10n.t('Typed in {0}', app)
						: action === 'key' ? vscode.l10n.t('Pressed keys in {0}', app)
							: action === 'scroll' ? vscode.l10n.t('Scrolled {0}', app) : vscode.l10n.t('Clicked in {0}', app);
		const part = new vscode.ChatToolInvocationPart(toolName, toolCallId);
		part.invocationMessage = running;
		part.pastTenseMessage = finished;
		part.toolSpecificData = { input: toolInputText(args), output: toolOutputText(result) };
		part.enablePartialUpdate = true;
		part.isComplete = done;
		part.isError = isError;
		stream.push(part);
	} catch (error) {
		log(`computer card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/**
 * The card a plan gets in plan mode: one short row and an "Open plan" button. The plan itself is
 * its own document next to the chat (`plan-mode.ts`), so the transcript does not repeat it.
 */
function pushPlanCard(stream: vscode.ChatResponseStream, toolCallId: string, result: unknown, isError: boolean, log: (line: string) => void): void {
	try {
		const details = (result as { details?: PlanResultDetails } | undefined)?.details;
		const running = result === undefined;
		if (!running && details?.saveError !== undefined) {
			// The reason the plan could not be saved, so the real cause is in the log instead of
			// only the card's plain sentence.
			log(`the plan could not be saved: ${details.saveError}`);
		}
		const part = new vscode.ChatToolInvocationPart(PRESENT_PLAN_TOOL, toolCallId);
		part.invocationMessage = vscode.l10n.t('Writing the plan…');
		part.pastTenseMessage = details?.file === undefined
			? vscode.l10n.t('The plan could not be saved')
			: details.approved
				? vscode.l10n.t('Plan approved: {0}', details.title)
				: vscode.l10n.t('Plan ready: {0}', details.title);
		part.toolSpecificData = { input: '', output: details?.file === undefined ? '' : details.title };
		part.enablePartialUpdate = true;
		part.isComplete = !running;
		part.isError = !running && (isError || details?.file === undefined);
		stream.push(part);
		if (!running && details?.file !== undefined) {
			stream.button({ command: OPEN_PLAN_COMMAND, arguments: [details.file], title: vscode.l10n.t('Open plan') });
		}
	} catch (error) {
		log(`plan card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/**
 * The card a new session offer leaves once it is answered: where the task went, and a link to the
 * new session when it moved. The question itself is the chat's own card, with its two buttons.
 */
function pushNewSessionCard(stream: vscode.ChatResponseStream, toolCallId: string, result: unknown, isError: boolean, log: (line: string) => void): void {
	try {
		const details = (result as { details?: NewSessionResultDetails } | undefined)?.details;
		const running = result === undefined;
		// An offer that was never shown (setting off, first message) leaves no trace in the chat.
		if (!running && (details === undefined || details.outcome === 'skipped') && !isError) {
			return;
		}
		const part = new vscode.ChatToolInvocationPart(PROPOSE_NEW_SESSION_TOOL, toolCallId);
		part.invocationMessage = vscode.l10n.t('Asking where to work on it…');
		part.pastTenseMessage = details?.outcome === 'new'
			? vscode.l10n.t('Moved to a new session: {0}', details.title)
			: vscode.l10n.t('Working on it here: {0}', details?.title ?? '');
		part.toolSpecificData = { input: '', output: details?.title ?? '' };
		part.enablePartialUpdate = true;
		part.isComplete = !running;
		part.isError = !running && isError;
		stream.push(part);
		if (!running && details?.outcome === 'new' && details.session !== undefined) {
			stream.button({ command: OPEN_CHAT_SESSION_COMMAND, arguments: [details.session], title: vscode.l10n.t('$(arrow-right) Open the new session') });
		}
	} catch (error) {
		log(`new session card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/**
 * The row a proposal to save a preference leaves once it is answered (`instruction-proposal.ts`),
 * with a way to the page when something was written. The question itself is the chat's own card.
 */
function pushInstructionCard(stream: vscode.ChatResponseStream, toolCallId: string, result: unknown, isError: boolean, log: (line: string) => void): void {
	try {
		const details = (result as { details?: InstructionResultDetails } | undefined)?.details;
		const running = result === undefined;
		// A proposal that was never shown (setting off, already saved, asked before) leaves no trace.
		if (!running && (details === undefined || details.outcome === 'skipped') && !isError) {
			return;
		}
		const line = details?.line ?? '';
		const part = new vscode.ChatToolInvocationPart(PROPOSE_INSTRUCTION_TOOL, toolCallId);
		part.invocationMessage = vscode.l10n.t('Asking about your instructions…');
		part.pastTenseMessage = details?.outcome === 'saved'
			? vscode.l10n.t('Saved to your instructions: {0}', line)
			: details?.outcome === 'removed'
				? vscode.l10n.t('Removed from your instructions: {0}', line)
				: vscode.l10n.t('Your instructions are unchanged');
		part.toolSpecificData = { input: '', output: line };
		part.enablePartialUpdate = true;
		part.isComplete = !running;
		part.isError = !running && isError;
		stream.push(part);
		if (!running && (details?.outcome === 'saved' || details?.outcome === 'removed')) {
			stream.button({ command: 'picode.instructions.open', arguments: [], title: vscode.l10n.t('$(edit) Edit your instructions') });
		}
	} catch (error) {
		log(`instruction card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/** The row a skill learned from the chat leaves once its question is answered (`learn-skill.ts`). */
function pushSkillCard(stream: vscode.ChatResponseStream, toolCallId: string, result: unknown, isError: boolean, log: (line: string) => void): void {
	try {
		const details = (result as { details?: SkillResultDetails } | undefined)?.details;
		// A draft that was sent back to be written again was never shown: it leaves no trace.
		if (details?.outcome === 'skipped' && !isError) {
			return;
		}
		const part = new vscode.ChatToolInvocationPart(SAVE_SKILL_TOOL, toolCallId);
		part.invocationMessage = vscode.l10n.t('Preparing the skill…');
		part.pastTenseMessage = details?.outcome === 'saved' ? vscode.l10n.t('Skill saved: {0}', details.name) : vscode.l10n.t('The skill was not saved');
		part.toolSpecificData = { input: '', output: details?.name ?? '' };
		part.enablePartialUpdate = true;
		part.isComplete = true;
		part.isError = isError;
		stream.push(part);
		if (details?.outcome === 'saved' && details.file !== undefined) {
			stream.button({ command: 'vscode.open', arguments: [vscode.Uri.file(details.file)], title: vscode.l10n.t('$(edit) Open the skill') });
		}
	} catch (error) {
		log(`skill card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/**
 * The row a permission request leaves once it is answered: what was asked and what the user said.
 * The question itself is the chat's own card, with Allow, Don't allow and room to write.
 */
function pushPermissionCard(stream: vscode.ChatResponseStream, toolCallId: string, result: unknown, isError: boolean, log: (line: string) => void): void {
	try {
		const details = (result as { details?: PermissionResultDetails } | undefined)?.details;
		const running = result === undefined;
		if (!running && (details === undefined || details.outcome === 'skipped') && !isError) {
			return;
		}
		const action = details?.action ?? '';
		const part = new vscode.ChatToolInvocationPart(ASK_PERMISSION_TOOL, toolCallId);
		part.invocationMessage = vscode.l10n.t('Asking for your permission…');
		part.pastTenseMessage = details?.outcome === 'allowed'
			? vscode.l10n.t('Allowed: {0}', action)
			: details?.outcome === 'answered'
				? vscode.l10n.t('You replied: {0}', details.answer ?? '')
				: vscode.l10n.t('Not allowed: {0}', action);
		part.toolSpecificData = { input: '', output: action };
		part.enablePartialUpdate = true;
		part.isComplete = !running;
		part.isError = !running && isError;
		stream.push(part);
	} catch (error) {
		log(`permission card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/** The row a private sign-in leaves: the website and whether the user finished. */
function pushSignInCard(stream: vscode.ChatResponseStream, toolCallId: string, result: unknown, isError: boolean, log: (line: string) => void): void {
	try {
		const details = (result as { details?: SignInResultDetails } | undefined)?.details;
		if (details?.website === undefined) {
			return;
		}
		const part = new vscode.ChatToolInvocationPart(SIGN_IN_TOOL, toolCallId);
		part.invocationMessage = vscode.l10n.t('Waiting for you to sign in…');
		part.pastTenseMessage = details.outcome === 'done'
			? vscode.l10n.t('You signed in to {0} privately', details.website)
			: vscode.l10n.t('Not signed in to {0}', details.website);
		part.enablePartialUpdate = true;
		part.isComplete = true;
		part.isError = isError;
		stream.push(part);
	} catch (error) {
		log(`sign-in card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/* ------------------------------------------------------------------ *
 * The turn's changed files, as the chat can see them
 * ------------------------------------------------------------------ */

/**
 * Reads a file as the ledger asks: text, or nothing when it is not there.
 *
 * The `catch` lives in the ledger's own reads; this one only normalizes encoding errors
 * into the same "no file" answer, because a file that cannot be decoded was never a
 * change the chat can show.
 */
async function readLedgerFile(absolutePath: string): Promise<string | undefined> {
	try {
		return await fs.promises.readFile(absolutePath, 'utf8');
	} catch {
		return undefined;
	}
}

/**
 * The workspace path pi reported, made absolute against the turn's working directory —
 * the same resolution pi's own tools apply (`resolveToCwd`), so the ledger's snapshot and
 * its re-read hit the same file, and the diff opens the file the tool actually wrote.
 *
 * The session's directory is the caller's knowledge (`registerPiAgent` builds the session
 * against it), so it travels here as a parameter rather than being read from shared state.
 */
function toLedgerPath(reported: string, sessionCwd: string): string {
	return path.isAbsolute(reported) ? reported : path.join(sessionCwd, reported);
}

/**
 * Snapshots the file a mutating tool is about to write. Called from `tool_execution_start`,
 * where the "before" still exists on disk — by the time the result arrives, it does not.
 */
function snapshotToolTarget(ledger: TurnEditLedger, toolName: string, args: unknown, sessionCwd: string): void {
	if (!isFileMutationTool(toolName)) {
		return;
	}
	const reported = mutatedPathOf(args);
	if (reported !== undefined) {
		ledger.snapshotBefore(toLedgerPath(reported, sessionCwd), readLedgerFile);
	}
}

/**
 * Records the file a mutating tool has written, when the tool succeeded — a failed tool
 * did not change the file, and the card never says it did.
 */
function recordToolResult(ledger: TurnEditLedger, toolName: string, args: unknown, isError: boolean | undefined, sessionCwd: string): void {
	if (!isFileMutationTool(toolName) || isError === true) {
		return;
	}
	const reported = mutatedPathOf(args);
	if (reported !== undefined) {
		ledger.recordAfter(toLedgerPath(reported, sessionCwd), readLedgerFile);
	}
}

/** The checklist under an answer: green only for what a command really showed. */
function checksMarkdown(checks: readonly JudgedCheck[]): string {
	const plain = (text: string) => text.replace(/[\\`*_{}[\]<>()#|~]/g, '\\$&');
	const proven = checks.filter(check => check.verdict === 'proven').length;
	const rows = checks.map(check => {
		const mark = check.verdict === 'proven' ? '✅' : check.verdict === 'failed' ? '❌' : '⚪';
		const how = check.verdict === 'failed' ? vscode.l10n.t('The check did not pass') : check.proof;
		return `- ${mark} **${plain(check.asked)}**${how.length > 0 ? ` — ${plain(how)}` : ''}`;
	});
	const note = proven === checks.length ? '' : `\n\n_${vscode.l10n.t('✅ means a command showed it. ⚪ means PiCode says so, without a command to prove it.')}_`;
	return `\n\n#### ${vscode.l10n.t('Checked: {0} of {1}', proven, checks.length)}\n\n${rows.join('\n')}${note}\n`;
}

/** A command can touch thousands of files; the card lists this many. All of them are undone. */
const MAX_CARD_COMMAND_FILES = 40;

function comparablePath(file: string): string {
	const normal = path.resolve(file);
	return process.platform === 'win32' ? normal.toLowerCase() : normal;
}

/** The title the multi-diff editor opens with; the card's own header is the renderer's. */
const TURN_EDITS_TITLE = vscode.l10n.t('Changed files');

/** Opens the model comparison from the palette. */
const COMPARE_MODELS_COMMAND_ID = 'picode.compareModels';

/** The button under the change card: puts the turn's files back as they were. */
export const UNDO_TURN_EDITS_COMMAND_ID = 'picode.undoTurnEdits';

/**
 * Asks, then runs the card's undo and tells the owner what happened, in the words they care about.
 *
 * Resolves to `true` only when the changes were put back: the chat greys the button out on that
 * answer, so a card that was undone cannot be clicked again.
 */
export async function undoTurnEditsCommand(key: unknown): Promise<boolean> {
	// A card of an answer the time machine saved: it covers commands too, and outlives a restart.
	const record = typeof key === 'string' && !wasUndone(key) ? await recordedTurn(key) : undefined;
	if (record !== undefined) {
		const done = await undoRecordedTurn(record);
		if (done) {
			forgetUndoableTurn(record.id);
		}
		return done;
	}
	if (typeof key === 'string' && wasUndone(key)) {
		void vscode.window.showInformationMessage(vscode.l10n.t('These changes were already undone.'));
		return true;
	}
	const edits = typeof key === 'string' ? undoableTurn(key) : undefined;
	if (edits === undefined) {
		void vscode.window.showInformationMessage(vscode.l10n.t('These changes can no longer be undone.'));
		return false;
	}
	const count = edits.length;
	const undo = vscode.l10n.t('Undo');
	const answer = await vscode.window.showWarningMessage(
		count === 1
			? vscode.l10n.t('Undo the changes in {0} file?', count)
			: vscode.l10n.t('Undo the changes in {0} files?', count),
		{ modal: true, detail: vscode.l10n.t('Files go back to how they were before this answer. Files you changed since are left as they are.') },
		undo
	);
	if (answer !== undo) {
		return false;
	}
	const results = await undoEdits(edits, {
		read: async absolutePath => fs.promises.readFile(absolutePath, 'utf8').catch(() => undefined),
		write: async (absolutePath, content) => fs.promises.writeFile(absolutePath, content, 'utf8'),
		remove: async absolutePath => fs.promises.rm(absolutePath, { force: true }),
	});
	forgetUndoableTurn(key as string);
	const undone = results.filter(r => r.outcome === 'restored' || r.outcome === 'removed').length;
	const skipped = results.length - undone;
	const files = (count: number) => count === 1 ? vscode.l10n.t('{0} file', count) : vscode.l10n.t('{0} files', count);
	void vscode.window.showInformationMessage(
		skipped === 0
			? vscode.l10n.t('Undid the changes in {0}.', files(undone))
			: vscode.l10n.t('Undid {0}. {1} changed since and were left as they are.', files(undone), files(skipped)),
	);
	return true;
}

/**
 * Pushes the turn's change card — "Changed N files", one row per file with its +N/−M, and
 * the button that opens every diff at once. One card per turn, at its very end: the row
 * counts need the file's re-read, and a card that appears before the turn ends would have
 * to be updated in place, which this part does not do.
 *
 * The renderer API is proposed-API surface (`chatParticipantAdditions`); if it ever moves,
 * the turn must not die with it — the card is a window onto the work, and losing the
 * window is reported, not fatal (the same posture as the other cards).
 */
async function pushTurnEditsCard(ledger: TurnEditLedger, stream: vscode.ChatResponseStream, log: (line: string) => void, snapshot: RunningSnapshot | undefined, answeredBy: unknown): Promise<void> {
	try {
		await ledger.whenSettled();
		const edits = ledger.edits();
		const record = await snapshot?.end(edits.map(edit => edit.path));
		if (record !== undefined) {
			const { provider, model } = (answeredBy ?? {}) as { provider?: unknown; model?: unknown };
			if (typeof model === 'string') {
				recordAnswer(`${String(provider ?? '')}/${model}`, record.id);
			}
			void copyToCloud(record, log);
			markUnread(record.changes.map(change => ({ file: path.join(record.root, change.path), before: change.before })), record.label);
		}
		if (typeof vscode.ChatResponseMultiDiffPart !== 'function') {
			return;
		}
		// What changed without an edit tool saying so (a command wrote or deleted it).
		const edited = new Set(edits.map(edit => comparablePath(edit.path)));
		const others = record === undefined ? [] : record.changes
			.map(change => ({ change, file: path.join(record.root, change.path) }))
			.filter(({ file }) => !edited.has(comparablePath(file)));
		if (edits.length === 0 && others.length === 0) {
			return;
		}
		const entries = edits.map((edit): vscode.ChatResponseDiffEntry => {
			const file = vscode.Uri.file(edit.path);
			return {
				// The original side is the snapshot this turn took, served by the content
				// provider on the before-scheme; a file the tool created has no before, and
				// its row shows the whole file as added.
				...(edit.isNew ? {} : { originalUri: vscode.Uri.from({ scheme: PICODE_BEFORE_SCHEME, path: beforeUriPathOf(edit.path) }) }),
				modifiedUri: file,
				goToFileUri: file,
				added: edit.added,
				removed: edit.removed,
			};
		});
		for (const { change, file } of others.slice(0, MAX_CARD_COMMAND_FILES)) {
			const [before, after] = await Promise.all([storedContent(change.before), storedContent(change.after)]);
			const [added, removed] = countLineChanges(before?.toString('utf8') ?? '', after?.toString('utf8') ?? '');
			const uri = vscode.Uri.file(file);
			entries.push({
				...(change.before === null ? {} : { originalUri: snapshotUri(record!.root, change) }),
				...(change.after === null ? {} : { modifiedUri: uri, goToFileUri: uri }),
				added,
				removed,
			});
		}
		stream.push(new vscode.ChatResponseMultiDiffPart(entries, TURN_EDITS_TITLE));
		stream.button({ command: UNDO_TURN_EDITS_COMMAND_ID, title: vscode.l10n.t('$(discard) Undo these changes'), arguments: [record?.id ?? rememberTurnForUndo(edits)] });
	} catch (error) {
		log(`turn edits card failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/* ------------------------------------------------------------------ *
 * The turn, as the editor's chat wants it
 * ------------------------------------------------------------------ */

/**
 * Answers one request by running one pi turn.
 *
 * `agent_settled` is what ends the turn — not `agent_end`, which also fires when pi is about to
 * retry, and not `prompt()` resolving, which only means the order was accepted.
 */
/** A generated image's card in the chat, the same in a live answer and in a reopened one. */
export function generatedImageMarkdown(path: string): string {
	const uri = vscode.Uri.file(path).toString();
	const label = vscode.l10n.t('Generated image');
	return `\n\n[![${label}](<${uri}>)](<${uri}>)\n\n`;
}

/** How long a slash command that began no agent run is given before its turn is ended, in milliseconds. */
const COMMAND_GRACE_MS = 1_500;

export async function runTurn(session: PiSession, prompt: string, stream: vscode.ChatResponseStream, token: vscode.CancellationToken, showReasoning: boolean, log: (line: string) => void, sessionCwd: string, images: readonly PiImage[] = [], turn: TurnHolder = turnContext, onAssistantResponse?: (message: unknown, cancelled: boolean) => Promise<void>, asked: string = prompt, sessionResource?: string): Promise<string> {
	// One ledger per turn: the card says what THIS answer changed, even while another chat's turn
	// is changing other files at the same time.
	const ledger = new TurnEditLedger();
	const turnStartedAt = Date.now();
	// What the answer ran, to hold its checklist against, and the checklist itself.
	const proof = new CommandProof();
	let checks: readonly CheckItem[] = [];
	const imagePreviews: ReturnType<typeof generatedImagesOf>[] = [];
	// The answer's own text, as it streamed.
	let answer = '';
	let lastAssistantMessage: unknown;
	// The error of the last answer, shown when the turn ends on it: pi repeats a failed request, and
	// a backup model or the connection coming back may still finish it (`chat-recovery.ts`).
	let failure: string | undefined;
	const showFailure = (): void => {
		if (failure === undefined) {
			return;
		}
		// What happened first, then pi's own sentence — except for the one failure whose advice only works
		// in a terminal, which is answered with the settings where a provider is added.
		stream.markdown(needsProvider(failure)
			? `\n\n${vscode.l10n.t('> PiCode: this model has no provider connected. [Open the provider settings](command:workbench.action.openSettings?%5B%22picode.providers%22%5D) to add one.')}\n`
			: `\n\n${vscode.l10n.t('> PiCode: the answer could not be finished — {0}', failure)}\n`);
		failure = undefined;
	};
	// Whether this answer already drew its agents card: every agent the turn launches lands on that one.
	let agentsCardShown = false;
	// Whether the next text is a new piece of the answer (a new message or text block).
	let newPiece = false;
	sessionsInChatTurn.add(session);
	// How the project looks before this answer touches anything. A slash command is not a request.
	// The first copy of a big project takes a few seconds, so it says what it is doing.
	const saying = setTimeout(() => stream.progress(vscode.l10n.t('Saving a restore point…')), 800);
	const snapshot = isSlashCommand(prompt) ? undefined : await beginSnapshot(sessionCwd, asked).finally(() => clearTimeout(saying));
	await new Promise<void>((resolve, reject) => {
		let settled = false;
		// Whether pi began an agent run for this prompt. A slash command that an extension runs by
		// itself (`/gentle:status`) never does, and so never settles: see the end of this function.
		let agentRunBegan = false;
		const subscription = session.subscribe(event => {
			if (event.type === 'agent_start') {
				agentRunBegan = true;
				noteCommandShown(turn);
			}
			if (event.type === 'message_start') {
				newPiece = true;
			}
			if (event.type === 'message_update') {
				const delta = event.assistantMessageEvent;
				if (delta?.type === 'text_start') {
					newPiece = true;
					return;
				}
				if (delta?.type === 'text_delta' && typeof delta.delta === 'string') {
					// A piece written after a tool call starts its own paragraph instead of gluing on.
					const text = newPiece ? pieceSeparator(answer) + delta.delta : delta.delta;
					newPiece = false;
					answer += text;
					stream.markdown(text);
					return;
				}
				if (delta?.type === 'thinking_delta' && typeof delta.delta === 'string' && showReasoning) {
					// Real thinking parts, not a quoted wall of text: the editor builds its own
					// collapsible card from them — the accordion, the chevron, the auto-collapse
					// — and the chat model merges consecutive parts into that one card.
					stream.push(new vscode.ChatResponseThinkingProgressPart(delta.delta));
					return;
				}
				return;
			}
			if (event.type === 'tool_execution_start' && typeof event.toolName === 'string') {
				// pi's end event carries the answer but not the call's arguments, so the call is kept
				// until it ends: without it the finished card would lose the command it ran.
				if (typeof event.toolCallId === 'string') {
					toolCallArgs.set(event.toolCallId, event.args);
				}
				// Agents get one card for the whole answer, drawn with the first call: the card lists them
				// and says how each is doing, so their calls draw no rows of their own.
				if (isSubagentTool(event.toolName) && !agentsCardShown && turn.chatKey !== undefined) {
					agentsCardShown = true;
					const since = Date.now();
					agentCards.open(turn.chatKey, since);
					stream.markdown(agentsBlock({ chat: turn.chatKey, since }));
				}
				// What it is working on, not just which tool: "read src/app.ts" is worth a line,
				// "read" is not.
				stream.progress(isSubagentTool(event.toolName) ? toolActivity(event.toolName) : toolProgress(event.toolName, event.args));
				// The same line is the pill's "now": what the agent is doing this instant, above
				// the input where it stays visible while the transcript scrolls on.
				agentActivity = toolProgress(event.toolName, event.args);
				turn.activity = agentActivity;
				notifyAgentStatus();
				// Work the agent left running: in a chat, the live job card starts once the result names
				// the job (just after the call). Without a chat there is nowhere to read it from, so the
				// collapsed tool row is kept as the fallback.
				if (isBackgroundTool(event.toolName) && typeof event.toolCallId === 'string' && turn.chatKey === undefined) {
					pushBackgroundCard(stream, event.toolCallId, backgroundCallOf(event.args), undefined, log);
				}
				if (event.toolName === PRESENT_PLAN_TOOL && typeof event.toolCallId === 'string') {
					pushPlanCard(stream, event.toolCallId, undefined, false, log);
				}
				// Memory being kept says what is being kept, from the moment the store is written.
				// The same card ends the sentence when the engine answers.
				if (typeof event.toolCallId === 'string') {
					const memory = memoryToolCard(event.toolName, event.args);
					if (memory !== undefined) {
						pushMemoryCard(stream, event.toolCallId, memory, 'running', event.args, undefined, log);
					}
				}
				if (typeof event.toolCallId === 'string' && COMPUTER_TOOLS.includes(event.toolName)) {
					pushComputerCard(stream, event.toolCallId, event.toolName, event.args, undefined, false, false, log);
				}
				// A file this tool is about to write is snapshotted now — this is where the "before"
				// still exists on disk; by the tool's end it does not.
				snapshotToolTarget(ledger, event.toolName, event.args, sessionCwd);
				// A shell command's live output goes to the "PiCode Commands" output channel, headed by
				// the command it runs, and to a live card of its own in the chat while it runs.
				const streaming = isStreamedCommand(event.toolName);
				if (streaming) {
					const command = extractCommandText(event.args);
					commandStarted(command !== undefined ? `▶ ${command}` : `▶ ${event.toolName}`);
					if (typeof event.toolCallId === 'string') {
						if (turn.chatKey !== undefined) {
							const startedAt = Date.now();
							commandRuns.start(event.toolCallId, command, startedAt, turn.chatKey);
							stream.markdown(commandCardBlock({ chat: turn.chatKey, id: event.toolCallId, ...(command === undefined ? {} : { command }), startedAt }));
						} else {
							pushToolCard(stream, event.toolName, event.toolCallId, event.args, undefined, false, log);
						}
					}
				}
				// Any other tool keeps a row of its own in the transcript: the pill's line is
				// gone the moment it ends, and the answer should still say what was run.
				if (!streaming && !hasOwnToolCard(event.toolName) && typeof event.toolCallId === 'string') {
					pushToolCard(stream, event.toolName, event.toolCallId, event.args, undefined, false, log);
				}
				return;
			}
			if (event.type === 'tool_execution_update' && typeof event.toolName === 'string' && typeof event.toolCallId === 'string') {
				if (isStreamedCommand(event.toolName)) {
					const text = extractStreamText(event.partialResult);
					appendDelta(event.toolCallId, text);
					if (turn.chatKey !== undefined) {
						commandRuns.update(event.toolCallId, text, turn.chatKey);
					}
				}
				return;
			}
			if (event.type === 'tool_execution_end' && typeof event.toolName === 'string' && typeof event.toolCallId === 'string') {
				const endArgs = event.args ?? toolCallArgs.get(event.toolCallId);
				toolCallArgs.delete(event.toolCallId);
				if (isStreamedCommand(event.toolName)) {
					commandEnded(event.isError === true ? '✖ failed' : '✔ finished');
					forgetCommand(event.toolCallId);
					if (turn.chatKey !== undefined) {
						const finalText = extractStreamText(event.result);
						const closed = commandRuns.end(event.toolCallId, event.isError === true ? 'failed' : 'finished', finalText.length === 0 ? undefined : finalText, Date.now(), turn.chatKey);
						if (closed !== undefined) {
							commandCards.keep(turn.chatKey, event.toolCallId, commandCardRowOf(closed));
						}
					}
				}
				// A file this tool has written lands in the ledger — when the tool succeeded;
				// a failed tool did not change the file, and the card never says it did.
				recordToolResult(ledger, event.toolName, endArgs, event.isError, sessionCwd);
				if (event.toolName === 'bash') {
					proof.ran((endArgs as { command?: unknown } | undefined)?.command, event.isError !== true);
				} else if (isFileMutationTool(event.toolName) && event.isError !== true) {
					proof.fileChanged();
				}
				// Any tool that made an image gets the generated-image card, whatever it is called:
				// `generatedImagesOf` decides from the tool and what it answered.
				if (event.isError !== true) {
					imagePreviews.push(generatedImagesOf(event.toolName, event.result));
				}
				// The call's own row, now with what the tool answered.
				const memory = memoryToolCard(event.toolName, endArgs, event.result);
				if (memory !== undefined) {
					pushMemoryCard(stream, event.toolCallId, memory, event.isError === true ? 'failed' : 'done', endArgs, event.result, log);
				} else if (COMPUTER_TOOLS.includes(event.toolName)) {
					pushComputerCard(stream, event.toolCallId, event.toolName, endArgs, event.result, event.isError === true, true, log);
				} else if (event.toolName === PRESENT_PLAN_TOOL) {
					pushPlanCard(stream, event.toolCallId, event.result, event.isError === true, log);
				} else if (event.toolName === PROPOSE_NEW_SESSION_TOOL) {
					pushNewSessionCard(stream, event.toolCallId, event.result, event.isError === true, log);
				} else if (event.toolName === ASK_PERMISSION_TOOL) {
					pushPermissionCard(stream, event.toolCallId, event.result, event.isError === true, log);
				} else if (event.toolName === SIGN_IN_TOOL) {
					pushSignInCard(stream, event.toolCallId, event.result, event.isError === true, log);
				} else if (event.toolName === PROPOSE_INSTRUCTION_TOOL) {
					pushInstructionCard(stream, event.toolCallId, event.result, event.isError === true, log);
				} else if (event.toolName === SAVE_SKILL_TOOL) {
					pushSkillCard(stream, event.toolCallId, event.result, event.isError === true, log);
				} else if (event.toolName === REPORT_CHECKS_TOOL) {
					checks = (event.result as { details?: { items?: CheckItem[] } } | undefined)?.details?.items ?? checks;
				} else if (isStreamedCommand(event.toolName)) {
					if (turn.chatKey === undefined) {
						pushToolCard(stream, event.toolName, event.toolCallId, endArgs, event.result, event.isError === true, log);
					}
				} else if (!hasOwnToolCard(event.toolName)) {
					pushToolCard(stream, event.toolName, event.toolCallId, endArgs, event.result, event.isError === true, log);
				}
				// A background job's call ends at once, when the job **starts**: its result names the job,
				// so the chat can draw a live card for it from here until it ends (`picode.jobs.card`).
				if (isBackgroundTool(event.toolName)) {
					const ref = event.toolCallId === undefined || turn.chatKey === undefined
						? undefined
						: jobCardRefOf(turn.chatKey, event.toolName, endArgs, event.result, Date.now());
					if (ref !== undefined) {
						stream.markdown(jobCardBlock(ref));
					} else {
						// The result is what the fallback card can always count on: it names the job, and it
						// repeats the label the call carried.
						const start = backgroundStartFrom(event.result);
						const call = backgroundCallOf(endArgs);
						pushBackgroundCard(stream, event.toolCallId, {
							...call,
							...(call.label === undefined && start.label !== undefined ? { label: start.label } : {}),
						}, start.jobNumber, log, event.isError === true);
					}
				}
				return;
			}
			if (event.type === 'message_end') {
				const message = event.message;
				if (message?.role === 'assistant') { lastAssistantMessage = message; }
				// A job that has ended arrives as its own message into the conversation. Its live card
				// already says it is done (the registry closes it in `watchAgentWork`); only a message that
				// is not a job's ending is shown as ordinary custom text.
				const completion = backgroundCompletionOf(message);
				if (completion === undefined) {
					// What an extension posts for the person to read (`pi.sendMessage` with `display`): the
					// terminal shows it, so the chat does too.
					const shown = displayedCustomText(message);
					if (shown !== undefined) {
						stream.markdown(`\n\n${shown}\n`);
						noteCommandShown(turn);
					}
				}
				if (message?.role === 'assistant') {
					// Stopped on purpose (by the person, or a goal pausing at its step): nothing went wrong.
					failure = (message as { stopReason?: unknown }).stopReason !== 'aborted' && typeof message.errorMessage === 'string' && message.errorMessage.length > 0 ? message.errorMessage : undefined;
				}
				return;
			}
			if (event.type === 'agent_settled' && !settled) {
				settled = true;
				showFailure();
				if (runningTurns <= 1) {
					agentActivity = undefined;
				}
				notifyAgentStatus();
				// What `subscribe` returns is the unsubscribe function itself, not a disposable.
				subscription();
				// The change card comes last, once the ledger's reads have settled: the turn ends
				// with it, so "what changed" is the last thing the transcript says — never a card
				// missing the file whose read was still in flight.
				void Promise.all(imagePreviews).then(previews => {
					for (const { path } of previews.flat()) {
						if (token.isCancellationRequested) {
							break;
						}
						stream.markdown(generatedImageMarkdown(path));
					}
				}).finally(() => {
					// What it made, ready to open: a document or a page is not something to look for in a list of changes.
					try {
						const made = session.sessionManager === undefined ? [] : filesMadeSince((session.sessionManager.getBranch ?? session.sessionManager.getEntries).call(session.sessionManager), sessionCwd, turnStartedAt);
						if (made.length > 0) {
							stream.markdown(filesBlock(made));
						}
					} catch (error) {
						log(`file cards failed: ${error instanceof Error ? error.message : String(error)}`);
					}
					if (checks.length > 0) {
						stream.markdown(checksMarkdown(proof.judge(checks)));
					}
					return pushTurnEditsCard(ledger, stream, log, snapshot, lastAssistantMessage);
				}).then(resolve, () => resolve());
			}
		});

		const cancellation = token.onCancellationRequested(() => {
			// A cancellation is a Stop only while this request's session is still the one in
			// front. When the user merely switched conversations, pi keeps working in the
			// background — the model stays alive while its request runs — instead of being cut
			// off mid-work.
			const resource = sessionResource ?? turn.chatKey;
			const active = vscode.window.activeChatPanelSessionResource?.toString();
			if (active !== undefined && resource !== undefined && active === resource) {
				if (resource !== undefined) {
					goals.pause(resource);
				}
				void session.abort().catch(() => undefined);
				// After `abort`, which marks the turn as stopped: the wait must not end in another try.
				turn.recovery?.stop();
			}
		});

		// pi refuses a prompt while it is streaming unless it is told how to queue it: «Agent is already
		// processing. Specify streamingBehavior ('steer' or 'followUp') to queue the message» — which is
		// the error the owner hit by asking how it was going while a background job's result was being
		// processed. Our own queue (`turnChain`) orders **our** requests, and that is all it can do: it
		// cannot see what pi is doing for itself, and a background job delivers its result into the
		// session as a steer, so pi can be busy when our next prompt arrives.
		//
		// `followUp` is the honest answer — it waits for the run in flight and then runs — and it is
		// pi's own machinery rather than a second guess at it. The turn's ending stays paired: pi settles
		// once, after everything queued has run (`_runAgentPrompt` loops on `hasQueuedMessages` and calls
		// `_emitAgentSettled` in its `finally`), so the single `agent_settled` this awaits is the end of
		// the work that includes this prompt.
		const promptOptions = session.isStreaming || images.length > 0
			? { ...(session.isStreaming ? { streamingBehavior: 'followUp' as const } : {}), ...(images.length > 0 ? { images } : {}) }
			: undefined;
		// A goal already carries on by itself, so it needs no second look at the task list.
		const secondLook = vscode.workspace.getConfiguration().get<boolean>(UNFINISHED_WORK_SETTING, true) && !(turn.chatKey !== undefined && goals.isRunning(turn.chatKey));
		const send = async () => {
			await setUnfinishedWorkCheck(session as unknown as MomentumSession, secondLook).catch(error => log(`unfinished tasks: ${String(error)}`));
			return session.prompt(prompt, promptOptions);
		};
		chatConfirm.run((message, choices, app) => askAppInChat(turn, message, choices, app, log), send).then(() => {
			// A command an extension answers itself ends when its handler does: no agent run begins, so
			// pi never says `agent_settled` and the turn would stay "working" for ever. A moment is
			// allowed for a command that hands its text on to the agent (a skill) to start its run.
			if (!isSlashCommand(prompt)) {
				return;
			}
			setTimeout(() => {
				if (settled || agentRunBegan) {
					return;
				}
				settled = true;
				if (runningTurns <= 1) {
					agentActivity = undefined;
				}
				notifyAgentStatus();
				subscription();
				resolve();
			}, COMMAND_GRACE_MS);
		}, reject);
		void cancellation;
	}).finally(() => {
		sessionsInChatTurn.delete(session);
		// A turn that failed may never hear how its command ended: its card must not spin for ever.
		if (turn.chatKey !== undefined) {
			for (const left of commandRuns.endAll(turn.chatKey, Date.now())) {
				commandCards.keep(turn.chatKey, left.id, commandCardRowOf(left));
			}
		}
		// Agents launched after this answer closed belong to a later card, not to this one.
		if (agentsCardShown && turn.chatKey !== undefined) {
			agentCards.close(turn.chatKey, Date.now());
		}
		// The session row shows the branch this conversation worked on (`session-git.ts`).
		noteTurnBranch(session.sessionId, sessionCwd, turn.project);
	});
	if (onAssistantResponse !== undefined && lastAssistantMessage !== undefined) { await onAssistantResponse(lastAssistantMessage, token.isCancellationRequested); }
	return answer;
}

/* ------------------------------------------------------------------ *
 * The permission gate, as the chat's "Default permissions" wants it
 * ------------------------------------------------------------------ */

/**
 * One chat request while its pi turn runs.
 *
 * The question carousel can only be shown on the request's own stream, and the level only
 * changes per request — so this is filled when the turn starts and emptied when it settles,
 * and the `tool_call` handler reads it at call time, exactly like `toolToken`.
 */
interface TurnContext {
	stream: vscode.ChatResponseStream;
	level: ReturnType<typeof permissionLevelOf>;
	/** While an extension command runs: what it said and whether anything reached the person (`learned-commands.ts`). */
	command?: { notices: string[]; shown: boolean };
	/** Whether a message the person just sent waits for this turn to make room. */
	yields?: () => boolean;
}

/** Something an extension command did reached the person. */
function noteCommandShown(turn: TurnHolder): void {
	if (turn.current?.command !== undefined) {
		turn.current.command.shown = true;
	}
}

/** How long a bare command that has shown nothing yet is given before its silence counts. */
const SILENCE_WAIT_MS = 8_000;

/** The terminal-only commands the chat learned by itself; set when the participant registers. */
let learnedCommands: LearnedCommands | undefined;

/** A command's file as it is now: a package update changes it, and the learned verdict lapses. */
function commandFingerprint(source: string | undefined): string {
	if (source === undefined) {
		return 'unknown';
	}
	try {
		return `${source}@${fs.statSync(source).mtimeMs}`;
	} catch {
		return source;
	}
}

/** Whether the chat learned this command only works in pi's terminal (the slash list leaves it out). */
export function isLearnedTerminalOnly(command: PiCommand): boolean {
	return learnedCommands?.has(command.name, command.source) === true;
}

/** Where a pi session finds the request in flight: each chat has its own, so two chats' turns never answer into each other. */
export interface TurnHolder {
	current?: TurnContext;
	/** Notices of a session prepared before any message, kept for its first answer. */
	early?: { readonly message: string; readonly type?: 'info' | 'warning' | 'error' }[];
	/** The chat this holder belongs to: its agents card names it. */
	chatKey?: string;
	/** The open project the chat belongs to, also when it works in a copy of it. */
	project?: string;
	/** What this chat's turn is doing this instant, as its tool's progress line says it. */
	activity?: string;
	/** The backup standing in for this chat's model, and its wait for the connection. */
	recovery?: ChatRecovery;
	/** The last question of an extension answered with a yes, so a goal does not ask the same again. */
	allowed?: string;
}

/** The chats answering now, by their turn: the Tasks block lists them when several answer at once. */
const answeringChats = new Map<TurnHolder, { readonly name: string; readonly startedAt: number; readonly branch?: string }>();

/** The chats answering now, oldest first. */
export function answeringChatRows(): Array<{ readonly name: string; readonly startedAt: number; readonly activity?: string; readonly branch?: string }> {
	return [...answeringChats].map(([turn, chat]) => ({ ...chat, ...(turn.activity === undefined ? {} : { activity: turn.activity }) }));
}

/** How long a goal that let a message in waits for it to arrive. */
const GOAL_HANDOVER_MS = 5_000;

/** The default holder: nothing sets it, so a prompt from a session bound to it (slash-command discovery) has no chat turn to land in. */
const turnContext: TurnHolder = {};

/** The longest stretch of a command or path shown in the permission question. */
const PERMISSION_DETAIL_LIMIT = 160;

/**
 * The two answers the extension bridge hands back. They are read as the option's own value, so the
 * label the question shows and the word compared afterwards have to be the same string.
 */
const ALLOW_ANSWER = vscode.l10n.t('Allow');
const DENY_ANSWER = vscode.l10n.t('Deny');

/** One line saying what the tool is about to do, for the question's message. */
function describeToolCall(toolName: string, input: unknown): string {
	const record = recordOf(input);
	if (toolName === 'bash' || toolName === 'powershell') {
		const command = typeof record?.['command'] === 'string' ? record['command'] : '';
		const shown = command.length > PERMISSION_DETAIL_LIMIT ? `${command.slice(0, PERMISSION_DETAIL_LIMIT)}…` : command;
		return command.length === 0 ? vscode.l10n.t('It runs a {0} command.', toolName) : vscode.l10n.t('It runs:{0}', `\n${shown}`);
	}
	const target = typeof record?.['path'] === 'string' ? record['path'] : '';
	return target.length === 0 ? vscode.l10n.t('It changes a file with {0}.', toolName) : vscode.l10n.t('It wants to {0} {1}.', toolName, target);
}

/** The Allow / Deny question, in the two positions the chat's picker model speaks. */
function permissionQuestion(toolName: string, input: unknown): vscode.ChatQuestion {
	return new vscode.ChatQuestion(
		PERMISSION_QUESTION_ID,
		vscode.ChatQuestionType.SingleSelect,
		vscode.l10n.t('PiCode wants to run {0}', toolName),
		{
			message: describeToolCall(toolName, input),
			options: [
				{ id: 'allow', label: ALLOW_ANSWER, value: PERMISSION_ALLOW },
				{ id: 'deny', label: DENY_ANSWER, value: 'deny' },
			],
		},
	);
}

/**
 * The inline extension that gates pi's mutating tools behind the chat's permission level.
 *
 * It is registered once per session rebuild and reads the turn holder at call time, so a
 * session built under one level answers correctly after the picker moved. When it must not
 * ask (approving level, read-only tool) it returns `undefined` — pi's contract for "carry
 * on". The failure posture is fail-OPEN on the bridge's own breakage (no stream, a carousel
 * that throws): a permission layer that wedges every command over its own bugs would be a
 * worse defect than one that misses some gates. What the owner does explicitly — Escape,
 * a skip, a Deny — is honored and blocks, never opened.
 */
function permissionExtension(log: (line: string) => void, turn: TurnHolder): PiInlineExtension {
	return {
		name: 'picode-permissions',
		hidden: true,
		factory: pi => {
			void pi.on('tool_call', async event => {
				const confirmMemory = vscode.workspace.getConfiguration('picode.memory').get<boolean>('confirmSave', false) && isMemoryWriteCall(event.toolName, event.input);
				if (!confirmMemory && (!shouldAsk(turn.current?.level, event.toolName) || isReadOnlyShellCommand(event.toolName, event.input))) {
					return undefined;
				}
				const stream = turn.current?.stream;
				if (stream === undefined || typeof stream.questionCarousel !== 'function') {
					return confirmMemory ? { block: true, reason: 'Memory approval is unavailable' } : undefined;
				}
				try {
					const question = confirmMemory ? new vscode.ChatQuestion(PERMISSION_QUESTION_ID, vscode.ChatQuestionType.SingleSelect, vscode.l10n.t('Save this memory?'), { message: memoryCard(event.toolName, event.input)?.running, options: [
						{ id: 'allow', label: ALLOW_ANSWER, value: PERMISSION_ALLOW },
						{ id: 'deny', label: DENY_ANSWER, value: 'deny' },
					] }) : permissionQuestion(event.toolName, event.input);
					const answer = await stream.questionCarousel([question]);
					return decisionFromAnswer(answer, event.toolName);
				} catch (error) {
					log(`permission question failed: ${error instanceof Error ? error.message : String(error)}`);
					return confirmMemory ? { block: true, reason: 'Memory approval failed' } : undefined;
				}
			});
		},
	};
}

/**
 * Hands every provider response's headers to the Usage limits card (`subscription-usage.ts`):
 * ChatGPT and Claude report their rate-limit windows there, and pi's own request is the only
 * place they arrive. Only the windows are kept; every other header is dropped on the spot.
 */
export function usageHeadersExtension(): PiInlineExtension {
	return {
		name: 'picode-usage-headers',
		hidden: true,
		factory: pi => {
			void pi.on('after_provider_response', event => {
				recordUsageHeaders(event.headers);
			});
		},
	};
}

/**
 * Publishes the model the chat is answering with in `PICODE_CHAT_MODEL`, which the subagents
 * gentle-pi starts inherit: a subagent whose own model is refused switches to it
 * (`subagent-model-fallback.ts`). Set when a run starts and when the model changes, so it names
 * the model of the chat that launched the task.
 */
export function chatModelExtension(): PiInlineExtension {
	const publish = (model: PiModelRef | undefined): void => {
		if (model !== undefined && model.provider.length > 0 && model.id.length > 0) {
			process.env[CHAT_MODEL_ENV] = `${model.provider}/${model.id}`;
		}
	};
	return {
		name: 'picode-chat-model',
		hidden: true,
		factory: pi => {
			void pi.on('before_agent_start', (_event, ctx) => { publish(ctx.model); });
			void pi.on('model_select', event => { publish(event.model); });
		},
	};
}

/** Says in the chat what `chat-recovery.ts` did to keep the answer going. */
function showRecovery(stream: vscode.ChatResponseStream | undefined, notice: RecoveryNotice): void {
	if (notice.kind === 'waiting') {
		stream?.markdown(`\n\n${vscode.l10n.t('> No connection. PiCode will carry on by itself when it comes back.')}\n\n`);
		return;
	}
	if (notice.kind === 'back') {
		stream?.markdown(`\n\n${vscode.l10n.t('> The connection is back. PiCode is carrying on.')}\n\n`);
		return;
	}
	const said = notice.unreachable
		? vscode.l10n.t('> {0} can’t be reached right now, so {1} is carrying on.', notice.from, notice.to)
		: vscode.l10n.t('> {0} couldn’t answer, so {1} is carrying on. {2}.', notice.from, notice.to, describeFailure(notice));
	stream?.markdown(`\n\n${said}${notice.pricier ? ` ${vscode.l10n.t('Its messages cost more.')}` : ''}\n\n`);
}

/** Goal mode (`goal-mode.ts`), for one chat. */
/** Asks in the chat about an action that publishes or deletes, once for each. */
function riskAsker(turn: TurnHolder, log: (line: string) => void) {
	return {
		ask: async (risk: Risk) => {
			if (typeof turn.current?.stream.questionCarousel !== 'function') {
				return undefined;
			}
			const { title, allow, deny } = riskQuestion(risk);
			const answer = selectAnswerText(await askExtensionInChat(turn, 'select', title, undefined, [allow, deny], log))?.trim();
			return answer === allow ? { allowed: true } : { allowed: false, ...(answer === undefined || answer.length === 0 || answer === deny ? {} : { said: answer }) };
		},
		alreadyAllowed: (risk: Risk) => {
			const question = turn.allowed;
			turn.allowed = undefined;
			return question !== undefined && previewShows(question, risk);
		},
	};
}

/** Writes the cost of a helper's answer into the chat's spend, without ever failing the answer. */
function helperUsage(chat: ChatPi | undefined, kind: string, label: string, log: (line: string) => void) {
	return (answer: { readonly provider: string; readonly model: string; readonly usage: unknown }) => {
		try {
			chat?.sessionManager?.appendUsage?.(kind, answer.provider, answer.model, answer.usage as never, label);
		} catch (error) {
			log(`${kind}: could not record usage: ${error instanceof Error ? error.message : String(error)}`);
		}
	};
}

/** The model picked for permissions looks at what publishes or deletes; a goal always asks by itself. */
function chatRiskExtension(chat: ChatPi, log: (line: string) => void): PiInlineExtension {
	return riskCheckExtension<Risk>({
		enabled: () => chosenHelper('approval') !== undefined && !['running', 'pausing'].includes(goals.get(chat.key)?.state ?? ''),
		risk: riskOf,
		...riskAsker(chat.turn, log),
		isSafe: async (toolName, input) => {
			const model = helperModel('approval', chat.services, chat.session?.model);
			return model !== undefined && isSafeVerdict(await askModel(chat.services!, model, { system: APPROVAL_PROMPT, text: approvalRequest(toolName, input), timeoutMs: 20_000, record: helperUsage(chat, 'approval', 'Permission check', log) }), input);
		},
	}) as unknown as PiInlineExtension;
}

function chatGoalExtension(chatKey: string, turn: TurnHolder, log: (line: string) => void): PiInlineExtension {
	return goalExtension(chatKey, {
		goals,
		...riskAsker(turn, log),
		yields: () => turn.current?.yields?.() === true,
		busy: () => ({
			agents: gentleAgents.current(chatKey).some(row => isActiveStatus(row.status)),
			jobs: backgroundJobs.list(chatKey).length > 0,
		}),
	}) as unknown as PiInlineExtension;
}

/** The backup models and the wait for the connection, for one chat. */
export function recoveryExtension(turn: TurnHolder, log: (line: string) => void): PiInlineExtension {
	turn.recovery ??= new ChatRecovery();
	return chatRecoveryExtension(turn.recovery, {
		backups: () => backupModelRefs(vscode.workspace.getConfiguration().get(BACKUP_MODELS_SETTING)),
		notify: notice => {
			log(`chat recovery: ${notice.kind === 'switched' ? `${notice.provider}/${notice.model} -> ${notice.to}` : notice.kind}`);
			showRecovery(turn.current?.stream, notice);
		},
	}) as unknown as PiInlineExtension;
}

/** The model the owner picked for summaries, read on every use; `undefined` leaves them to the chat's. */
const chosenSummaryModel = () => {
	const choice = chosenHelper('summary');
	return choice === 'chat' || choice === 'off' ? undefined : choice;
};

/** How long a chat waits for its title before it keeps its first message as the name. */
const TITLE_TIMEOUT_MS = 60_000;

/**
 * Gives a new chat a title written by the light model. The chat is already called by its first
 * message, and a name the owner gives in the meantime wins.
 */
async function titleWithLightModel(chat: ChatPi, message: string, firstName: string, log: (line: string) => void): Promise<void> {
	const manager = chat.sessionManager;
	const model = helperModel('title', chat.services, chat.session?.model);
	if (model === undefined || manager === undefined || !vscode.workspace.getConfiguration('picode.sessions').get<boolean>('autoName', true)) {
		return;
	}
	try {
		const title = cleanTitle(await askModel(chat.services!, model, { system: TITLE_PROMPT, text: titleRequest(message), timeoutMs: TITLE_TIMEOUT_MS, record: helperUsage(chat, 'title', 'Title', log) }));
		const id = manager.getSessionId();
		if (title === undefined || manager.getSessionName() !== firstName || titleOfSession(id) !== undefined) {
			return;
		}
		if (chat.sessionManager === manager) {
			chat.session?.setSessionName?.(title);
		}
		await updateSessionGitStore(store => store[id]?.title === undefined ? withTitle(store, id, title) : store);
		await vscode.commands.executeCommand('picode.chat.setTitle', chat.key, title);
		sessionChangedEmitter.fire();
	} catch (error) {
		log(`chat title: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/* ------------------------------------------------------------------ *
 * pi's interactive UI, as the chat can host it
 * ------------------------------------------------------------------ */

/**
 * The answer key of the bridge's questions. One live question per kind at a time, so one id is
 * enough; the carousel answer record is keyed by it.
 */
const EXTENSION_UI_QUESTION_ID = 'picode-extension-ui';

/** The longest extension-supplied text shown in a question; the rest is trimmed with an ellipsis. */
const EXTENSION_UI_TEXT_LIMIT = 600;

function trimExtensionText(text: string): string {
	return text.length <= EXTENSION_UI_TEXT_LIMIT ? text : `${text.slice(0, EXTENSION_UI_TEXT_LIMIT)}…`;
}

/** `SIGN_IN_MCP_SERVER_COMMAND` in `extension.ts`, which this module cannot import without a cycle. */
const SIGN_IN_MCP_SERVER_COMMAND_ID = 'picode.mcp.signInServer';
/** Connectors, where the person's own servers are managed (`servers` scrolls to them). */
const OPEN_MCP_SERVERS_COMMAND_ID = 'picode.connectors.show';

/**
 * One question an extension asked through `ctx.ui`, shown on the current turn's carousel.
 *
 * `undefined` when there is no turn to ask on — an extension that asks outside a turn (a
 * `session_start` handler, say) gets no answer rather than an invented one, and every caller of
 * this bridge reads that as "not approved"/"cancelled", which is the safe direction.
 */
/**
 * The text of a single-select answer: the chat hands back the picked option's value, or what the
 * user wrote instead of picking one (`{ selectedValue, freeformValue }`), or a bare string.
 */
export function selectAnswerText(answer: unknown): string | undefined {
	if (typeof answer === 'string') {
		return answer;
	}
	const { selectedValue, freeformValue } = (answer ?? {}) as { selectedValue?: unknown; freeformValue?: unknown };
	if (typeof freeformValue === 'string' && freeformValue.trim().length > 0) {
		return freeformValue;
	}
	return typeof selectedValue === 'string' ? selectedValue : undefined;
}

async function askExtensionInChat(
	turn: TurnHolder,
	kind: 'text' | 'select',
	title: string,
	message: string | undefined,
	options: readonly string[] | undefined,
	log: (line: string) => void,
): Promise<unknown> {
	const stream = turn.current?.stream;
	if (stream === undefined || typeof stream.questionCarousel !== 'function') {
		log(`extension asked a ${kind} question outside a chat turn: ${title}`);
		return undefined;
	}
	noteCommandShown(turn);
	const question = new vscode.ChatQuestion(
		EXTENSION_UI_QUESTION_ID,
		kind === 'text' ? vscode.ChatQuestionType.Text : vscode.ChatQuestionType.SingleSelect,
		trimExtensionText(title),
		{
			...(message !== undefined && message !== '' ? { message: trimExtensionText(message) } : {}),
			...(options !== undefined
				? { options: options.map((option, index) => ({ id: `option-${index}`, label: trimExtensionText(option), value: option })) }
				: {}),
		},
	);
	try {
		const answer = await stream.questionCarousel([question]);
		return answer?.[EXTENSION_UI_QUESTION_ID];
	} catch (error) {
		log(`extension ${kind} question failed: ${error instanceof Error ? error.message : String(error)}`);
		return undefined;
	}
}

/**
 * A connected app's question before it changes something, as a card in the chat: the app's own
 * words, and its options as the answers. `undefined` (no) unless one of them is picked.
 */
async function askAppInChat(turn: TurnHolder, message: string, choices: string[] | undefined, app: string | undefined, log: (line: string) => void): Promise<number | undefined> {
	const options = choices ?? [vscode.l10n.t('Allow'), vscode.l10n.t("Don't allow")];
	const stream = turn.current?.stream;
	if (stream === undefined || typeof stream.questionCarousel !== 'function') {
		log('a connected app asked a question outside a chat turn');
		return undefined;
	}
	noteCommandShown(turn);
	const question = new vscode.ChatQuestion(
		EXTENSION_UI_QUESTION_ID,
		vscode.ChatQuestionType.SingleSelect,
		app === undefined ? vscode.l10n.t('A connected app asks before it goes ahead') : vscode.l10n.t('{0} asks before it goes ahead', app),
		{
			// The card shows one text: who asks, then the app's own words.
			message: new vscode.MarkdownString(`$(shield) ${app === undefined ? vscode.l10n.t('A connected app asks before it goes ahead') : vscode.l10n.t('{0} asks before it goes ahead', app)}\n\n${trimExtensionText(message)}`, true),
			options: options.map((label, index) => ({ id: `option-${index}`, label: trimExtensionText(label), value: String(index) })),
			allowFreeformInput: false,
		},
	);
	try {
		const picked = selectAnswerText((await stream.questionCarousel([question]))?.[EXTENSION_UI_QUESTION_ID]);
		const index = picked === undefined ? NaN : Number(picked);
		// Without choices, only the first answer (Allow) is a yes.
		return Number.isInteger(index) && index >= 0 && index < options.length && (choices !== undefined || index === 0) ? index : undefined;
	} catch (error) {
		log(`a connected app's question failed: ${error instanceof Error ? error.message : String(error)}`);
		return undefined;
	}
}

/**
 * The colour helpers a `Theme` answers with. Here they return the text unchanged: the chat paints
 * its own colours, and a widget this host never renders only needs the call not to throw.
 */
type ChatThemeStyle = (colorOrText?: unknown, text?: unknown) => string;

/** The colour surface an extension may reach through `ctx.ui.theme`. */
type ChatTheme = Record<string, ChatThemeStyle>;

/**
 * pi's `ExtensionUIContext`, reduced to the surface this host answers.
 *
 * Typed rather than `unknown` so the bridge itself is checkable. pi reads the object structurally,
 * so the properties it declares and this one does not are simply absent, and the terminal-only
 * methods are inert no-ops rather than missing — an extension that calls `setStatus` on a host
 * without a status bar must not fail the turn.
 */
interface PiExtensionUiContext {
	confirm(title: string, message: string): Promise<boolean>;
	select(title: string, options: string[]): Promise<string | undefined>;
	input(title: string, placeholder?: string): Promise<string | undefined>;
	notify(message: string, type?: 'info' | 'warning' | 'error'): void;
	onTerminalInput(): () => void;
	setStatus(key: string, text: string | undefined): void;
	setWorkingMessage(message?: string): void;
	setWorkingVisible(visible: boolean): void;
	setWorkingIndicator(options?: unknown): void;
	setHiddenThinkingLabel(label?: string): void;
	setWidget(key: string, content?: unknown, options?: unknown): void;
	setFooter(factory?: unknown): void;
	setHeader(factory?: unknown): void;
	setTitle(title: string): void;
	custom(factory?: unknown): Promise<undefined>;
	pasteToEditor(text: string): void;
	setEditorText(text: string): void;
	getEditorText(): string;
	editor(title: string, prefill?: string): Promise<undefined>;
	addAutocompleteProvider(factory: unknown): void;
	setEditorComponent(factory?: unknown): void;
	getEditorComponent(): undefined;
	readonly theme: ChatTheme;
	getAllThemes(): readonly unknown[];
	getTheme(name: string): undefined;
	setTheme(theme: unknown): { success: boolean; error: string };
	getToolsExpanded(): boolean;
	setToolsExpanded(expanded: boolean): void;
}

/**
 * A theme good enough for an extension that asks before drawing. A proxy rather than a hand-written
 * object, because pi's `Theme` has more methods than any one extension uses and a missing one must
 * not fail the turn.
 */
const CHAT_THEME: ChatTheme = new Proxy({} as ChatTheme, {
	get: () => (colorOrText?: unknown, text?: unknown) =>
		typeof text === 'string' ? text : typeof colorOrText === 'string' ? colorOrText : '',
});

/**
 * pi's interactive UI, as the chat can host it.
 *
 * pi gives extensions `ctx.ui.confirm/select/input/notify` and a `ctx.hasUI` flag, and this host
 * used to bind extensions with **no** UI context: an extension that needed a question — a
 * destructive-command guard, an ask-user tool, a panel — saw `hasUI === false` and
 * either blocked with a reason the model could only relay, or answered "unavailable". The owner
 * approved the command and it still did not run.
 *
 * Binding this context makes `hasUI` true and turns those calls into the chat's own question
 * carousel, so the owner answers where the work is. The mode is `"rpc"`, not `"tui"`: the chat has
 * dialogs but no terminal, and extensions that draw terminal components gate on `mode === "tui"`.
 * Everything the chat cannot show is a no-op or `undefined`, never a throw — an extension that
 * calls `setStatus` on a host without a status bar must not fail the turn.
 *
 * `custom` (a terminal component) resolves `undefined`, exactly as pi's own RPC mode does; callers
 * already handle that as "she did not pick anything".
 */
/** The width a terminal panel is drawn at for the chat. */
const PANEL_WIDTH = 100;

/** A terminal panel's text, drawn once from pi's `custom()` factory, or `undefined` when it draws nothing. */
async function panelSnapshot(factory: unknown): Promise<string | undefined> {
	if (typeof factory !== 'function') {
		return undefined;
	}
	const tui = { requestRender: (): void => undefined, terminal: { columns: PANEL_WIDTH, rows: 40 } };
	const component = await (factory as (...args: unknown[]) => unknown)(tui, CHAT_THEME, {}, (): void => undefined) as
		{ render?: (width: number) => unknown; dispose?: () => void } | undefined;
	try {
		const lines = component?.render?.(PANEL_WIDTH);
		return Array.isArray(lines) ? panelText(lines.filter((line): line is string => typeof line === 'string')) : undefined;
	} finally {
		component?.dispose?.();
	}
}

/** Puts text in the chat's input, without sending it. */
function putInChatInput(text: string): void {
	if (typeof text !== 'string' || text.trim() === '') {
		return;
	}
	void vscode.commands.executeCommand('workbench.action.chat.open', { query: text, isPartialQuery: true }).then(undefined, () => undefined);
}

/** The MCP notices this window already showed (`McpNotice.key`), so a new chat does not repeat one. */
const shownMcpNotices = new Set<string>();

/** Problems pi reported while building a session, already said in this window. */
const shownSessionProblems = new Set<string>();

/**
 * Says what pi found wrong while building a session: in the log always, and in the chat once per
 * window as its alert card, so a rebuilt session does not repeat an unchanged warning.
 */
function showSessionProblems(turn: TurnHolder, problems: readonly SessionProblem[], log: (line: string) => void): void {
	for (const problem of problems) {
		log(`pi session (${problem.kind}): ${problem.text}`);
	}
	const stream = turn.current?.stream;
	if (stream === undefined) {
		return;
	}
	for (const problem of unseenProblems(problems, shownSessionProblems)) {
		try {
			stream.warning(problem.text);
		} catch { /* a stream that already closed is not an error to report */ }
	}
}

/** gentle-pi outside-the-folder questions waiting for an answer, shared by identical calls. */
const outsidePathAsks = new SharedAsks<boolean>();

function extensionUiContext(log: (line: string) => void, turn: TurnHolder, chatKey?: string): PiExtensionUiContext {
	const noop = (): void => { /* the chat owns this surface */ };
	return {
		confirm: async (title: string, message: string): Promise<boolean> => {
			const outside = parseOutsidePathRequest(title, message);
			if (outside === undefined) {
				return (await askExtensionInChat(turn, 'select', title, message, [ALLOW_ANSWER, DENY_ANSWER], log)) === ALLOW_ANSWER;
			}
			// Every folder open in this window is trusted: looking in another project of the workspace
			// needs no question. Anything else is asked once, however many tool calls wait on it.
			const folders = (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
			if (isInsideAnyFolder(outside.target, folders)) {
				log(`outside-folder access approved for an open folder: ${outside.tool} ${outside.target}`);
				return true;
			}
			return outsidePathAsks.ask(`${chatKey ?? ""}|${outside.target}`, async () => (await askExtensionInChat(turn, 'select',
				vscode.l10n.t('Let PiCode look outside this project?'),
				vscode.l10n.t('PiCode wants to open {0}. Allow it once and it will not ask again about this place in this chat.', outside.target),
				[ALLOW_ANSWER, DENY_ANSWER], log)) === ALLOW_ANSWER);
		},
		select: async (title: string, options: string[]): Promise<string | undefined> => {
			const answer = selectAnswerText(await askExtensionInChat(turn, 'select', title, undefined, options, log));
			// gentle-pi's own guard answers in English, whatever the editor's language.
			turn.allowed = answer?.startsWith('Allow') === true ? title : undefined;
			return answer;
		},
		input: async (title: string, placeholder?: string): Promise<string | undefined> => {
			const answer = await askExtensionInChat(turn, 'text', title, placeholder, undefined, log);
			return typeof answer === 'string' ? answer : undefined;
		},
		notify: (message: string, type?: 'info' | 'warning' | 'error'): void => {
			if (typeof message !== 'string' || message.trim() === '') {
				return;
			}
			// Before anything else: it arrives on its own time, with or without a turn in flight.
			if (isSessionTransportNotice(message) || isAgentModelsNotice(message)
				// Unless the person ran the command that writes it, and waits for its answer.
				|| (isSkillRegistryNotice(message) && turn.current?.command === undefined)) {
				log(message.trim());
				return;
			}
			const mcp = mcpNotice(message.trim());
			if (mcp !== undefined) {
				// Also while nobody reads the chat: Status and Connectors count what answers.
				mcpHealth.note(mcp);
			}
			const stream = turn.current?.stream;
			if (stream === undefined) {
				turn.early?.push({ message, type });
				return;
			}
			turn.current?.command?.notices.push(message);
			noteCommandShown(turn);
			// Expected by the product, and written in terms of files and variables: not shown. Nor is
			// gentle-pi's start-up housekeeping report, which nobody asked about and nobody acts on.
			if (isExpectedHelperNotice(message) || isStartupHousekeepingNotice(message)) {
				return;
			}
			if (mcp !== undefined) {
				// pi repeats this at the start of every conversation; the chat says it once per window
				// for the same servers in the same state (the Status panel keeps showing it).
				if (mcp.rows.length === 0 || shownMcpNotices.has(mcp.key)) {
					return;
				}
				shownMcpNotices.add(mcp.key);
				try {
					// One quiet sentence with its link, instead of pi's "Run /mcp to fix.".
					const line = new vscode.MarkdownString(`\n\n${mcpNoticeLine(mcp, SIGN_IN_MCP_SERVER_COMMAND_ID, OPEN_MCP_SERVERS_COMMAND_ID)}\n\n`);
					line.isTrusted = { enabledCommands: [SIGN_IN_MCP_SERVER_COMMAND_ID, OPEN_MCP_SERVERS_COMMAND_ID] };
					stream.markdown(line);
				} catch { /* a stream that already closed is not an error to report */ }
				return;
			}
			const styled = styledExtensionNotice(message.trim());
			try {
				if (type === 'info') {
					stream.markdown(`\n${styled}\n`);
				} else {
					// A warning or an error reads as the chat's own alert card — the yellow box
					// with its icon, not text imitating one. Codicons do not render in response
					// markdown, so the card is the only honest styling there is.
					stream.warning(`\n${styled}\n`);
				}
			} catch { /* a stream that already closed is not an error to report */ }
		},
		// Terminal surfaces the chat does not have; inert on purpose.
		onTerminalInput: () => () => { /* nothing to unsubscribe */ },
		setStatus: noop,
		setWorkingMessage: noop,
		setWorkingVisible: noop,
		setWorkingIndicator: noop,
		setHiddenThinkingLabel: noop,
		// gentle-pi publishes its subagents' live state here, and only here; the Tasks block draws it.
		// Every other widget is the terminal's, and the chat owns that surface.
		setWidget: (key: string, content?: unknown): void => gentleAgents.publish(key, content, chatKey),
		setFooter: noop,
		setHeader: noop,
		setTitle: noop,
		// A terminal panel cannot be used here, but what it shows can: it is drawn once and its text
		// goes into the answer (`/cache-stats`). The caller still sees the panel closed with no choice.
		custom: async (factory?: unknown): Promise<undefined> => {
			const stream = turn.current?.stream;
			if (stream !== undefined) {
				try {
					const text = await panelSnapshot(factory);
					if (text !== undefined) {
						stream.markdown(`\n\`\`\`text\n${text}\n\`\`\`\n`);
						noteCommandShown(turn);
					}
				} catch (error) {
					log(`an extension panel could not be drawn: ${error instanceof Error ? error.message : String(error)}`);
				}
			}
			return undefined;
		},
		// Text an extension hands to the input lands in the chat's own input.
		pasteToEditor: (text: string): void => putInChatInput(text),
		setEditorText: (text: string): void => putInChatInput(text),
		getEditorText: (): string => '',
		editor: async (): Promise<undefined> => undefined,
		addAutocompleteProvider: noop,
		setEditorComponent: noop,
		getEditorComponent: (): undefined => undefined,
		theme: CHAT_THEME,
		getAllThemes: (): readonly unknown[] => [],
		getTheme: (): undefined => undefined,
		setTheme: (): { success: boolean; error: string } => ({ success: false, error: vscode.l10n.t('Themes are managed by the editor.') }),
		getToolsExpanded: (): boolean => false,
		setToolsExpanded: noop,
	};
}

/* ------------------------------------------------------------------ *
 * The profile, pi's own extensions, and the event that starts them
 * ------------------------------------------------------------------ */

/**
 * The profile the session runs against, pinned where pi's own code looks for it.
 *
 * `agentDir` is a parameter of the SDK; pi's `getAgentDir()` reads `PI_CODING_AGENT_DIR`
 * (`dist/config.js`). An extension that resolves the profile by itself therefore ignored the
 * parameter: pi's MCP looked for `~/.pi/agent/mcp.json`, and the adapter loaded the servers of the
 * machine's own profile — measured, not assumed. Pinning the
 * variable is what puts every extension inside PiCode's profile; the chat holds one session at a
 * time, and a profile change is exactly what rebuilds it.
 *
 * External mode passes `undefined`, and then the variable is **removed**: the machine's own profile
 * is the point there, and a value left over from an internal session would silently override it.
 */
export function pinAgentDir(agentDir: string | undefined): void {
	if (agentDir === undefined) {
		delete process.env.PI_CODING_AGENT_DIR;
		return;
	}
	process.env.PI_CODING_AGENT_DIR = agentDir;
}

/**
 * Whether pi's failure is "this model has no provider", told from pi's own words.
 *
 * The match is deliberately narrow. pi says `No API key found for the selected model.` and then points
 * at its terminal's `/login`, which the editor does not have — so that one case gets the door where a
 * provider is actually connected, and everything else keeps pi's sentence, framed for a chat.
 */
function needsProvider(errorMessage: string): boolean {
	return /no api key|invalid api key|missing api key|api key not found/i.test(errorMessage);
}

/** How long after the window opens the agent is prepared in advance. */
const WARMUP_DELAY_MS = 2_000;
/** A chat has to stay open this long before its session is prepared. */
const PREPARE_DELAY_MS = 300;

/** What the profile needs before pi loads it, and whether Gentle's own extension may load. */
function prepareProfileForPi(runtimeRoot: string, agentDir: string | undefined, log: (line: string) => void): { readonly reviewPrepared: boolean; readonly omitUnmanaged: boolean } {
	if (agentDir === undefined) {
		return { reviewPrepared: false, omitUnmanaged: false };
	}
	try {
		keepBackgroundChoice(agentDir);
	} catch (error) {
		log(`The background work choice could not be kept: ${String(error)}`);
	}
	try {
		const prepared = prepareGentleReview(runtimeRoot, agentDir);
		return { reviewPrepared: prepared, omitUnmanaged: !prepared && hasUnmanagedGentleRuntime(agentDir) };
	} catch (error) {
		log(`Gentle AI review runtime could not be prepared: ${String(error)}`);
		return { reviewPrepared: false, omitUnmanaged: true };
	}
}

function withoutGentleAi<T extends { readonly extensions: readonly { readonly path: string }[] }>(base: T): T {
	return { ...base, extensions: base.extensions.filter(extension => !/[\\/]gentle-pi[\\/]extensions[\\/]gentle-ai\.ts$/i.test(extension.path)) };
}

/**
 * How long the session's extensions have to start before the turn goes ahead without them.
 *
 * pi's own MCP bounds its server wait the same way; here it covers every extension the owner has
 * installed, none of which was written for a host with no terminal.
 */
const EXTENSION_START_TIMEOUT_MS = 15_000;

/**
 * Starts the session's extensions — the one thing that emits `session_start`.
 *
 * Every extension that has work to do before the first prompt hangs it there; that is the contract,
 * and a session built through the SDK without this call has its extensions loaded and idle (measured:
 * one loaded and registered nothing at all). Which extensions the owner has is his business — this is
 * the door they all wait behind, and it opens before the first turn.
 *
 * The extensions are bound with the chat's UI (see `extensionUiContext`) and `mode: "rpc"`,
 * which is the interactive-host contract an extension reads: with a UI context its
 * `confirm`/`select`/`input`/`notify` reach the chat instead of blocking with "requires
 * interactive confirmation". `onError` is bound so a broken extension is said and the turn
 * still runs.
 */
export async function bindSessionExtensions(session: PiSession, log: (line: string) => void, turn: TurnHolder = turnContext, chatKey?: string): Promise<void> {
	watchAgentWork(session, chatKey);
	if (typeof session.bindExtensions !== 'function') {
		return;
	}
	let timer: NodeJS.Timeout | undefined;
	try {
		// Bounded, like pi does with its own MCP wait: an extension that sits waiting for something
		// this host never gives it — a terminal prompt, say — must not hold the first turn open. The
		// work that arrives late is still applied; the registry refreshes when tools appear.
		await Promise.race([
			session.bindExtensions({
				// SAFETY: the chat's question carousel answers the UI calls this product's extensions
				// make — confirm/select/input/notify become chat questions, the terminal surfaces are
				// inert, and `custom()`/`editor()` resolve with no widget result, which is what every
				// extension here observes. pi's published type is generic (`custom<T>(): Promise<T>`);
				// the carousel has no typed widget results beyond that, so this assertion states the
				// contract it actually honours, not pi's generic.
				uiContext: extensionUiContext(log, turn, chatKey) as unknown as OfficialUiContext,
				mode: 'rpc',
				onError: error => log(`extension error (${error.extensionPath ?? 'unknown'}) on ${error.event ?? 'unknown'}: ${error.error ?? 'no message'}`),
			}),
			new Promise<void>(resolve => {
				timer = setTimeout(resolve, EXTENSION_START_TIMEOUT_MS);
			}),
		]);
	} catch (error) {
		log(`the session's extensions could not be started: ${error instanceof Error ? error.message : String(error)}`);
	} finally {
		if (timer !== undefined) {
			clearTimeout(timer);
		}
	}
}

/* ------------------------------------------------------------------ *
 * Registration
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * pi's terminal commands, answered by the chat
 * ------------------------------------------------------------------ */

/** What the session can run by name right now: its extension commands and its skills. */
function slashContextOf(session: PiSession, gentleReviewAvailable?: boolean, pluginSkills?: ReadonlyMap<string, PluginSkill>): SlashContext {
	let skills: readonly { readonly name: string; readonly baseDir?: string }[] = [];
	try {
		skills = session.resourceLoader?.getSkills?.().skills ?? [];
	} catch {
		// A loader that cannot list its skills leaves the text as typed.
	}
	const commands = piCommandsOfRunner(session);
	return {
		gentleReviewAvailable,
		extensionCommands: new Set(commands.map(command => command.name)),
		skills: new Set(skills.map(skill => skill.name)),
		skillAliases: pluginSkills && loadedSkillAliases(pluginSkills, skills),
		learnedTerminalOnly: name => {
			const command = commands.find(candidate => candidate.name === name);
			return command !== undefined && isLearnedTerminalOnly(command) ? LEARNED_TERMINAL_ONLY : undefined;
		},
	};
}

/**
 * After an extension command ran: when it only answered "this needs pi's terminal", or showed
 * nothing at all, it is remembered as terminal-only and the slash list stops offering it.
 */
async function judgeCommandRun(session: PiSession, name: string, args: string, watched: { notices: string[]; shown: boolean }, stream: vscode.ChatResponseStream): Promise<boolean> {
	// A command still working in the background (a fetch) may answer after the turn ended: silence is
	// only a verdict once it has had a while to say something.
	for (let waited = 0; !watched.shown && args.trim().length === 0 && waited < SILENCE_WAIT_MS; waited += 250) {
		await new Promise(resolve => setTimeout(resolve, 250));
	}
	const verdict = terminalOnlyVerdict({ args, notices: watched.notices, shownSomething: watched.shown });
	if (verdict === undefined || learnedCommands === undefined) {
		return false;
	}
	const command = piCommandsOfRunner(session).find(candidate => candidate.name === name);
	await learnedCommands.learn(name, command?.source, verdict.message);
	stream.markdown(watched.shown
		? `\n\n${vscode.l10n.t('ℹ️ /{0} only works in the terminal, so the chat will not offer it any more.', name)}`
		: vscode.l10n.t('ℹ️ /{0} shows nothing in the editor: it only works in the terminal, so the chat will not offer it any more.', name));
	return true;
}

/** The button each terminal-only command points at, when the editor has a way there. */
const UNAVAILABLE_BUTTONS: Record<NonNullable<UnavailableCommand['action']>, vscode.Command> = {
	// Status shows the tasks in both layouts (its own column in Agent, PiCode's panel in Editor).
	tasks: { command: 'picode.status.show', title: vscode.l10n.t('Open Tasks') },
	agentModels: { command: 'picode.agents.chooseModels', title: vscode.l10n.t('Choose agent models') },
	sessions: { command: 'agentSessions.showAgentSessionsSidebar', title: vscode.l10n.t('Open Sessions') },
};

/** A command that only exists in pi's terminal: said plainly, with the way there is. */
function answerUnavailable(stream: vscode.ChatResponseStream, command: UnavailableCommand): void {
	stream.markdown(`ℹ️ ${command.message}`);
	if (command.action !== undefined) {
		stream.button(UNAVAILABLE_BUTTONS[command.action]);
	}
}

/**
 * Runs one of `EDITOR_COMMANDS` against the chat's session. Returns `true` when the session has
 * to be built again before the next message (`/reload`).
 */
async function runEditorCommand(name: string, args: string, session: PiSession, stream: vscode.ChatResponseStream, deps: AgentDeps, cwd: string): Promise<boolean> {
	const run = (command: string, ...commandArgs: unknown[]): Thenable<unknown> => vscode.commands.executeCommand(command, ...commandArgs);
	const destination = editorCommandDestination(name, args);
	if (destination !== undefined) {
		await run(destination.command, ...destination.args);
		return false;
	}
	switch (name) {
		case 'compact': {
			if (typeof session.compact !== 'function') {
				stream.markdown(vscode.l10n.t("This version of the agent can't compact a conversation."));
				return false;
			}
			stream.progress(vscode.l10n.t('Compacting the conversation…'));
			await session.compact(args.length === 0 ? undefined : args);
			stream.markdown(vscode.l10n.t('🗜️ Conversation compacted: earlier messages were summarized to free up context.'));
			return false;
		}
		case 'new':
			await run('workbench.action.chat.newChat');
			return false;
		case 'thinking': {
			const level = args.toLowerCase();
			if (level.length === 0) {
				const current = session.thinkingLevel ?? vscode.l10n.t('default');
				stream.markdown(vscode.l10n.t('🧠 Thinking: **{0}**. Choose one with `/thinking <level>`: {1}.', current, THINKING_LEVELS.join(', ')));
				return false;
			}
			if (!(THINKING_LEVELS as readonly string[]).includes(level)) {
				stream.markdown(vscode.l10n.t('Unknown thinking level “{0}”. Choose one of: {1}.', args, THINKING_LEVELS.join(', ')));
				return false;
			}
			// The setting is what the chat's own thinking picker writes, and what every turn applies.
			await vscode.workspace.getConfiguration('picode').update('pi.thinkingLevel', level, vscode.ConfigurationTarget.Global);
			session.setThinkingLevel(level);
			stream.markdown(vscode.l10n.t('🧠 Thinking set to **{0}**.', level));
			return false;
		}
		case 'name':
			if (args.length === 0) {
				const current = session.sessionName ?? vscode.l10n.t('Untitled');
				stream.markdown(vscode.l10n.t('💬 This conversation is called **{0}**. Rename it with `/name <new name>`.', current));
				return false;
			}
			session.setSessionName?.(args);
			stream.markdown(vscode.l10n.t('💬 Conversation renamed to **{0}**.', args));
			return false;
		case 'session': {
			const stats = session.getSessionStats?.();
			const percent = stats?.contextUsage?.percent;
			stream.markdown(sessionStatsMarkdown({
				...(session.sessionName === undefined ? {} : { name: session.sessionName }),
				...(session.model === undefined ? {} : { model: `${session.model.provider}/${session.model.id}` }),
				...(stats?.userMessages === undefined ? {} : { userMessages: stats.userMessages }),
				...(stats?.assistantMessages === undefined ? {} : { assistantMessages: stats.assistantMessages }),
				...(stats?.toolCalls === undefined ? {} : { toolCalls: stats.toolCalls }),
				...(stats?.tokens?.input === undefined ? {} : { input: stats.tokens.input }),
				...(stats?.tokens?.output === undefined ? {} : { output: stats.tokens.output }),
				...(stats?.tokens?.cacheRead === undefined ? {} : { cacheRead: stats.tokens.cacheRead }),
				...(stats?.cost === undefined ? {} : { cost: stats.cost }),
				...(typeof percent === 'number' ? { contextPercent: percent } : {}),
			}));
			return false;
		}
		case 'export': {
			const jsonl = conversationExportFormat(args) === 'jsonl';
			if (jsonl ? typeof session.exportToJsonl !== 'function' : typeof session.exportToHtml !== 'function') {
				stream.markdown(jsonl ? vscode.l10n.t("This version of the agent can't export a conversation as JSONL.") : vscode.l10n.t("This version of the agent can't save a conversation as a web page."));
				return false;
			}
			stream.progress(vscode.l10n.t('Saving the conversation…'));
			// Always a full path: left to itself pi writes a relative one, next to wherever the editor was
			// launched from, and the buttons below could not find the file. Like pi's terminal, the
			// default is the project folder.
			const target = args.length === 0
				? `pi-session-${new Date().toISOString().replace(/[:.]/g, '-')}.html`
				: args;
			let file: string;
			if (jsonl) {
				const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-export-'));
				try {
					const source = session.exportToJsonl!(path.join(temporary, 'session.jsonl'));
					file = path.resolve(cwd, target);
					fs.mkdirSync(path.dirname(file), { recursive: true });
					fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== 'EEXIST') { throw error; }
					stream.markdown(vscode.l10n.t('A file with that name already exists. Choose another name.'));
					return false;
				} finally {
					fs.rmSync(temporary, { recursive: true, force: true });
				}
			} else {
				file = await session.exportToHtml!(path.resolve(cwd, target));
			}
			stream.markdown(jsonl ? vscode.l10n.t('📄 Conversation saved as a JSONL file.') : vscode.l10n.t('📄 Conversation saved as a web page.'));
			// In the editor's own browser, to read it as a page — not as a text file to edit.
			if (!jsonl) {
				stream.button({ command: 'workbench.action.browser.openFile', title: vscode.l10n.t('Open it'), arguments: [vscode.Uri.file(file)] });
			}
			stream.button({ command: 'revealFileInOS', title: vscode.l10n.t('Show the file'), arguments: [vscode.Uri.file(file)] });
			return false;
		}
		case 'copy': {
			const text = session.getLastAssistantText?.();
			if (text === undefined || text.trim() === '') {
				stream.markdown(vscode.l10n.t('There is no answer to copy yet.'));
				return false;
			}
			await vscode.env.clipboard.writeText(text);
			stream.markdown(vscode.l10n.t('📋 Last answer copied.'));
			return false;
		}
		case 'reload':
			stream.markdown(vscode.l10n.t('🔄 Extensions, skills and prompts will be loaded again with your next message.'));
			return true;
		case 'resume':
			await run('agentSessions.showAgentSessionsSidebar');
			return false;
		case 'gentle:models':
			stream.markdown(await deps.chooseAgentModels?.() ?? vscode.l10n.t('No change to the agents’ models.'));
			return false;
		default:
			return false;
	}
}

/** The participant id the chat calls this agent by. */
/** Which transcript each chat writes, so a chat the editor restores goes on where it was. */
const CHAT_TRANSCRIPTS_KEY = 'picode.chatTranscripts';

/**
 * Binds a chat to the transcript it writes. The sessions list calls it too when a saved
 * conversation is opened, so its next prompt goes on in that transcript instead of a new one.
 */
export function rememberChatTranscript(state: vscode.Memento, key: string, file: string | undefined): void {
	if (file === undefined) {
		return;
	}
	const known = state.get<Record<string, string>>(CHAT_TRANSCRIPTS_KEY) ?? {};
	if (known[key] !== file) {
		void state.update(CHAT_TRANSCRIPTS_KEY, { ...known, [key]: file });
	}
}

export const PI_PARTICIPANT = 'picode.pi';

export interface AgentDeps {
	/** The distribution root, so pi and the profile can be found without configuration. */
	readonly distributionRoot: string;
	readonly log: (line: string) => void;
	/** Opens the pickers that give each Gentle agent its model; what changed, or `undefined` when nothing did. */
	readonly chooseAgentModels?: () => Promise<string | undefined>;
}

/**
 * Registers `@pi` and returns the participant.
 *
 * A single session is kept for the workspace: pi binds a session to a working directory, and
 * the editor's chat is one conversation in one place. The session is rebuilt if the project
 * scope changes — a different folder, or a different project mode — because a session that
 * outlived its directory is a session pi cannot use.
 */
/** A JSON object from an unknown value, or `undefined` when it is not one. */
function recordOf(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined;
}

/** The context key the chat's footer `when` clauses read to leave pi's responses alone. */
export const CHAT_ACTIVE_CONTEXT = 'picode.chatActive';

/** The live session's reset hook, set by registerPiAgent for `resetChatSession`. */
let sessionUsageProvider: (() => SessionUsage | undefined) | undefined;
let thinkingLevelsProvider: ((key?: unknown) => AvailableThinkingLevels | undefined) | undefined;

/** The thinking levels a chat's model accepts, as pi reports them, with the model's name. */
export interface AvailableThinkingLevels {
	readonly levels: readonly string[];
	readonly model?: string;
}
let sessionResetter: (() => void) | undefined;
/** The live session's command registry reader, set by registerPiAgent for the slash list. */
let sessionCommandsProvider: (() => { readonly key: string; readonly commands: readonly PiCommand[] } | undefined) | undefined;
/** The pi services a chat already built, for a folder and profile; see `liveChatServices`. */
let chatServicesProvider: ((cwd: string, agentDir: string | undefined) => PiServices | undefined) | undefined;
/**
 * The pi services a chat of this window already built for `cwd` and `agentDir`, or `undefined`.
 *
 * Building pi's services loads every extension of every package, synchronously, on this
 * process's only thread: the model list reads a chat's services instead of building its own.
 */
export function liveChatServices(cwd: string, agentDir: string | undefined): PiServices | undefined {
	return chatServicesProvider?.(cwd, agentDir);
}

/** Fires when the chat's session was created, replaced or dropped. */
const sessionChangedEmitter = new vscode.EventEmitter<void>();

/** The live session's MCP server names, set by registerPiAgent; read by the status answer. */
let sessionMcpProvider: (() => readonly string[] | undefined) | undefined;

/** Where a chat's context goes, set by registerPiAgent; read by the Context block of Status. */
let sessionContextProvider: ((key: unknown) => IContextBreakdown | undefined) | undefined;
/** Compacts a chat's conversation, set by registerPiAgent; the Context block's button. */
let sessionCompactor: ((key: unknown) => Promise<'done' | 'busy' | 'unavailable'>) | undefined;

/** pi's own default margin before it compacts, when its settings cannot be read. */
const DEFAULT_COMPACTION_RESERVE = 16_384;

/** The background jobs this window's agent left running, as the pill above the chat input reads them. */
const backgroundJobs = new BackgroundJobTracker();
/** The task list each chat's agent keeps while it works: the Tasks block and the status column draw it. */
const agentTodos = new TodoTracker();

/** The core's command that adds a finished entry to a conversation. */
const LATE_TURN_COMMAND = 'picode.chat.addLateTurn';

/** The command an agents card in the chat calls to read its rows. */
const AGENT_CARD_ROWS_COMMAND = 'picode.agents.cardRows';

/** The core's command that tells the agents cards their agents moved. */
const AGENT_CARDS_CHANGED_COMMAND = 'picode.agents.cardsChanged';

/** Where finished agents cards are kept, so a reopened chat still shows them. */
const AGENT_CARDS_KEY = 'picode.agentCards';

/** The agents cards this window drew. Kept in memory until activation hands it the editor's storage. */
let agentCards = new AgentCardBook((() => {
	let value: Record<string, readonly AgentCardRow[]> | undefined;
	return { get: () => value, set: (next: Record<string, readonly AgentCardRow[]>) => { value = next; } };
})());

/** The command a job card in the chat calls to read its row (live state and output). */
const JOB_CARD_COMMAND = 'picode.jobs.card';

/** The core's command that tells the job cards their job moved. */
const JOB_CARDS_CHANGED_COMMAND = 'picode.jobs.cardsChanged';

/** Where finished job cards are kept, so a reopened chat still shows how they ended. */
const JOB_CARDS_KEY = 'picode.jobCards';

/** The job cards this window finished. Kept in memory until activation hands it the editor's storage. */
let jobCards = new JobCardBook((() => {
	let value: Record<string, JobCardRow> | undefined;
	return { get: () => value, set: (next: Record<string, JobCardRow>) => { value = next; } };
})());

/** Tells the chat's job cards that a job started or ended. */
function notifyJobsChanged(): void {
	void vscode.commands.executeCommand(JOB_CARDS_CHANGED_COMMAND).then(undefined, () => undefined);
}

/** One job row as its card reads it: the job's own facts and how it stands. */
function jobCardRowOf(job: BackgroundJob, outcome: JobCardRow['outcome'], endedAt?: number): JobCardRow {
	return {
		outcome,
		...(job.label === undefined ? {} : { label: job.label }),
		...(job.command === undefined ? {} : { command: job.command }),
		...(job.outputPath === undefined ? {} : { output: job.outputPath }),
		startedAt: job.startedAt,
		...(endedAt === undefined ? {} : { endedAt }),
		...(job.tail === undefined ? {} : { tail: job.tail }),
	};
}

/** The last lines of a running job's output, read from the file it writes to. */
async function readOutputTail(file: string, maxBytes = OUTPUT_TAIL_BYTES, maxLines?: number, maxChars?: number): Promise<string | undefined> {
	try {
		const handle = await fs.promises.open(file, 'r');
		try {
			const info = await handle.stat();
			if (info.size <= 0) {
				return undefined;
			}
			const length = Math.min(info.size, maxBytes);
			const buffer = Buffer.alloc(length);
			await handle.read(buffer, 0, length, info.size - length);
			const tail = outputTail(buffer.toString('utf8'), maxLines, maxChars);
			return tail.length === 0 ? undefined : tail;
		} finally {
			await handle.close();
		}
	} catch {
		return undefined;
	}
}

/** The row a job card asks for: running now, just ended, or the ending kept from before. */
async function jobCardRow(chat: string, key: string): Promise<JobCardRow | undefined> {
	const running = backgroundJobs.list(chat).find(job => job.jobNumber === key);
	if (running !== undefined) {
		const tail = running.outputPath === undefined ? undefined : await readOutputTail(running.outputPath);
		return { ...jobCardRowOf(running, 'running'), ...(tail === undefined ? {} : { tail }) };
	}
	const ended = backgroundJobs.finished(chat).find(job => job.jobNumber === key);
	if (ended !== undefined) {
		const tail = ended.outputPath === undefined ? undefined : await readOutputTail(ended.outputPath);
		return { ...jobCardRowOf(ended, ended.outcome ?? 'finished', ended.endedAt), ...(tail === undefined ? {} : { tail }) };
	}
	const kept = jobCards.get(chat, key);
	if (kept === undefined) {
		return undefined;
	}
	const tail = kept.output === undefined ? undefined : await readOutputTail(kept.output);
	return tail === undefined ? kept : { ...kept, tail };
}

/** Keeps how a job ended for its card, and tells the chat the card changed. */
function rememberEndedJob(chat: string, closed: BackgroundJob & { readonly endedAt: number }): void {
	jobCards.keep(chat, closed.jobNumber, jobCardRowOf(closed, closed.outcome ?? 'finished', closed.endedAt));
	notifyJobsChanged();
}

/** Opens a background job's output in a live panel of its own. */
const OPEN_JOB_OUTPUT_COMMAND = 'picode.jobs.openOutput';

/** The command a shell command's live card in the chat calls to read its row. */
const COMMAND_CARD_COMMAND = 'picode.cmds.card';

/** Where PiCode 5.0.6 kept the finished command cards, before each got a file of its own. */
const COMMAND_CARDS_KEY = 'picode.commandCards';

/** The shell commands running now (and just ended) in each chat, for their live cards. */
const commandRuns = new CommandRunTracker();

/** The command cards this window finished. Kept in memory until activation hands it the editor's storage. */
let commandCards = new CommandCardBook((() => {
	const value = new Map<string, CommandCardRow>();
	return { get: (key: string) => value.get(key), set: (key: string, row: CommandCardRow) => { value.set(key, row); } };
})());

/** One running command as its card reads it. */
function commandCardRowOf(run: CommandRun): CommandCardRow {
	return {
		outcome: run.outcome === 'failed' ? 'failed' : run.outcome === 'finished' ? 'finished' : 'running',
		...(run.command === undefined ? {} : { command: run.command }),
		...(run.output.length === 0 ? {} : { output: run.output }),
		startedAt: run.startedAt,
		...(run.endedAt === undefined ? {} : { endedAt: run.endedAt }),
	};
}

/** The row a command card asks for: running now, just ended, or the ending kept from before. */
function commandCardRow(chat: string, id: string): CommandCardRow | undefined {
	const run = commandRuns.get(chat, id);
	return run === undefined ? commandCards.get(chat, id) : commandCardRowOf(run);
}

/** Opens one background job's output, streaming while it runs, in a live panel of its own. */
function openJobOutput(file: string, fallbackTitle?: string): void {
	const find = () => {
		const running = backgroundJobs.list().find(job => job.outputPath === file);
		const ended = running === undefined ? backgroundJobs.finished().find(job => job.outputPath === file) : undefined;
		const kept = running === undefined && ended === undefined ? jobCards.byOutput(file) : undefined;
		return { running, ended, kept };
	};
	const first = find();
	const label = first.running?.label ?? first.ended?.label ?? first.kept?.label ?? fallbackTitle
		?? file.split(/[\\/]/).filter(part => part.length > 0).pop() ?? file;
	showLiveOutput({
		key: `job:${file}`,
		title: label,
		source: async () => {
			const now = find();
			const state = now.running !== undefined ? 'running' : now.ended?.outcome ?? now.kept?.outcome ?? 'finished';
			const text = (await readOutputTail(file, 131_072, 4_000, 48_000)) ?? '';
			return { text, state };
		},
	});
}

/** Each chat's pi session, so the Sessions list can mark the conversations that are busy. */
const chatSessionIds = new Map<string, string>();

/** The chats running a turn pi started on its own, each with what that turn is doing. */
const lateTurnChats = new Map<string, string | undefined>();

const busySessionsChanged = new vscode.EventEmitter<void>();

/** Fires when a conversation starts or stops being busy with agents or work of its own. */
export const onDidChangeBusySessions = busySessionsChanged.event;

/** What `busySessions` said last, so the list is refreshed only when it really changed. */
let lastBusySessions = '[]';

/** Tells the Sessions list when a conversation started or stopped working. */
function notifyBusySessions(): void {
	const busy = JSON.stringify([...busySessions()]);
	if (busy !== lastBusySessions) {
		lastBusySessions = busy;
		busySessionsChanged.fire();
	}
}

/**
 * The conversations at work — answering, with agents launched, or running a turn of their own — by
 * pi session id, with the line the Sessions list shows under them.
 */
export function busySessions(): ReadonlyMap<string, string> {
	const busy = new Map<string, string>();
	for (const [chatKey, sessionId] of chatSessionIds) {
		const activeAgents = gentleAgents.current(chatKey).filter(row => isActiveStatus(row.status)).length;
		if (activeAgents > 0) {
			busy.set(sessionId, activeAgents === 1 ? vscode.l10n.t('1 agent working') : vscode.l10n.t('{0} agents working', activeAgents));
		} else if (lateTurnChats.has(chatKey)) {
			busy.set(sessionId, vscode.l10n.t('Working on its own'));
		} else if ([...answeringChats.keys()].some(turn => turn.chatKey === chatKey)) {
			busy.set(sessionId, vscode.l10n.t('Working…'));
		}
	}
	return busy;
}

/** How many agents are at work, whatever chat launched them. */
const activeAgents = (): number => gentleAgents.current().filter(row => isActiveStatus(row.status)).length;

/** Reads the agents cards' rows for the chat, and tells the cards when their agents move. */
function registerAgentCards(context: vscode.ExtensionContext): void {
	agentCards = new AgentCardBook({
		get: () => context.globalState.get<Record<string, readonly AgentCardRow[]>>(AGENT_CARDS_KEY),
		set: value => { void context.globalState.update(AGENT_CARDS_KEY, value); },
	});
	jobCards = new JobCardBook({
		get: () => context.globalState.get<Record<string, JobCardRow>>(JOB_CARDS_KEY),
		set: value => { void context.globalState.update(JOB_CARDS_KEY, value); },
	});
	const commandCardStore = commandCardFiles(path.join(context.globalStorageUri.fsPath, 'command-cards'), line => logLine('pi', line));
	commandCards = new CommandCardBook(commandCardStore);
	// PiCode 5.0.6 kept them all in one capped entry: move what it holds into the files.
	const legacyCards = context.globalState.get<Record<string, CommandCardRow>>(COMMAND_CARDS_KEY);
	if (legacyCards !== undefined) {
		for (const [key, row] of Object.entries(legacyCards)) {
			commandCardStore.set(key, row);
		}
		void context.globalState.update(COMMAND_CARDS_KEY, undefined);
	}
	context.subscriptions.push(vscode.commands.registerCommand(AGENT_CARD_ROWS_COMMAND, (chat: unknown, since: unknown) =>
		typeof chat === 'string' && typeof since === 'number' ? agentCards.rows(chat, since, gentleAgents.current(chat), chat) : []));
	context.subscriptions.push(vscode.commands.registerCommand(JOB_CARD_COMMAND, (chat: unknown, key: unknown) =>
		typeof chat === 'string' && typeof key === 'string' ? jobCardRow(chat, key) : undefined));
	context.subscriptions.push(vscode.commands.registerCommand(OPEN_JOB_OUTPUT_COMMAND, (file: unknown, title: unknown) => {
		if (typeof file === 'string' && file.length > 0) {
			openJobOutput(file, typeof title === 'string' && title.length > 0 ? title : undefined);
		}
	}));
	context.subscriptions.push(vscode.commands.registerCommand(COMMAND_CARD_COMMAND, (chat: unknown, id: unknown) =>
		typeof chat === 'string' && typeof id === 'string' ? commandCardRow(chat, id) : undefined));
	let agentsAtWork = activeAgents();
	const stop = gentleAgents.onDidChange(() => {
		void vscode.commands.executeCommand(AGENT_CARDS_CHANGED_COMMAND).then(undefined, () => undefined);
		notifyBusySessions();
		if (agentsAtWork !== activeAgents()) {
			agentsAtWork = activeAgents();
			notifyAgentStatus();
		}
	});
	context.subscriptions.push(new vscode.Disposable(stop));
}

/** The list a chat's agent keeps, or `undefined` when there is none (or it ended long ago). With no chat named, the one that changed last. */
export function currentTodos(chat?: string): TodoBoard | undefined {
	const owner = chat ?? agentTodos.latest(Date.now());
	const board = owner === undefined ? undefined : agentTodos.current(Date.now(), owner);
	if (owner === undefined || board === undefined) {
		return undefined;
	}
	const turn = chatTurnStatuses().find(status => status.chat === owner);
	return { ...board, working: turn?.running === true, ...(turn?.activity === undefined ? {} : { activity: turn.activity }) };
}

const agentWorkChanged = new vscode.EventEmitter<void>();

/** Fires when what the agent is doing changed: the Tasks block repaints its plan at once. */
export const onDidChangeAgentWork = agentWorkChanged.event;

/** The command id the pill above the chat input polls for the jobs still running. */
export const BACKGROUND_JOBS_COMMAND = 'picode.backgroundJobs';

/**
 * The status the pill above the chat input is told about, as one push.
 *
 * The connector pushes; the pill never polls — a poll would wake this extension at window
 * start just to hear "nothing happening". Every field is a fact the transcript already
 * reported: the jobs still running, whether a turn is in flight, what it is doing right
 * now, and how many requests of this window are waiting for their slot.
 */
export interface AgentStatusPush {
	readonly backgroundJobs: ReturnType<typeof backgroundJobRows>;
	readonly running: boolean;
	readonly activity?: string;
	readonly queued: number;
	/** The agents at work, in any chat. */
	readonly agents: number;
	/** The same facts chat by chat: what sits over one chat's input tells that chat's only. */
	readonly chats: readonly ChatTurnStatus[];
}

/** What one chat is doing now. */
interface ChatTurnStatus {
	readonly chat: string;
	readonly running: boolean;
	readonly activity?: string;
	readonly queued: number;
}

/** The chats that are answering, running a turn of their own or holding messages that wait. */
function chatTurnStatuses(): readonly ChatTurnStatus[] {
	const running = new Map(lateTurnChats);
	for (const turn of answeringChats.keys()) {
		if (turn.chatKey !== undefined) {
			running.set(turn.chatKey, turn.activity);
		}
	}
	const queued = new Map<string, number>();
	for (const { chat } of waitingTurns) {
		queued.set(chat, (queued.get(chat) ?? 0) + 1);
	}
	return [...new Set([...running.keys(), ...queued.keys()])].map(chat => {
		const activity = running.get(chat);
		return { chat, running: running.has(chat), ...(activity === undefined ? {} : { activity }), queued: queued.get(chat) ?? 0 };
	});
}

/** What the agent is doing this instant, as the tool's progress line says it. */
let agentActivity: string | undefined;

/** The sessions with a chat answer open: what they do reaches the chat through that answer. */
const sessionsInChatTurn = new WeakSet<PiSession>();

/** How many chats have a turn running that pi started on its own. */
let lateTurnsRunning = 0;

/**
 * Shows what pi does on its own once a chat's answer has closed, as an entry of that conversation:
 * without this, what it says when a background job ends reaches nobody until the chat is reopened.
 */
function watchLateTurns(session: PiSession, chatKey: string, log: (line: string) => void): void {
	const collector = new LateTurnCollector(chatKey, since => agentCards.open(chatKey, since));
	// A session let go of in the middle of such a turn never says it ended: the chat would look busy for good.
	let gone = false;
	const dispose = session.dispose.bind(session);
	session.dispose = () => {
		if (!gone && collector.running) {
			lateTurnsRunning--;
			lateTurnChats.delete(chatKey);
			agentCards.close(chatKey, Date.now());
			busySessionsChanged.fire();
			notifyAgentStatus();
		}
		gone = true;
		dispose();
	};
	session.subscribe(event => {
		if (gone) {
			return;
		}
		const wasRunning = collector.running;
		const turn = collector.accept(event as LateTurnEvent, sessionsInChatTurn.has(session));
		if (collector.running !== wasRunning) {
			lateTurnsRunning += collector.running ? 1 : -1;
			if (collector.running) {
				lateTurnChats.set(chatKey, collector.activity);
			} else {
				lateTurnChats.delete(chatKey);
			}
			busySessionsChanged.fire();
		}
		if (collector.running || wasRunning) {
			if (collector.running) {
				lateTurnChats.set(chatKey, collector.activity);
			}
			notifyAgentStatus();
		}
		if (turn !== undefined) {
			agentCards.close(chatKey, Date.now());
			void vscode.commands.executeCommand(LATE_TURN_COMMAND, chatKey, turn.request, turn.answer)
				.then(undefined, error => log(`a late turn could not be shown: ${error}`));
		}
	});
}

/**
 * The plan and the jobs of one chat, for as long as its session lives. A turn's own listener is not
 * enough: a job usually ends after its turn did, and pi's notice about it (and the turn it starts)
 * would reach nobody.
 */
function watchAgentWork(session: PiSession, chatKey = ''): void {
	const commands = new Map<string, unknown>();
	session.subscribe(event => {
		if (event.type === 'tool_execution_start' && typeof event.toolCallId === 'string') {
			commands.set(event.toolCallId, event.args);
			return;
		}
		if (event.type === 'message_end') {
			const ended = gentleJobEndedBy(event.message);
			if (ended !== undefined) {
				const completion = backgroundCompletionOf(event.message);
				const outcome: JobOutcome = ended.outcome === 'failed' ? 'failed' : ended.outcome === 'stopped' ? 'stopped' : 'finished';
				const closed = backgroundJobs.complete({
					id: ended.key,
					outcome,
					...(completion?.tail === undefined ? {} : { tail: completion.tail }),
				}, Date.now(), chatKey);
				if (closed !== undefined) {
					rememberEndedJob(chatKey, closed);
				}
				notifyAgentStatus();
				return;
			}
			// The older `background` tool finishes in a message of its own, without gentle-pi's details.
			const completion = backgroundCompletionOf(event.message);
			if (completion !== undefined) {
				const closed = backgroundJobs.complete({
					...(completion.id === undefined ? {} : { id: completion.id }),
					...(completion.label === undefined ? {} : { label: completion.label }),
					...(completion.command === undefined ? {} : { command: completion.command }),
					outcome: completionOutcome(completion),
					...(completion.tail === undefined ? {} : { tail: completion.tail }),
				}, Date.now(), chatKey);
				if (closed !== undefined) {
					rememberEndedJob(chatKey, closed);
				}
				notifyAgentStatus();
			}
			return;
		}
		if (event.type !== 'tool_execution_end' || typeof event.toolCallId !== 'string') {
			return;
		}
		const args = event.args ?? commands.get(event.toolCallId);
		commands.delete(event.toolCallId);
		if (event.isError === true) {
			return;
		}
		// The agent's own task list: every call answers with the whole list.
		if (event.toolName === TODO_TOOL_NAME) {
			const list = todoFromResult(event.result);
			if (list !== undefined) {
				agentTodos.set(list, Date.now(), chatKey);
				recordPlanSteps(session.sessionId, list);
				notifyAgentStatus();
			}
			return;
		}
		// A job of gentle-pi's: its result says whether it now runs or has ended.
		const job = gentleJobOfToolResult(event.toolName, event.result);
		if (job !== undefined) {
			if (job.running) {
				const command = backgroundCallOf(args).command;
				backgroundJobs.start({
					jobNumber: job.key,
					...(job.label === undefined ? {} : { label: job.label }),
					...(command === undefined ? {} : { command }),
					...(job.outputPath === undefined ? {} : { outputPath: job.outputPath }),
				}, Date.now(), chatKey);
				notifyJobsChanged();
			} else {
				const outcome: JobOutcome = job.outcome === 'failed' ? 'failed' : job.outcome === 'stopped' ? 'stopped' : 'finished';
				const closed = backgroundJobs.complete({ id: job.key, outcome }, Date.now(), chatKey);
				if (closed !== undefined) {
					rememberEndedJob(chatKey, closed);
				}
			}
			notifyAgentStatus();
			return;
		}
		// The older `background` tool: its start is a sentence that names the job.
		if (event.toolName === BACKGROUND_TOOL) {
			const start = backgroundJobStartOf(backgroundResultOf(event.result));
			if (start !== undefined) {
				const call = backgroundCallOf(args);
				const label = call.label ?? start.label;
				backgroundJobs.start({
					jobNumber: start.jobNumber,
					...(label === undefined ? {} : { label }),
					...(call.command === undefined ? {} : { command: call.command }),
					...(start.outputPath === undefined ? {} : { outputPath: start.outputPath }),
				}, Date.now(), chatKey);
				notifyJobsChanged();
				notifyAgentStatus();
			}
		}
	});
}

/** The arguments of the tool calls that have started and not ended yet, by call id: pi's end event does not repeat them. */
const toolCallArgs = new Map<string, unknown>();
/** How many chats have a turn in flight (or waiting in their own queue) in this window. */
let runningTurns = 0;

/** Whether any chat of this window is answering now: an update must not pull pi out from under it. */
export function chatIsAnswering(): boolean {
	return runningTurns > 0 || lateTurnsRunning > 0;
}

/**
 * The turns waiting for their slot, each with the way out: dropping one makes its request
 * return without ever running, at once — not when the running turn ends.
 */
interface WaitingTurn {
	readonly chat: string;
	drop(): void;
}
const waitingTurns = new Set<WaitingTurn>();

/**
 * The status push: what the pill is told, whenever any of its facts changed. The command
 * the core registers may be missing (an older editor carrying a newer connector), so the
 * push is told once and never again — the pill is a nicety, not something to retry.
 */
const notifyAgentStatus = (): void => {
	agentWorkChanged.fire();
	notifyBusySessions();
	void vscode.commands.executeCommand('picode.picodeAgentStatusChanged', currentAgentStatus())
		.then(() => undefined, () => undefined);
};

/**
 * The status command's answer, so the pill could also ask once (it never needs to): what
 * this window's agent is doing right now.
 */
export function currentAgentStatus(): AgentStatusPush {
	return {
		backgroundJobs: runningBackgroundJobs(),
		running: runningTurns > 0,
		...(agentActivity === undefined ? {} : { activity: agentActivity }),
		queued: waitingTurns.size,
		agents: activeAgents(),
		chats: chatTurnStatuses(),
	};
}

/**
 * Drops the turns of one chat waiting for their slot, or every chat's when none is named — the pill's "Cancel" for the queue. Returns how
 * many were waiting. Turns already running are not touched: the chat's own stop button is
 * what aborts the turn in flight.
 */
export function cancelQueuedTurns(chat?: string): number {
	const dropped = [...waitingTurns].filter(waiting => chat === undefined || waiting.chat === chat);
	for (const waiting of dropped) {
		waiting.drop();
		waitingTurns.delete(waiting);
	}
	notifyAgentStatus();
	return dropped.length;
}

/**
 * The background jobs still running, with how long each has run — the answer the
 * `picode.backgroundJobs` command gives the pill. An empty list is an honest "nothing
 * running", and is what a window with no live session answers too.
 */
export function runningBackgroundJobs(chat?: string): ReturnType<typeof backgroundJobRows> {
	return backgroundJobRows(backgroundJobs.list(chat), Date.now());
}

/** The background jobs that ended most recently, newest first: the Tasks block lists them as done. */
export function finishedBackgroundJobs(chat?: string): ReturnType<typeof finishedJobRows> {
	return finishedJobRows(backgroundJobs.finished(chat));
}

/**
 * The server names the live session actually connected — every server behind an `mcp__…`
 * tool pi exposed, whatever file (or pi extension or plugin) brought it in. `undefined`
 * when there is no live session to ask: no session, no discovery, no invented rows.
 */
export function liveSessionMcpServers(): readonly string[] | undefined {
	return sessionMcpProvider?.();
}

/** How many chats keep a live pi session at once, besides those still working; the rest reopen their transcript on their next message. */
const MAX_LIVE_CHATS = 6;

/** One chat's pi conversation: its session, the transcript it writes and what it was built against. */
interface ChatPi {
	readonly key: string;
	session?: PiSession;
	sessionManager?: ReturnType<OfficialSdk['SessionManager']['create']>;
	/** pi's runtime for this chat's folder: what resolves a model id into the model pi runs. */
	services?: PiServices;
	sessionFolder?: string;
	/** The project scope the session was built against, so a mode or folder change rebuilds it. */
	sessionScopeKey?: string;
	/** The profile the session was built against, so a runtime switch rebuilds it. */
	sessionAgentDir?: string;
	gentleReviewAvailable?: boolean;
	gentleReviewEnabled?: boolean;
	/** The MCP tool set the session was built with. */
	mcpSignature: string;
	/** The plugins the session was built with, and the slash names of their skills. */
	pluginsKey?: string;
	pluginSkills?: ReadonlyMap<string, PluginSkill>;
	/** The messages of this chat deciding whether its session is built again, one after another. */
	building?: Promise<void>;
	/** The chat already said that a change waits for its agents and commands. */
	changeWaits?: boolean;
	/** A skill was learned in this chat: its next message loads it. */
	skillLearned?: boolean;
	/** The disabled tools the session was built with, so a change rebuilds it. */
	disabledToolsKey: string;
	lastUsed: number;
	/** The request in flight in this chat: where its permission questions and extension prompts go. */
	readonly turn: TurnHolder;
	/** This chat's request in flight, which is where its editor MCP calls get their invocation token. */
	readonly toolToken: ToolTokenHolder;
	/** This chat's turns, one at a time (other chats run theirs at the same time). */
	turnChain: Promise<void>;
	/** This chat's turns started and not finished, the running one included. */
	turnsWaiting: number;
	/** This chat's messages being attended, from their arrival to their last word. */
	handling: number;
	/** The worktree this chat works in, on its own branch (`session-worktree.ts`); the window's folder otherwise. */
	worktree?: string;
	/** The chat already said which branch it works on. */
	worktreeAnnounced?: boolean;
	/** A message has arrived: preparation leaves this chat alone. */
	claimed?: boolean;
	/** A message has reached the session, so it is the conversation and not a spare. */
	answered?: boolean;
	/** The session being built before any message (`prepareSession`). */
	preparing?: Promise<void>;
	/** What pi found wrong while building the session, said with the next answer. */
	problems?: readonly SessionProblem[];
}

/** Set by the participant: the project a chat was started in, when it is not the window's first folder. */
let chatFolders: { bind(key: string, folder: string): void; of(key: string): string | undefined } | undefined;

/** The chat `key` (a new one, from "New session in…") works in the project `folder`. */
export function bindChatToFolder(key: string, folder: string): boolean {
	chatFolders?.bind(key, folder);
	return chatFolders !== undefined;
}

/** The project a chat was started in, if it was given one. */
export function folderOfChat(key: string): string | undefined {
	return chatFolders?.of(key);
}

/** Set by the participant: binds a chat to a worktree, and reads a chat's worktree. */
let chatWorktrees: { bind(key: string, folder: string, branch: string, name?: string): void; of(key: string): string | undefined } | undefined;

/**
 * The chat `key` (a new one, just opened by "New Session on a Branch…") works in `folder` on
 * `branch`. Its transcript is written at once, named after the branch, so the session is in the list
 * before its first message.
 */
export function bindChatToWorktree(key: string, folder: string, branch: string, name?: string): boolean {
	if (chatWorktrees === undefined) {
		return false;
	}
	chatWorktrees.bind(key, folder, branch, name);
	return true;
}

/** The worktree a live chat works in, if it has one. */
export function worktreeOfChat(key: string): string | undefined {
	return chatWorktrees?.of(key);
}

/** The chats whose "Worktree" box is ticked: their first message makes the worktree they work in. */
const chatsWantingWorktree = new Set<string>();

/** Ticks or clears a new chat's "Worktree" box. */
export function setChatWantsWorktree(key: string, on: boolean): void {
	if (on) {
		chatsWantingWorktree.add(key);
	} else {
		chatsWantingWorktree.delete(key);
	}
}

/** Whether a new chat's "Worktree" box is ticked. */
export function chatWantsWorktree(key: string): boolean {
	return chatsWantingWorktree.has(key);
}


/**
 * Restores a pending package update only when its own extensions failed to load. The snapshot lives in PiCode's profile
 * (`update-recovery`), so `profileDir` is the agent directory of an internal runtime.
 */
const recoveryHostStartedAt = Date.now() - process.uptime() * 1000;

async function settlePendingUpdateRecovery(profileDir: string, extensionErrors: readonly unknown[], log: (line: string) => void): Promise<boolean> {
	let affected: readonly { name: string }[] | undefined;
	try {
		const pending = await pendingNpmRecovery(profileDir);
		if (pending === undefined || !await recoveryReadyForHost(profileDir, 'npm', recoveryHostStartedAt) || !hasUpdatedExtensionError(extensionErrors, pending)) { return false; }
		affected = pending;
		await restoreNpmRecovery(profileDir);
		await rememberFailedVersions(profileDir, pending.filter(item => hasUpdatedExtensionError(extensionErrors, [item]))).catch(error => log(`update recovery: ${String(error)}`));
		const names = pending.map(item => item.name).join(', ');
		log(`update recovery: went back to the previous version of ${names}`);
		void vscode.window.showWarningMessage(vscode.l10n.t('We went back to the previous version of {0} because the new one didn\'t work with PiCode.', names));
		await vscode.commands.executeCommand('workbench.action.reloadWindow');
		return true;
	} catch (error) {
		log(`update recovery: could not settle a pending update (${String(error)})`);
		if (affected !== undefined) { void vscode.window.showWarningMessage(vscode.l10n.t('Package {0} could not be updated.', affected.map(item => item.name).join(', '))); }
		return affected !== undefined;
	}
}

/** Keep the snapshot through the first actual assistant response. */
async function settleFirstRecoveryResponse(profileDir: string, runtimeDir: string, message: unknown, cancelled: boolean, log: (line: string) => void): Promise<void> {
	try {
		const pending = await recoveryReadyForHost(profileDir, 'npm', recoveryHostStartedAt) ? await pendingNpmRecovery(profileDir) : undefined;
		const runtimePending = await recoveryReadyForHost(profileDir, 'runtime', recoveryHostStartedAt) && await pendingRuntimeRecovery(profileDir);
		const enginePending = await pendingEngineRecovery(profileDir);
		const action = classifyRecoveryResponse(message, pending ?? [], cancelled);
		const runtimeAction = runtimePending ? classifyRecoveryResponse(message, [{ name: 'pi', from: '', to: '' }], cancelled) : 'keep';
		const engineAction = enginePending ? classifyRecoveryResponse(message, [{ name: 'gentle-engram', from: '', to: '' }], cancelled) : 'keep';
		if (action === 'restore' && pending !== undefined) {
			await restoreNpmRecovery(profileDir);
			await rememberFailedVersions(profileDir, pending.filter(item => classifyRecoveryResponse(message, [item], cancelled) === 'restore')).catch(error => log(`update recovery: ${String(error)}`));
			const names = pending.map(item => item.name).join(', ');
			void vscode.window.showWarningMessage(vscode.l10n.t('We went back to the previous version of {0} because the new one didn\'t work with PiCode.', names));
			await vscode.commands.executeCommand('workbench.action.reloadWindow');
		} else if (runtimeAction === 'restore') {
			await restoreRuntimeRecovery(profileDir, runtimeDir);
			void vscode.window.showWarningMessage(vscode.l10n.t('We went back to the previous version of {0} because the new one didn\'t work with PiCode.', 'PiCode'));
			await vscode.commands.executeCommand('workbench.action.reloadWindow');
		} else if (engineAction === 'restore') {
			await restoreMemoryEngine(profileDir, log);
			await vscode.commands.executeCommand('workbench.action.reloadWindow');
		} else {
			if (action === 'confirm' && pending !== undefined) { await confirmNpmRecovery(profileDir); }
			if (runtimeAction === 'confirm') { await confirmRuntimeRecovery(profileDir); }
			if (engineAction === 'confirm') {
				const expected = await pendingEngineVersion(profileDir);
				const active = await activeMemoryVersion();
				// A newer engine (PiCode brought its own) settles it too: the updated one is no longer in use.
				if (expected !== undefined && active !== undefined && compareVersions(active, expected) >= 0) { await confirmEngineRecovery(profileDir); }
			}
		}
	} catch (error) {
		log(`update recovery: could not settle the first response (${String(error)})`);
	}
}

export function registerPiAgent(context: vscode.ExtensionContext, deps: AgentDeps): vscode.ChatParticipant {
	// Where plans go when the chat runs on a pi without PiCode's own profile: the editor's storage, never `~/.pi`.
	const plansFallbackRoot = context.globalStorageUri.fsPath;
	learnedCommands = new LearnedCommands(context.globalState, commandFingerprint);
	registerAgentCards(context);
	// The setup bridge needs to drop the live session when the profile's packages change:
	// what they load (agents, skills, commands) registers when pi's session is created.
	/** How many times the profile changed under us: what was built before the last one is out of date. */
	let resets = 0;
	sessionResetter = () => {
		resets++;
		for (const chat of chats.values()) {
			chat.session?.dispose();
			chat.session = undefined;
			chat.services = undefined;
		}
		warmServices = undefined;
		mcpHealth.clear();
		gentleAgents.clear(); backgroundJobs.clear(); commandRuns.clear(); notifyAgentStatus(); sessionChangedEmitter.fire();
	};
	sessionUsageProvider = () => {
		const sessionManager = active?.sessionManager;
		if (sessionManager === undefined) {
			return undefined;
		}
		try {
			// SAFETY: pi's own store — only `getEntries` is read, and its rows are walked by the
			// `type === 'message'` check below; the record view is this walk's shape, not the store's.
			const entries = (sessionManager as unknown as {
				getEntries?: () => ReadonlyArray<Record<string, unknown>>;
			}).getEntries?.() ?? [];
			return summariseSessionUsage(entries);
		} catch {
			return undefined;
		}
	};
	// pi is the panel's own participant, and its session has no vote channel: the chat's
	// footer reads this flag to keep the vote actions off pi's responses (see
	// `chatTitleActions.ts`). Set once for the window — the panel's chat is pi's.
	void vscode.commands.executeCommand('setContext', CHAT_ACTIVE_CONTEXT, true);
	chatServicesProvider = (cwd, agentDir) => {
		for (const services of [...[...chats.values()].map(chat => chat.services), warmServices]) {
			if (services !== undefined && path.resolve(services.cwd) === path.resolve(cwd) && (agentDir === undefined || path.resolve(services.agentDir) === path.resolve(agentDir))) {
				return services;
			}
		}
		return undefined;
	};
	sessionCommandsProvider = () => {
		const session = active?.session;
		const sessionFolder = active?.sessionFolder;
		if (session === undefined || sessionFolder === undefined) {
			return undefined;
		}
		// The key is the session's identity: a rebuilt session reads again instead of
		// serving another session's registry.
		return { key: `${sessionFolder}\u0000${session.sessionId}`, commands: chatSlashCommandsOf(session, EDITOR_COMMANDS, name => isListedCommand(name, active?.gentleReviewAvailable === true)) };
	};
	sessionMcpProvider = () => {
		const session = active?.session;
		if (session === undefined || typeof session.getAllTools !== 'function') {
			return undefined;
		}
		try {
			const names = new Set<string>();
			for (const tool of session.getAllTools() ?? []) {
				const server = mcpServerNameOfTool(String(tool?.name ?? ''));
				if (server !== undefined) {
					names.add(server);
				}
			}
			return [...names].toSorted((a, b) => a.localeCompare(b));
		} catch {
			// A session that cannot answer its tools is "no discovery", not an error to surface.
			return undefined;
		}
	};
	/**
	 * One pi conversation per chat of the editor, keyed by the chat's own resource.
	 *
	 * Each chat the owner opens is its own conversation: its own pi session, its own transcript and
	 * its own row in Sessions. With one session per window, a new chat kept writing into the previous
	 * conversation — the agent remembered what the screen did not show, and other sessions saw a single
	 * session however many chats were open. What a chat holds survives a rebuild: the transcript is in
	 * the manager, not in the session.
	 */
	const chats = new Map<string, ChatPi>();
	/** Chats another app started through the local agent bridge, by chat resource, until their session exists. */
	const taskBindings = new Map<string, TaskMark & { readonly title: string }>();
	// The local agent bridge (`src/vs/code/electron-main/picodeAgentBridge.ts`): the window binds a task
	// to the chat it creates, then asks when pi has the assignment, or looks a task up after a crash.
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.bindTask', (resource: unknown, binding: unknown) => {
		const value = binding as Partial<TaskMark & { title: string }> | undefined;
		if (typeof resource !== 'string' || typeof value?.taskId !== 'string' || typeof value.promptHash !== 'string') {
			return false;
		}
		taskBindings.set(resource, { taskId: value.taskId, promptHash: value.promptHash, title: typeof value.title === 'string' ? value.title : value.taskId });
		// A chat that never got its first message (the window gave up) does not keep its binding.
		setTimeout(() => taskBindings.delete(resource), 15 * 60_000).unref?.();
		return true;
	}));
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.sessionFor', async (resource: unknown, waitMs: unknown) => {
		if (typeof resource !== 'string') {
			return { received: false };
		}
		const deadline = Date.now() + (typeof waitMs === 'number' && waitMs > 0 ? Math.min(waitMs, 600_000) : 60_000);
		for (; ;) {
			const manager = chats.get(resource)?.sessionManager;
			if (manager !== undefined) {
				const entries = manager.getEntries() as readonly SessionEntryLike[];
				const mark = entries.find(entry => entry.type === 'custom' && entry.customType === TASK_ENTRY_TYPE)?.data as TaskMark | undefined;
				if (mark !== undefined && taskStatus(entries, mark).received) {
					return { sessionId: manager.getSessionId(), received: true };
				}
			}
			if (Date.now() >= deadline) {
				return { sessionId: manager?.getSessionId(), received: false };
			}
			await new Promise(resolve => setTimeout(resolve, 200));
		}
	}));
	// A new chat and its row in the sessions list have different resources; this is how the list's
	// side of the window learns they are the same conversation.
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.conversationOf', (resource: unknown) => typeof resource === 'string' ? chatSessionIds.get(resource) : undefined));
	// The transcripts chats of this window hold open right now. The phone bridge never writes to one
	// of them (pi appends without locking, so two writers would tangle the file).
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.heldTranscripts', (): string[] => [...chats.values()]
		.map(chat => chat.sessionManager?.getSessionFile())
		.filter((file): file is string => typeof file === 'string' && file.length > 0)));
	// Tasks and agents of each chat open in this window, keyed by its transcript (the phone bridge
	// matches a phone session to the same transcript and shows only that conversation's board).
	const finishedAgentTranscripts = new Map<string, string>();
	const mobileAgentTranscript = (id: string): string | undefined => {
		if (!isTaskId(id)) {
			return undefined;
		}
		const live = transcriptOfTask(gentleAgents.record(id));
		if (live !== undefined && isAgentTaskRunning(live.status)) {
			return transcriptText(live);
		}
		const cached = finishedAgentTranscripts.get(id);
		if (cached !== undefined) {
			return cached;
		}
		let text = live === undefined ? undefined : transcriptText(live);
		try {
			const stored = transcriptOfTaskJson(fs.readFileSync(path.join(internalProfileDir(deps.distributionRoot), 'gentle-agents', 'tasks', `${id}.json`), 'utf8'));
			const storedText = stored === undefined ? undefined : transcriptText(stored);
			if (storedText !== undefined && storedText.length > 0) {
				text = storedText;
			}
		} catch {
			// The task ended and its record is not on disk: what gentle last published is all there is.
		}
		if (text !== undefined && text.length > 0) {
			if (finishedAgentTranscripts.size >= 100) {
				finishedAgentTranscripts.clear();
			}
			finishedAgentTranscripts.set(id, text);
		}
		return text;
	};
	const withAgentTranscript = (rows: ReturnType<typeof taskBoardData>['running']): unknown[] => rows.map(row => {
		if (row.kind !== 'agent' || row.agentId === undefined) {
			return row;
		}
		const transcript = mobileAgentTranscript(row.agentId);
		return transcript === undefined || transcript.length === 0 ? row : { ...row, transcript };
	});
	context.subscriptions.push(vscode.commands.registerCommand('picode.tasks.byTranscript', () => {
		const deps = {
			runningJobs: runningBackgroundJobs,
			finishedJobs: finishedBackgroundJobs,
			agents: (chat?: string) => gentleAgents.current(chat),
			chats: answeringChatRows,
			todos: currentTodos,
		};
		const boards: Record<string, unknown> = {};
		const seen = new Set<string>();
		for (const chat of chats.values()) {
			const file = chat.sessionManager?.getSessionFile() ?? transcriptOf(chat.key);
			if (file === undefined) {
				continue;
			}
			const key = transcriptKeyOf(file);
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			const board = taskBoardData(deps, chat.key);
			boards[key] = { running: withAgentTranscript(board.running), finished: withAgentTranscript(board.finished) };
		}
		return boards;
	}));
	context.subscriptions.push(registerGoalMode(context.workspaceState, key => chats.get(key)?.sessionManager?.getSessionFile() ?? transcriptOf(key), chatKey => {
		const chat = chats.get(chatKey);
		void chat?.session?.abort().catch(() => undefined);
		chat?.turn.recovery?.stop();
	}));
	// Plan mode toggled from the phone on a conversation a chat of this window owns: the editor's
	// plan-mode extension reads this chat's state on the next turn and tool call.
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.setPlanModeByTranscript', (file: unknown, on: unknown): boolean => {
		if (typeof file !== 'string' || file.length === 0 || typeof on !== 'boolean') {
			return false;
		}
		const wanted = transcriptKeyOf(file);
		for (const chat of chats.values()) {
			const bound = chat.sessionManager?.getSessionFile() ?? transcriptOf(chat.key);
			if (bound === undefined || transcriptKeyOf(bound) !== wanted) {
				continue;
			}
			setPlanning(chat.key, on);
			return true;
		}
		return false;
	}));
	const chatOfTranscript = (file: unknown): ChatPi | undefined => {
		if (typeof file !== 'string' || file.length === 0) {
			return undefined;
		}
		const wanted = transcriptKeyOf(file);
		return [...chats.values()].find(chat => {
			const bound = chat.sessionManager?.getSessionFile();
			return bound !== undefined && transcriptKeyOf(bound) === wanted;
		});
	};
	// The chat of this window a conversation of the list is open in, if any: its row goes back to it,
	// with its answer, tasks and agents as they are, instead of reading the file again. One the phone
	// is writing is followed from the file.
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.chatOfConversation', async (id: unknown): Promise<string | undefined> => {
		const chat = [...chats.values()]
			.filter(candidate => candidate.sessionManager !== undefined && candidate.sessionManager.getSessionId() === id)
			.toSorted((a, b) => b.lastUsed - a.lastUsed)[0];
		const file = chat?.sessionManager?.getSessionFile();
		return file !== undefined && await isPhoneOwned(file) ? undefined : chat?.key;
	}));
	// A rename from the phone of a conversation a chat of this window owns. The chat's own session
	// writes it, as `/name` does. `undefined`: that conversation is not in this window.
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.renameByTranscript', async (file: unknown, name: unknown): Promise<boolean | undefined> => {
		const chat = chatOfTranscript(file);
		if (chat?.sessionManager === undefined || typeof name !== 'string' || name.trim().length === 0) {
			return undefined;
		}
		if (chat.session?.setSessionName !== undefined) {
			chat.session.setSessionName(name);
		} else {
			chat.sessionManager.appendSessionInfo(name); // the chat is open but its session is not loaded
		}
		// A title given in Sessions wins over the conversation's own name there, so it follows the rename.
		const id = chat.sessionManager.getSessionId();
		if (titleOfSession(id) !== undefined) {
			await updateSessionGitStore(store => withTitle(store, id, name));
		}
		return true;
	}));
	// The usage the phone shows for a conversation a chat of this window owns.
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.statsByTranscript', (file: unknown): PiSessionStats | undefined => chatOfTranscript(file)?.session?.getSessionStats?.()));
	// A message the phone typed into a conversation a chat of this window owns: it goes into that
	// chat as if the person had typed it, and the phone sees the answer through its transcript mirror.
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.sendToChatByTranscript', async (file: unknown, message: unknown): Promise<boolean> => {
		if (typeof file !== 'string' || file.length === 0 || typeof message !== 'string' || message.trim().length === 0) {
			return false;
		}
		const wanted = transcriptKeyOf(file);
		for (const chat of chats.values()) {
			const bound = chat.sessionManager?.getSessionFile() ?? transcriptOf(chat.key);
			if (bound === undefined || transcriptKeyOf(bound) !== wanted) {
				continue;
			}
			try {
				if (await vscode.commands.executeCommand<boolean>('picode.chat.sendMessage', chat.key, message) === true) {
					return true;
				}
			} catch {
				// that chat could not take it; another window may
			}
		}
		return false;
	}));
	context.subscriptions.push(vscode.commands.registerCommand('picode.agent.findTaskSession', (_folder: unknown, taskId: unknown, promptHash: unknown) => {
		const agentDir = chatAgentDir(deps.distributionRoot);
		if (agentDir === undefined || typeof taskId !== 'string' || typeof promptHash !== 'string') {
			return undefined;
		}
		const sessionsDir = path.join(agentDir, 'sessions');
		const files = windowSessionsReport(sessionsDir, sessionWindow()).files;
		return findTaskSession(files, { taskId, promptHash }, file => {
			try {
				return fs.readFileSync(file, 'utf8');
			} catch {
				return undefined;
			}
		});
	}));
	context.subscriptions.push(vscode.commands.registerCommand('picode.chat.commandArguments', async (chatKey: unknown, command: unknown, prefix: unknown) => {
		if (typeof chatKey !== 'string' || typeof command !== 'string' || typeof prefix !== 'string' || prefix.length > 4096) {
			return [];
		}
		const chat = chats.get(chatKey);
		const session = chat?.session;
		if (!session) { return []; }
		const runtime = chat?.services?.modelRuntime;
		if (runtime && command === 'model') {
			const needle = prefix.trim().toLowerCase();
			return runtime.getModels().filter(model => runtime.hasConfiguredAuth(model.provider) && `${model.provider}/${model.id}`.toLowerCase().includes(needle)).slice(0, 100).map(model => ({ value: `${model.provider}/${model.id}`, label: model.name ?? model.id, description: model.provider }));
		}
		if (runtime && (command === 'login' || command === 'logout')) {
			const needle = prefix.trim().toLowerCase();
			return runtime.getProviders().filter(provider => `${provider.id} ${provider.name}`.toLowerCase().includes(needle)).slice(0, 100).map(provider => ({ value: provider.id, label: provider.name, description: provider.id }));
		}
		const results = await piArgumentCompletionsOf(session, command, prefix);
		return chats.get(chatKey)?.session === session ? results : [];
	}));
	/** The chat that spoke last: what the status view, the slash list and the MCP list read. */
	let active: ChatPi | undefined;
	const transcriptOf = (key: string): string | undefined => context.workspaceState.get<Record<string, string>>(CHAT_TRANSCRIPTS_KEY)?.[key];
	/** Which worktree each chat works in, so a chat the editor restores stays on its branch. */
	const WORKTREES_KEY = 'picode.chatWorktrees';
	const rememberWorktree = (key: string, folder: string): void => {
		const known = context.workspaceState.get<Record<string, string>>(WORKTREES_KEY) ?? {};
		if (known[key] !== folder) {
			void context.workspaceState.update(WORKTREES_KEY, { ...known, [key]: folder });
		}
	};
	/** Which project each chat was started in, so a chat the editor restores stays in it. */
	const FOLDERS_KEY = 'picode.chatFolders';
	const conversationFolders = new Map<string, string | undefined>();
	chatFolders = {
		bind: (key, folder) => {
			const known = context.workspaceState.get<Record<string, string>>(FOLDERS_KEY) ?? {};
			void context.workspaceState.update(FOLDERS_KEY, { ...known, [key]: folder });
		},
		of: key => {
			const chosen = context.workspaceState.get<Record<string, string>>(FOLDERS_KEY)?.[key];
			if (chosen !== undefined || !key.startsWith('pi:')) {
				return chosen;
			}
			// A conversation opened from the list goes on in the project it ran in, which its first line says.
			const file = transcriptOf(key);
			if (file !== undefined && !conversationFolders.has(key)) {
				const ranIn = transcriptFolder(file);
				conversationFolders.set(key, ranIn === undefined ? undefined : projectFolderOf(ranIn, resolveProjectScope().folders, projectOfSession(key.split('/').pop() ?? '')));
			}
			return conversationFolders.get(key);
		},
	};
	const rememberTranscript = (key: string, file: string | undefined): void => rememberChatTranscript(context.workspaceState, key, file);
	chatWorktrees = {
		bind: (key, folder, branch, name) => {
			let chat = chats.get(key);
			if (chat === undefined) {
				chat = { key, mcpSignature: '', disabledToolsKey: '', lastUsed: Date.now(), turn: { chatKey: key }, toolToken: {}, turnChain: Promise.resolve(), turnsWaiting: 0, handling: 0 };
				chats.set(key, chat);
			}
			chat.worktree = folder;
			chat.worktreeAnnounced = false;
			rememberWorktree(key, folder);
			// The transcript now, under the window's project like every conversation, named after the
			// branch: the first message opens it and the first prompt names the row.
			const agentDir = chatAgentDir(deps.distributionRoot);
			if (agentDir === undefined || transcriptOf(key) !== undefined) {
				return;
			}
			const scope = resolveProjectScope();
			const picked = resolveSessionCwd(scope.folders, os.homedir());
			try {
				const written = writeNamedTranscript(path.join(agentDir, 'sessions', scope.area?.slug ?? piProjectSlug(picked.cwd)), folder, name ?? branch);
				rememberTranscript(key, written.file);
				noteTurnBranch(written.id, folder, picked.cwd);
			} catch (error) {
				deps.log(`the transcript of a session on ${branch} could not be written: ${error instanceof Error ? error.message : String(error)}`);
			}
		},
		of: key => chats.get(key)?.worktree ?? context.workspaceState.get<Record<string, string>>(WORKTREES_KEY)?.[key],
	};
	/** The chat a request belongs to, made on its first message. */
	const chatOfKey = (key: string): ChatPi => {
		let chat = chats.get(key);
		if (chat === undefined) {
			chat = { key, mcpSignature: '', disabledToolsKey: '', lastUsed: 0, turn: { chatKey: key }, toolToken: {}, turnChain: Promise.resolve(), turnsWaiting: 0, handling: 0 };
			// A conversation reopened from the list (`pi:/<id>`) goes on in the copy it ran in, as its row says.
			const kept = context.workspaceState.get<Record<string, string>>(WORKTREES_KEY)?.[key]
				?? (key.startsWith('pi:') ? worktreeOfSession(key.split('/').pop() ?? '') : undefined);
			if (kept !== undefined) {
				chat.worktree = kept;
				chat.worktreeAnnounced = true;
			}
			chats.set(key, chat);
		}
		return chat;
	};
	const chatFor = (request: vscode.ChatRequest): ChatPi => {
		// SAFETY: `sessionResource` is the proposed chatParticipantPrivate field this manifest enables;
		// an editor without it gives one key for every chat, which is the old one-per-window behaviour.
		const key = (request as { sessionResource?: vscode.Uri }).sessionResource?.toString() ?? 'window';
		const chat = chatOfKey(key);
		chat.lastUsed = Date.now();
		active = chat;
		return chat;
	};
	/**
	 * The chat the person is looking at (its resource, from the core), or the one that spoke last.
	 * An explicit key that has no live chat yet (a session just opened, nothing sent) is not the
	 * previous chat: answering with `active` would show another session's context, model and usage.
	 */
	const chatOf = (key: unknown): ChatPi | undefined => typeof key === 'string' && key.length > 0 ? chats.get(key) : active;
	let lastContext: { readonly signature: string; readonly breakdown: IContextBreakdown } | undefined;
	// pi 1.6 models such as GPT-6.2 refuse some levels, and pi quietly moves a refused choice to the
	// nearest one it accepts: the chat's picker greys out what this model cannot do instead.
	thinkingLevelsProvider = key => {
		const session = chatOf(key)?.session;
		const levels = session?.getAvailableThinkingLevels?.();
		if (session === undefined || levels === undefined || levels.length === 0) {
			return undefined;
		}
		return { levels: [...levels], model: session.model?.name };
	};
	sessionContextProvider = key => {
		const session = chatOf(key)?.session;
		if (session === undefined) {
			return undefined;
		}
		try {
			const usage = session.getContextUsage?.();
			if (usage === undefined || usage.contextWindow <= 0) {
				return undefined;
			}
			const tools = session.getAllTools?.() ?? [];
			const systemPrompt = session.systemPrompt ?? '';
			// Status asks every few seconds: nothing that counts moved, the last answer stands.
			const reserveTokens = session.settingsManager?.getCompactionSettings?.(session.model)?.reserveTokens ?? DEFAULT_COMPACTION_RESERVE;
			const signature = `${session.sessionId}|${usage.tokens}|${usage.contextWindow}|${reserveTokens}|${systemPrompt.length}|${tools.length}|${session.messages?.length ?? 0}`;
			if (lastContext?.signature === signature) {
				return lastContext.breakdown;
			}
			const breakdown = contextBreakdown({
				systemPrompt,
				messages: session.messages ?? [],
				tools: tools.map(tool => ({ name: String(tool.name), description: tool.description, parameters: tool.parameters })),
				...(typeof session.getActiveToolNames === 'function' ? { activeToolNames: session.getActiveToolNames() } : {}),
				...roomInUse(usage.contextWindow, reserveTokens, summarizeLimit(vscode.workspace.getConfiguration().get(SUMMARIZE_AT_SETTING))),
				usedTokens: usage.tokens,
			});
			lastContext = { signature, breakdown };
			return breakdown;
		} catch {
			// A session that cannot answer leaves the block with its plain meter.
			return undefined;
		}
	};
	sessionCompactor = async key => {
		const session = chatOf(key)?.session;
		if (session === undefined || typeof session.compact !== 'function') {
			return 'unavailable';
		}
		if (session.isStreaming) {
			return 'busy';
		}
		await session.compact();
		sessionChangedEmitter.fire();
		return 'done';
	};
	/** Drops the live sessions of the chats unused longest, keeping their transcripts for later. */
	/**
	 * What the first message would otherwise load while the owner waits: pi itself and every
	 * extension of the profile. No session is made, so nothing starts, connects or is written.
	 */
	let warmServices: PiServices | undefined;
	const warmup = createWarmup(async waitedFor => {
		const profile = internalProfileDir(deps.distributionRoot);
		// An update that has to be rolled back is settled by the first message, before pi loads.
		if (readRuntimeMode() === 'internal' && ['update-recovery', 'runtime-recovery'].some(name => fs.existsSync(path.join(profile, name)))) {
			return;
		}
		const started = performance.now();
		const cwd = resolveSessionCwd(resolveProjectScope().folders, os.homedir()).cwd;
		const agentDir = chatAgentDir(deps.distributionRoot);
		const runtimeRoot = piRuntimeRoot(deps.distributionRoot);
		await ensureProfilePackages({ profileDir: profile, runtimeRoot, npmCli: locateNpmCli(), log: deps.log });
		const gentle = prepareProfileForPi(runtimeRoot, agentDir, deps.log);
		const entry = sdkEntryCandidates(deps.distributionRoot).find(candidate => fs.existsSync(candidate));
		const generation = resets;
		let extensions: readonly string[] = [];
		if (entry !== undefined && agentDir !== undefined) {
			setStartupState('pi', 'starting');
			setStartupState('gentle', 'starting');
			extensions = await preloadElsewhere(path.join(context.extensionPath, 'out', 'agent-preload-worker.js'), { entry, agentDir, cwd, projectTrusted: isFolderTrusted(cwd) }, waitedFor);
		}
		recordTiming('agent: loaded in a process apart', performance.now() - started);
		const loaded = await loadSdk(deps.distributionRoot, deps.log);
		if (!loaded) {
			setStartupState('pi', 'failed');
			setStartupState('gentle', 'failed');
			return;
		}
		pinAgentDir(agentDir);
		if (entry !== undefined && generation === resets) {
			await loadOneByOne(entry, extensions, cwd, waitedFor);
		}
		const built = await trackStartup(['pi', 'gentle'], () => loaded.sdk.createAgentSessionServices({
			cwd,
			...(agentDir === undefined ? {} : { agentDir }),
			...settingsForFolder(loaded.sdk, cwd, agentDir),
			resourceLoaderOptions: {
				...(gentle.omitUnmanaged ? { extensionsOverride: withoutGentleAi } : {}),
				extensionFactories: [...loaded.builtins],
				packageCommandOutput: 'capture',
			},
		}));
		warmServices = generation === resets ? built : undefined;
		recordTiming('agent: prepared in advance', performance.now() - started);
		sessionChangedEmitter.fire();
	}, deps.log);
	context.subscriptions.push(warmup);
	// After the window has painted: loading pi holds this process's only thread.
	warmup.schedule(WARMUP_DELAY_MS);

	// The editor's installed plugins (docs/PLUGINS.md), as last read. They reach the agent the
	// editor runs, never the one installed on the computer.
	let plugins = NO_PLUGINS;
	const refreshPlugins = async (): Promise<void> => {
		try {
			plugins = readPlugins(await vscode.commands.executeCommand(PLUGINS_LIST_COMMAND), readGoogleClient(internalProfileDir(deps.distributionRoot)), readAppClients(internalProfileDir(deps.distributionRoot)));
		} catch (error) {
			deps.log(`plugins: the list could not be read: ${error instanceof Error ? error.message : String(error)}`);
		}
	};
	void refreshPlugins();

	/** What the chat's session has to be built from right now, and whether the one it has is stale. */
	const sessionPlan = (chat: ChatPi, scope: ReturnType<typeof resolveProjectScope>, picked: ReturnType<typeof resolveSessionCwd>, cwd: string, settings: ReturnType<typeof readPiChatSettings>) => {
		const signature = currentEditorToolsSignature();
		// The profile is resolved PER REQUEST, not once at activation: the runtime can be
		// switched while the window is open, and a session built against the previous
		// profile would answer from credentials it does not have ("No API key found").
		const agentDir = chatAgentDir(deps.distributionRoot);
		// Rebuilt when the project scope changes — the working directory, the project
		// mode, or the area identity the session files under — when the editor's MCP
		// servers do, and when the chosen pi's profile changes, which is the same
		// conversation pointed at a different pi.
		const scopeKey = `${scope.mode}\u0000${cwd}\u0000${scope.folders.join('\u0000')}\u0000${scope.area?.slug ?? ''}`;
		const scopeChanged = chat.sessionScopeKey !== scopeKey;
		const profileChanged = chat.sessionAgentDir !== agentDir;
		const reviewEnabled = agentDir !== undefined && vscode.workspace.getConfiguration().get<boolean>(GENTLE_REVIEW_SETTING) === true;
		const sessionPlugins = agentDir === undefined ? NO_PLUGINS : plugins;
		// The disabled tools reshape the session like the MCP tools do: changing them rebuilds.
		// Building again ends what the session has out, so a change of projects, connectors, plugins or
		// skills waits until the chat's agents and commands are done. Only a choice about what the agent
		// may do (its profile, the tools turned off, the review) is followed at once.
		const changed = chat.session !== undefined && (chat.skillLearned === true || scopeChanged || signature !== chat.mcpSignature
			|| (chat.pluginsKey ?? pluginsSignature(NO_PLUGINS)) !== pluginsSignature(sessionPlugins));
		const waits = changed && chat.sessionFolder === cwd && hasWorkOut(chat);
		const stale = chat.session === undefined || profileChanged
			|| chat.disabledToolsKey !== settings.disabledTools.join('\u0000') || chat.gentleReviewEnabled !== reviewEnabled
			|| (changed && !waits);
		return { sessionPlugins, scope, picked, cwd, settings, signature, agentDir, scopeKey, scopeChanged, profileChanged, reviewEnabled, stale, waits: waits && !stale };
	};

	/** Builds the chat's session and starts its extensions. `false`: the agent was rolled back instead. */
	const buildSession = async (chat: ChatPi, loaded: PiSdkWithBuiltins, plan: ReturnType<typeof sessionPlan>, selected: ReturnType<typeof modelRefOf>): Promise<boolean> => {
		const { scope, picked, cwd, settings, signature, agentDir, scopeKey, scopeChanged, profileChanged, reviewEnabled, sessionPlugins } = plan;
		for (const line of sessionPlugins.skipped) {
			deps.log(`plugins: ${line}`);
		}
		chat.disabledToolsKey = settings.disabledTools.join('\u0000');
		chat.skillLearned = false;
		chat.changeWaits = false;
		chat.session?.dispose();
		// The profile is pinned in the environment *before* anything pi loads can resolve it. pi's built-in
		// extensions load beside the permission gate, exactly as pi's own CLI builds a session
		// (`dist/main.js:451`: built-ins first, the caller's after): pi takes its built-in map **from
		// the factories the caller passes** (`resource-loader.js:246`), so the earlier list of only the
		// permission gate left the session with no `builtin:mcp`, no `/mcp` command, and no connector for
		// the profile's MCP servers — the "MCP connector: MISSING" warning came from exactly that. What
		// is enabled stays pi's own default — every built-in unless the profile's `extensions` setting
		// excludes it (`package-manager.js:738`) — so the owner's `pi config` choices, including
		// `-builtin:mcp`, keep deciding, and this editor takes no position that would go stale. This
		// reverses one half of the 0.9.9.2 measurement: pi's MCP extension is wanted again,
		// because the profile's servers (the nan provider's) must connect. The editor's own MCP servers
		// keep flowing as `customTools` below, so the chat's tools are untouched; a server declared both
		// in the profile and bridged from the editor would run twice — the pre-0992 overlap — and is
		// the owner's to reconcile in the profile, not something this editor decides.
		// Before pi loads anything: the profile's declared-but-missing packages are installed here
		// (hidden, one run for the whole list) so pi's loader finds every declaration on disk and
		// never installs one itself — its per-package installs each flashed a console window.
		const runtimeRoot = piRuntimeRoot(deps.distributionRoot);
		await ensureProfilePackages({ profileDir: internalProfileDir(deps.distributionRoot), runtimeRoot, npmCli: locateNpmCli(), log: deps.log });
		const gentle = prepareProfileForPi(runtimeRoot, agentDir, deps.log);
		chat.gentleReviewAvailable = reviewEnabled && gentle.reviewPrepared;
		const omitUnmanagedGentle = gentle.omitUnmanaged;
		pinAgentDir(agentDir);
		chat.services = await trackStartup(['pi', 'gentle'], () => loaded.sdk.createAgentSessionServices({
			cwd,
			...(agentDir === undefined ? {} : { agentDir }),
			...settingsForFolder(loaded.sdk, cwd, agentDir),
			resourceLoaderOptions: {
				// The owner's instructions and the project's, both and in that order: pi on its own
				// reads one file and the project's would shadow the owner's (docs/INSTRUCCIONES.md).
				// The agent installed on the computer keeps pi's own choice.
				...(agentDir === undefined ? {} : { appendSystemPrompt: appendSystemSources(agentDir, cwd) }),
				...(omitUnmanagedGentle ? {
					extensionsOverride: withoutGentleAi,
				} : {}),
				extensionFactories: [...loaded.builtins, pluginMcpExtension(sessionPlugins.servers, line => deps.log(`plugins: ${line}`)) as unknown as PiInlineExtension, permissionExtension(deps.log, chat.turn), usageHeadersExtension(), chatModelExtension(), recoveryExtension(chat.turn, deps.log), lightSummaryExtension({ model: chosenSummaryModel, summarize: loaded.sdk.compact as unknown as Summarize | undefined, log: deps.log }) as unknown as PiInlineExtension, chatGoalExtension(chat.key, chat.turn, deps.log), chatRiskExtension(chat, deps.log), helperVisionExtension(image => describeImage(chat.services, image, deps.log, { record: helperUsage(chat, 'vision', 'Images', deps.log) })) as unknown as PiInlineExtension, agentProfilesExtension(chat.key, agentDir) as unknown as PiInlineExtension, planModeExtension(chat.key, { plansDir: plansDirOf(agentDir, plansFallbackRoot), open: file => showChatPlan(chat.key, file), labels: planLabels() }) as unknown as PiInlineExtension, newSessionOfferExtension({ enabled: newSessionOffersEnabled, start: (_title, brief) => startSessionWithBrief(brief), labels: newSessionLabels() }) as unknown as PiInlineExtension, chatStyleExtension() as unknown as PiInlineExtension, signInExtension(signInHooks(async (title, options) => selectAnswerText(await askExtensionInChat(chat.turn, 'select', title, undefined, options, deps.log)))) as unknown as PiInlineExtension, askPermissionExtension({ ask: async (title, message, options) => selectAnswerText(await askExtensionInChat(chat.turn, 'select', title, message, options, deps.log)), labels: permissionLabels() }) as unknown as PiInlineExtension, instructionProposalExtension({ enabled: instructionProposalsEnabled, profileDir: () => agentDir, ask: async (title, options) => selectAnswerText(await askExtensionInChat(chat.turn, 'select', title, undefined, options, deps.log)), labels: instructionLabels() }) as unknown as PiInlineExtension, learnSkillExtension({ profileDir: () => agentDir, projectDir: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath, taken: () => chat.session === undefined ? [] : [...slashContextOf(chat.session).skills, ...slashContextOf(chat.session).extensionCommands, ...EDITOR_COMMANDS.map(command => command.name)], show: showSkillDraft, read: readSkillDraft, close: closeSkillDraft, ask: async (title, options) => selectAnswerText(await askExtensionInChat(chat.turn, 'select', title, undefined, options, deps.log)), saved: () => { chat.skillLearned = true; }, labels: skillLabels() }) as unknown as PiInlineExtension, reportChecksExtension({ enabled: () => vscode.workspace.getConfiguration().get<boolean>(REPORT_CHECKS_SETTING, true) }) as unknown as PiInlineExtension, imageGenerationExtension({ imagesDir: path.join(agentDir ?? plansFallbackRoot, 'images') }) as unknown as PiInlineExtension, agentProgressExtension((agents, source) => gentleAgents.publishProgress(agents, chat.key, source), source => gentleAgents.beginProgress(chat.key, source), source => gentleAgents.endProgress(chat.key, source)) as unknown as PiInlineExtension, ...(process.platform === 'win32' ? [computerExtension(chat.turn, deps.log)] : [])],
				// PiCode's own skills (`skills/`), next to the profile's; `out/` is one level down.
				additionalSkillPaths: [...bundledSkillPaths(path.join(__dirname, '..')), ...sessionPlugins.skillPaths],
				// The editor has no terminal for git or npm to write to or ask a password in: their
				// output is kept (a failure still carries its end) and they never wait on a prompt.
				packageCommandOutput: 'capture',
				onPackageProgress: event => {
					if (event.type === 'start' || event.type === 'error') {
						deps.log(`pi packages: ${event.action} ${event.source}${event.message ? ` (${event.message})` : ''}`);
					}
				},
			},
		}));
		if (chat.sessionManager === undefined || profileChanged || (scopeChanged && needsNewTranscript(chat, cwd))) {
			// pi's own session home: the per-project folder under the profile's `sessions/`,
			// the same shape `getDefaultSessionDirPath` builds (replicated by `piProjectSlug`,
			// which the Sessions listing matches against). In workspace mode the session is a
			// session of the **area**, so it files under the area's own slug instead of the
			// first folder's: filed under folder A's slug, every area conversation would read
			// — in the Sessions panel and on disk — as a session of folder A. The area slug
			// (see `workspace-area.ts`) is an identity no single path encodes, so the listing
			// can group it on its own. The override used to be the bare `sessions/` folder,
			// and pi files a custom session directory **directly in it** — no project folder —
			// so every conversation the chat saved landed where the listing never walks: the
			// owner's recent sessions were invisible in Sessions, and clicking a saved one
			// could only ever replay the CLI's older transcripts. Filing under the project
			// slug puts the chat's sessions where pi's own live, and the listing — and the
			// click that replays one — sees them.
			const sessionDir = agentDir === undefined ? undefined : path.join(agentDir, 'sessions', scope.area?.slug ?? piProjectSlug(picked.cwd));
			// A chat the editor restored after a reload goes on in its own transcript, when it is where
			// this scope files them or the chat still works in the same folder (a project was added or
			// removed meanwhile, which files new ones elsewhere); anything else starts a new one.
			const known = chat.sessionManager === undefined ? transcriptOf(chat.key) : undefined;
			// A saved conversation opened from Sessions (`pi:/<id>`) goes on in the transcript the
			// list resolved for it, wherever the list found it (another folder of the area, a
			// drive letter spelt otherwise): starting a new one there split the conversation in two.
			// `pi` is the sessions list's scheme (`PI_SESSION_SCHEME`, which imports this file).
			const savedConversation = chat.key.startsWith('pi:');
			const reopen = known !== undefined && sessionDir !== undefined && fs.existsSync(known)
				&& (savedConversation || goesOnInTranscript({ dir: path.dirname(known), cwd: transcriptFolder(known) }, { dir: sessionDir, cwd }));
			chat.sessionManager = reopen
				? loaded.sdk.SessionManager.open(known, path.dirname(known), cwd)
				: loaded.sdk.SessionManager.create(cwd, sessionDir);
			// A chat another app started (the local agent bridge) carries its task mark in
			// the session itself, before the assignment: pi writes the file only with the
			// first user message, so on disk the mark and the assignment arrive together.
			const task = reopen ? undefined : taskBindings.get(chat.key);
			if (task !== undefined) {
				taskBindings.delete(chat.key);
				chat.sessionManager.appendCustomEntry(TASK_ENTRY_TYPE, { taskId: task.taskId, promptHash: task.promptHash });
				const taskSessionId = chat.sessionManager.getSessionId();
				await updateSessionGitStore(store => withTitle(store, taskSessionId, task.title));
				// Test-only stop between the mark and the assignment, so the end-to-end test can
				// close PiCode exactly there (docs/ENTRADA-LOCAL.md). Never set outside that test.
				if (process.env['PICODE_AGENT_BRIDGE_TEST_HALT_TASK'] === task.taskId) {
					fs.writeFileSync(path.join(os.tmpdir(), `picode-bridge-halted-${task.taskId}`), taskSessionId);
					await new Promise<never>(() => { /* held until PiCode is closed */ });
				}
			} else if (!reopen && vscode.window.state.focused && !vscode.workspace.getConfiguration('picode.sessions').get<boolean>('autoName', true)) {
				// Only with the person in front: a scheduled message, or one from the quick entry box with
				// PiCode hidden, would wait forever for a name nobody is asked for on screen.
				const name = await vscode.window.showInputBox({ title: vscode.l10n.t('Name this session'), prompt: vscode.l10n.t('Leave it empty to name it after its first message again.') });
				if (name?.trim()) {
					await updateSessionGitStore(store => withTitle(store, chat.sessionManager!.getSessionId(), name));
				}
			}
		}
		const model = selected === undefined ? undefined : chat.services.modelRuntime.getModel(selected.providerId, selected.modelId);
		// The tools the owner turned off, read at session build: a change rebuilds the session
		// with everything else that reshapes it. What pi keeps is a **denial, not a wall** —
		// its commands still ask before they run.
		const disabledTools = settings.disabledTools;
		const created = await loaded.sdk.createAgentSessionFromServices({
			services: chat.services,
			sessionManager: chat.sessionManager,
			// pi's own default when the chat is on a model that is not ours: better pi's choice
			// than a guess at one of ours.
			...(model === undefined ? {} : { model }),
			...(settings.thinkingLevel === undefined ? {} : { thinkingLevel: settings.thinkingLevel }),
			// The editor's MCP servers, as tools pi can call (see `mcp.ts`). Read every time,
			// because a server added a minute ago has to be there on the next message.
			// The owner's earlier conversations ride along, read only (see `past-conversations.ts`).
			customTools: [
				...piToolsFromEditor(chat.toolToken, { mcp: mcpEnabled() }),
				...asPiCustomTools(windowPastConversationTools(agentDir, () => chat.sessionManager?.getSessionFile())),
				// Messages for later and automations: the editor keeps and sends them (`picodeScheduler.ts`).
				...asPiCustomTools([scheduleMessageTool(request => Promise.resolve(vscode.commands.executeCommand<string>('picode.schedule.add', request, chat.key)))]),
			],
			...(disabledTools.length === 0 ? {} : { excludeTools: [...disabledTools] }),
		});
		chat.session = created.session;
		chatSessionIds.set(chat.key, created.session.sessionId);
		// What pi found wrong while building it, said once per window as the chat's own alert
		// card (pi 1.6 hands these to the host instead of printing them).
		recordLoadFailures(chat.services.resourceLoader.getExtensions().errors);
		chat.problems = sessionProblems({
			diagnostics: chat.services.diagnostics,
			extensionErrors: chat.services.resourceLoader.getExtensions().errors,
			modelFallbackMessage: created.modelFallbackMessage,
		});
		// A package update whose extensions failed to load is rolled back to the previous
		// version before the first turn can run against the broken one.
		if (agentDir !== undefined) {
			if (await settlePendingUpdateRecovery(agentDir, chat.services.resourceLoader.getExtensions().errors, deps.log)) { return false; }
		}
		// The session exists and its extensions are loaded; this is what starts them. Called
		// before the first turn, because `session_start` is where they do their startup work.
		watchLateTurns(chat.session, chat.key, deps.log);
		// Cache maintenance can occur between chat turns, so this listener lives with the session.
		const noticeSession = chat.session;
		noticeSession.subscribe(event => {
			const keys: readonly (keyof PiNotices)[] = event.type === 'entry_appended' ? ['cacheWarming']
				: event.type === 'compaction_end' ? ['compactionCosts']
					: event.type === 'message_end' && event.message?.role === 'assistant' ? ['cacheMisses', 'reasoningDrops'] : [];
			if (keys.length === 0) {
				return;
			}
			const config = vscode.workspace.getConfiguration('picode');
			const manager = noticeSession.sessionManager;
			for (const key of keys) {
				if (config.get<boolean>(`pi.notices.${key}`, false)) {
					const entries = key === 'reasoningDrops' ? manager?.getBranch?.() ?? manager?.getEntries()
						: key === 'cacheMisses' ? manager?.getEntries() : undefined;
					const notice = piNotice(event, { [key]: true }, entries ?? []);
					if (notice && (key !== 'cacheMisses' || firstCacheMiss(noticeSession.sessionId))) {
						const title = noticeSession.sessionName?.trim();
						const message = title && title.length <= 80 && !/[\\/:]/.test(title)
							? vscode.l10n.t('{0}: {1}', title, notice) : notice;
						void vscode.window.showInformationMessage(message);
					}
				}
			}
		});
		await bindSessionExtensions(chat.session, deps.log, chat.turn, chat.key);
		chat.sessionFolder = cwd;
		chat.sessionScopeKey = scopeKey;
		chat.sessionAgentDir = agentDir;
		chat.gentleReviewEnabled = reviewEnabled;
		chat.mcpSignature = signature;
		chat.pluginsKey = pluginsSignature(sessionPlugins);
		chat.pluginSkills = sessionPlugins.skillAliases;
		sessionChangedEmitter.fire();
		return true;
	};

	/** The one chat whose session was built before any message; only ever one, so none piles up. */
	let prepared: ChatPi | undefined;
	const prepareSession = async (): Promise<void> => {
		const key = vscode.window.activeChatPanelSessionResource?.toString();
		if (key === undefined) {
			return;
		}
		const profile = internalProfileDir(deps.distributionRoot);
		const facts = () => ({
			key,
			hasSession: chats.get(key)?.session !== undefined,
			hasTranscript: transcriptOf(key) !== undefined,
			hasTask: taskBindings.has(key),
			wantsWorktree: chatsWantingWorktree.has(key),
			asksName: !vscode.workspace.getConfiguration('picode.sessions').get<boolean>('autoName', true),
			recoveryPending: readRuntimeMode() === 'internal' && ['update-recovery', 'runtime-recovery'].some(name => fs.existsSync(path.join(profile, name))),
		});
		if (!canPrepareSession(facts())) {
			return;
		}
		await warmup.finished();
		const loaded = await loadSdk(deps.distributionRoot, deps.log);
		const chat = chatOfKey(key);
		// Asked again: a message may have arrived while pi loaded.
		if (loaded === undefined || chat.claimed || !canPrepareSession(facts())) {
			return;
		}
		if (prepared !== undefined && prepared !== chat && !prepared.claimed) {
			prepared.session?.dispose();
			prepared.session = undefined;
			prepared.sessionManager = undefined;
			prepared.services = undefined;
		}
		prepared = chat;
		const scope = resolveProjectScope();
		const picked = resolveSessionCwd(foldersFrom(folderOfChat(chat.key), scope.folders), os.homedir());
		const config = vscode.workspace.getConfiguration('picode');
		const cwd = chat.worktree !== undefined && fs.existsSync(chat.worktree) ? chat.worktree : picked.cwd;
		const plan = sessionPlan(chat, scope, picked, cwd, readPiChatSettings(name => config.get(name)));
		// What the extensions say while starting waits for the first answer.
		chat.turn.early = [];
		const started = performance.now();
		const generation = resets;
		chat.preparing = buildSession(chat, loaded, plan, undefined).then(
			() => {
				recordTiming('agent: session prepared', performance.now() - started);
				if (generation !== resets) {
					chat.session?.dispose();
					chat.session = undefined;
					chat.services = undefined;
				}
			},
			(error: unknown) => {
				deps.log(`the session could not be prepared in advance: ${error instanceof Error ? error.message : String(error)}`);
				chat.session?.dispose();
				chat.session = undefined;
			},
		).finally(() => { chat.preparing = undefined; });
		await chat.preparing;
	};
	let prepareTimer: ReturnType<typeof setTimeout> | undefined;
	// One at a time: the chat prepared before is only dropped once it is fully built.
	let preparations = Promise.resolve();
	const schedulePrepare = () => {
		clearTimeout(prepareTimer);
		prepareTimer = setTimeout(() => preparations = preparations.then(prepareSession).catch((error: unknown) => deps.log(`the session could not be prepared in advance: ${String(error)}`)), PREPARE_DELAY_MS);
	};
	context.subscriptions.push(vscode.window.onDidChangeActiveChatPanelSessionResource(schedulePrepare), { dispose: () => clearTimeout(prepareTimer) });
	schedulePrepare();

	/** Whether letting go of the chat's session would cut something. */
	const isWorkingChat = (chat: ChatPi): boolean => chat.handling > 0 || chat.turnsWaiting > 0 || chat.session?.isStreaming === true || hasWorkOut(chat);

	/** Whether the chat has agents or jobs out, or a turn of its own: what goes on once its answer is over. */
	const hasWorkOut = (chat: ChatPi): boolean => lateTurnChats.has(chat.key)
		|| gentleAgents.current(chat.key).some(row => isActiveStatus(row.status))
		|| backgroundJobs.list(chat.key).length > 0;

	/**
	 * Waits for the answers this chat has in flight (or for what `until` says), as any message behind
	 * another one does: it can be cancelled from the tray meanwhile. `false`: it was, and must not run.
	 */
	const answerInFlight = async (chat: ChatPi, stream: vscode.ChatResponseStream, token: vscode.CancellationToken, until: Promise<unknown> = chat.turnChain): Promise<boolean> => {
		let dropped = false;
		const listeners: vscode.Disposable[] = [];
		const left = new Promise<void>(resolve => {
			const drop = () => { dropped = true; resolve(); };
			const waiting: WaitingTurn = { chat: chat.key, drop };
			waitingTurns.add(waiting);
			listeners.push(token.onCancellationRequested(drop), new vscode.Disposable(() => waitingTurns.delete(waiting)));
		});
		notifyAgentStatus();
		if (chat.turnsWaiting > 0) {
			stream.progress(vscode.l10n.t('PiCode is finishing the answer already running in this chat…'));
		}
		try {
			await Promise.race([until.catch(() => undefined), left]);
		} finally {
			vscode.Disposable.from(...listeners).dispose();
			notifyAgentStatus();
		}
		return !dropped && !token.isCancellationRequested;
	};

	/**
	 * The chat's place to build its session, behind the messages already deciding on it. `undefined`: the
	 * message was cancelled while it waited, and must not run.
	 */
	const placeToBuild = async (chat: ChatPi, stream: vscode.ChatResponseStream, token: vscode.CancellationToken): Promise<(() => void) | undefined> => {
		const taken = chat.building !== undefined;
		const place = takeTurn(chat);
		if (taken && !await answerInFlight(chat, stream, token, place)) {
			// Its place is given up as soon as it comes, so the ones behind go on.
			void place.then(done => done());
			return undefined;
		}
		return place;
	};

	const trimLiveChats = (keep: ChatPi): void => {
		const live = [...chats.values()].filter(chat => chat.session !== undefined && chat !== keep);
		for (const chat of chatsToRelease(live, MAX_LIVE_CHATS, isWorkingChat)) {
			chat.session?.dispose();
			chat.session = undefined;
			chat.services = undefined;
		}
	};

	/*
	 * Turns run per chat: two chats answer at the same time (each in its own pi session, often on its
	 * own branch), while the messages of ONE chat still take turns. Each chat has its own permission
	 * holder (`chat.turn`), MCP invocation token (`chat.toolToken`) and change ledger (one per turn,
	 * in `runTurn`), so a question never lands in another chat's answer.
	 *
	 * Within a chat the queue is **here**, not pi's `streamingBehavior`: `followUp` would hand the
	 * second message to pi to run after the current turn, and the event that ends a turn
	 * (`agent_settled`) would then fire for the *first* one while the second request was still
	 * waiting for its answer. Waiting one's turn keeps the turn and its ending paired.
	 */

	/** What the editor offers pi right now (its MCP servers' tools and the browser's), as a signature to compare. */
	const currentEditorToolsSignature = () => toolSetSignature(editorTools(vscode.lm.tools as readonly EditorToolInfo[], { mcp: mcpEnabled() }));
	/** Whether the owner wants pi to have the editor's MCP tools at all (`picode.mcp.enabled`). */
	const mcpEnabled = () => readPiChatSettings(key => vscode.workspace.getConfiguration('picode').get(key)).mcpEnabled;

const handler: vscode.ChatRequestHandler = async (request, context, stream, token) => {
		let answeredBy: string | undefined;
		const chat = chatFor(request);
		// Claimed before the first wait: from here on only this message builds the chat's session.
		chat.claimed = true;
		// The four level names the host has shipped; see `permissions.ts`. The setting covers a
		// request that arrives without a level.
		const thisTurn: TurnContext = {
			stream,
			level: permissionLevelOf(request.permissionLevel, vscode.workspace.getConfiguration('chat').get('permissions.default')),
			yields: () => context.yieldRequested || chat.turnsWaiting > 1,
		};
		const claimTurn = () => {
			chat.toolToken.current = request.toolInvocationToken;
			chat.turn.current = thisTurn;
		};
		if (chat.turnsWaiting === 0) {
			claimTurn();
		}
		// Gentle's terminal panel for the agents' models cannot be drawn here, so the editor answers
		// the command with its own pickers.
		if (deps.chooseAgentModels !== undefined && isAgentModelsCommand(request.prompt)) {
			stream.markdown(await deps.chooseAgentModels() ?? vscode.l10n.t('No change to the agents’ models.'));
			return {};
		}
		const parsedCommand = parseSlash(request.prompt);
		// What `/plan <task>` and `/goal <what>` send in place of the command.
		let ownPrompt: string | undefined;
		// `/plan` turns plan mode on or off for this chat; `/plan <task>` turns it on and plans the task.
		if (parsedCommand?.name === 'plan') {
			if (parsedCommand.args.length === 0) {
				const on = !isPlanning(chat.key);
				setPlanning(chat.key, on);
				stream.markdown(on
					? vscode.l10n.t('📋 Plan mode is on. PiCode explores without changing anything and shows you a plan to approve.')
					: vscode.l10n.t('Plan mode is off. PiCode can make changes again.'));
				return {};
			}
			setPlanning(chat.key, true);
			ownPrompt = parsedCommand.args;
		}
		// `/goal <what>` keeps this chat working until it is done; the bar over the chat box drives it.
		const goalCommand = parsedCommand?.name === 'goal' ? parseGoalArgs(parsedCommand.args) : undefined;
		if (goalCommand !== undefined && goalCommand.kind !== 'start') {
			await recallGoal(chat.key, transcriptOf(chat.key));
		}
		if (goalCommand?.kind === 'pause') {
			goals.halt(chat.key);
			return {};
		}
		if (goalCommand?.kind === 'stop') {
			goals.clear(chat.key);
			return {};
		}
		if (goalCommand?.kind === 'show') {
			stream.markdown(goalStatusText(goals.get(chat.key)));
			return {};
		}
		if (parsedCommand?.name === 'model' && parsedCommand.args) {
			const previous = await vscode.commands.executeCommand<string | null | undefined>('picode.chat.profile.selectedModel', chat.key);
			const result = previous === undefined ? 'unavailable' : await vscode.commands.executeCommand<string>('picode.chat.profile.syncModel', chat.key, parsedCommand.args, previous);
			if (result === 'synced') {
				stream.markdown(vscode.l10n.t('Model changed to {0}.', parsedCommand.args));
			} else if (result === 'changed') {
				stream.markdown(vscode.l10n.t('The selected model changed. Try again.'));
			} else {
				await vscode.commands.executeCommand('picode.providersModels.open', 'models', parsedCommand.args);
			}
			return {};
		}
		const native = parsedCommand && editorCommandDestination(parsedCommand.name, parsedCommand.args);
		if (native) {
			await vscode.commands.executeCommand(native.command, ...native.args);
			return {};
		}
		if (readRuntimeMode() === 'internal') {
			// Undoing an unfinished update reads every installed file: the chat and the startup card
			// both say so, or the message looks stuck.
			let restoring = false;
			const onRestoring = () => {
				restoring = true;
				setStartupState('pi', 'starting');
				setStartupState('gentle', 'starting');
				stream.progress(vscode.l10n.t('Undoing an update that did not finish. This can take a few minutes…'));
			};
			try {
				const profile = internalProfileDir(deps.distributionRoot);
				if (fs.existsSync(profile)) {
					const retry = async <T>(action: () => Promise<T>): Promise<T> => {
						for (let attempt = 0; ; attempt++) {
							try { return await action(); } catch (error) {
								if (!(error instanceof RecoveryBusyError) || attempt >= 120 || token.isCancellationRequested) { throw error; }
								await new Promise<void>(resolve => setTimeout(resolve, 1000));
							}
						}
					};
					const restored = fs.existsSync(path.join(profile, 'update-recovery')) ? await retry(() => recoverNpmOnStartup(profile, onRestoring)) : undefined;
					if (restored !== undefined) {
						deps.log(`update recovery: an unfinished update of ${restored.map(item => item.name).join(', ')} was undone`);
						void vscode.window.showInformationMessage(vscode.l10n.t('An agent update didn\'t finish, so PiCode went back to the version you had. You can update again whenever you want.'));
					}
					if (fs.existsSync(path.join(profile, 'runtime-recovery')) && await retry(() => recoverRuntimeOnStartup(profile, piRuntimeRoot(deps.distributionRoot), onRestoring))) {
						void vscode.window.showInformationMessage(vscode.l10n.t('An agent update didn\'t finish, so PiCode went back to the version you had. You can update again whenever you want.'));
					}
				}
				// The load that follows reports its own progress.
				if (restoring) {
					setStartupState('pi', 'waiting');
					setStartupState('gentle', 'waiting');
				}
			} catch (error) {
				if (restoring) {
					setStartupState('pi', 'failed');
					setStartupState('gentle', 'failed');
				}
				deps.log(`update recovery: could not resume the agent (${String(error)})`);
				stream.markdown(vscode.l10n.t('> PiCode: the turn could not finish — {0}', String(error)));
				return {};
			}
		}
		// A conversation the phone's own agent is writing: the message goes to that session and its
		// answer comes back through the same transcript, so the editor never opens a second writer.
		const phoneFile = transcriptOf(chat.key) ?? chat.sessionManager?.getSessionFile();
		if (phoneFile !== undefined && await isPhoneOwned(phoneFile)) {
			try {
				const answer = await forwardPromptToPhone(phoneFile, chat.key, request.prompt, deps.log, token);
				if (answer.trim().length > 0) {
					stream.markdown(answer);
				}
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				stream.markdown(`\n\n> ${vscode.l10n.t('PiCode: the conversation could not continue — {0}', message)}\n`);
			}
			return {};
		}
		// This chat's session may be half built: the message goes on with it, not beside it.
		await chat.preparing;
		if (prepared === chat) {
			prepared = undefined;
		}
		// A task another app sent, or a transcript bound meanwhile, means this first message builds anew.
		if (chat.sessionManager !== undefined && !chat.answered && (taskBindings.has(chat.key) || transcriptOf(chat.key) !== undefined)) {
			chat.session?.dispose();
			chat.session = undefined;
			chat.sessionManager = undefined;
		}
		// The window may be preparing the agent right now: loading it twice would only be slower.
		await warmup.settled();
		const loaded = await loadSdk(deps.distributionRoot, deps.log);
		if (loaded === undefined) {
			if (readRuntimeMode() === 'internal') {
				const profileDir = internalProfileDir(deps.distributionRoot);
				try {
					if (await pendingRuntimeRecovery(profileDir)) {
						await restoreRuntimeRecovery(profileDir, piRuntimeRoot(deps.distributionRoot));
						void vscode.window.showWarningMessage(vscode.l10n.t('We went back to the previous version of {0} because the new one didn\'t work with PiCode.', 'PiCode'));
						await vscode.commands.executeCommand('workbench.action.reloadWindow');
						return {};
					}
				} catch (error) { deps.log(`update recovery: could not restore the agent (${String(error)})`); }
			}
			stream.markdown(vscode.l10n.t("PiCode: there's no agent to talk to yet. [Set up PiCode](command:picode.setup) so it can answer."));
			return {};
		}

		const scope = resolveProjectScope();
		// The session's directory must exist on disk: pi itself tolerates a missing one, but
		// everything spawned into it does not, and the workspace can hold a folder that is open
		// but not there (moved, renamed, deleted — the editor keeps it in `workspaceFolders`).
		// The first folder that exists is where pi runs; the home directory when none does; and
		// every folder skipped is logged, so the missing directory is named once, honestly.
		const picked = resolveSessionCwd(foldersFrom(folderOfChat(chat.key), scope.folders), os.homedir());
		chat.turn.project = picked.cwd;
		for (const missing of picked.missing) {
			deps.log(`the workspace folder "${missing}" does not exist on disk — pi runs in "${picked.cwd}" instead`);
		}
		// A chat whose "Worktree" box was ticked gets its worktree with its first message, on a placeholder
		// branch that the message then names (below).
		if (chatsWantingWorktree.delete(chat.key) && chat.worktree === undefined) {
			const repo = await repoRootOf(picked.cwd);
			const branch = placeholderBranch();
			const opened = repo === undefined ? undefined : await openWorktree(repo, branch, { create: true });
			if (opened?.ok) {
				chatWorktrees?.bind(chat.key, opened.path, branch, vscode.l10n.t('New session'));
			} else {
				stream.markdown(`${vscode.l10n.t('The worktree could not be made, so this session works in the project folder.')}\n\n`);
			}
		}
		// A chat on its own branch works in its worktree, while that worktree is there.
		// One with agents or commands out stays where they are until they are done.
		const workFolder = (): string => {
			if (chat.session !== undefined && chat.sessionFolder !== undefined && hasWorkOut(chat) && fs.existsSync(chat.sessionFolder)) {
				return chat.sessionFolder;
			}
			return chat.worktree !== undefined && fs.existsSync(chat.worktree) ? chat.worktree : picked.cwd;
		};
		let cwd = workFolder();
		const config = vscode.workspace.getConfiguration('picode');
		const settings = readPiChatSettings(key => config.get(key));

		let built: (() => void) | undefined;
		try {
			const selected = modelRefOf(request.model, VENDOR);
			await refreshPlugins();
			// Two messages of a chat never build its session at the same time, and keep their order.
			built = await placeToBuild(chat, stream, token);
			if (built === undefined) {
				return {};
			}
			let plan = sessionPlan(chat, scope, picked, cwd, settings);
			// Building it again would cut the answer in flight: that one ends first.
			while (plan.stale && chat.turnsWaiting > 0) {
				if (!await answerInFlight(chat, stream, token)) {
					return {};
				}
				cwd = workFolder();
				plan = sessionPlan(chat, scope, picked, cwd, settings);
			}
			setActiveChatFolder(cwd);
			if (plan.waits && chat.changeWaits !== true) {
				chat.changeWaits = true;
				stream.markdown(`> ${vscode.l10n.t('This chat still has agents or commands running. Your changes to projects, connectors or skills will reach it when they finish.')}\n\n`);
			}
			if (plan.stale) {
				if (chat.session !== undefined) {
					// The agents and jobs of the old session are gone with it; the other chats keep theirs.
					gentleAgents.clear(chat.key);
					backgroundJobs.clear(chat.key);
					notifyAgentStatus();
				}
				if (!await buildSession(chat, loaded, plan, selected)) {
					return {};
				}
			} else if (chat.session !== undefined) {
				// The model picked in the chat between two turns is followed here: a session that
				// answered with the previous model while the picker said otherwise is the defect this
				// closes.
				if (selected !== undefined) {
					const model = chat.services?.modelRuntime.getModel(selected.providerId, selected.modelId);
					const chosen = `${selected.providerId}/${selected.modelId}`;
					const current = chat.session.model;
					// A backup that took over keeps answering for a while (`chat-recovery.ts`).
					const standIn = current !== undefined && chat.turn.recovery?.standIn(chosen, `${current.provider}/${current.id}`) === true;
					if (model !== undefined && current !== model && !standIn) {
						const entries = chat.session.sessionManager?.getBranch?.() ?? [];
						if (chat.turn.recovery?.returningTo(chosen) !== true && !await confirmModelSwitch(entries, chosen)) {
							stream.markdown(vscode.l10n.t('Nothing was sent. Pick the AI you were using and send your message again.'));
							return {};
						}
						await chat.session.setModel(model);
					}
				}
				if (settings.thinkingLevel !== undefined && chat.session.thinkingLevel !== settings.thinkingLevel) {
					chat.session.setThinkingLevel(settings.thinkingLevel);
				}
			}

			// The profile changed while the session was being built: build it again.
			if (chat.session === undefined && !await buildSession(chat, loaded, sessionPlan(chat, scope, picked, cwd, settings), selected)) {
				return {};
			}
			if (chat.session === undefined) {
				return {};
			}
			chat.answered = true;
			rememberTranscript(chat.key, chat.sessionManager?.getSessionFile());
			trimLiveChats(chat);
			const early = chat.turn.early;
			chat.turn.early = undefined;
			if (early !== undefined && early.length > 0) {
				const ui = extensionUiContext(deps.log, chat.turn, chat.key);
				for (const notice of early) {
					ui.notify(notice.message, notice.type);
				}
			}
			showSessionProblems(chat.turn, chat.problems ?? [], deps.log);
			chat.problems = undefined;

			// A slash command pi's session would not understand is answered here, or rewritten into the
			// form pi does understand (a skill as `/skill:name`); see `chat-commands.ts`.
			const slashContext = slashContextOf(chat.session, chat.gentleReviewAvailable, chat.pluginSkills);
			if (goalCommand?.kind === 'start') {
				// A goal works; a plan only looks. Asking for one leaves the other.
				setPlanning(chat.key, false);
				goals.start(chat.key, goalCommand.text, configuredGoalSteps());
				ownPrompt = goalCommand.text;
			} else if (goalCommand?.kind === 'continue') {
				if (!goals.resume(chat.key, configuredGoalSteps())) {
					stream.markdown(goalStatusText(undefined));
					return {};
				}
				setPlanning(chat.key, false);
				ownPrompt = vscode.l10n.t('Carry on with the goal: {0}', goals.get(chat.key)!.text);
			}
			if (parsedCommand?.name === 'learn') {
				if (parsedCommand.args.length === 0 && (chat.session.getSessionStats?.().userMessages ?? 0) === 0) {
					stream.markdown(vscode.l10n.t('There is nothing to learn from yet. Do the task in this chat first, or write what PiCode should learn after `/learn`.'));
					return {};
				}
				ownPrompt = learnRequest(parsedCommand.args);
			}
			let prompt = ownPrompt ?? withColonForm(request.prompt, name => isKnownCommand(name, slashContext));
			const route = ownPrompt === undefined && isSlashCommand(prompt) ? routeSlash(prompt, slashContext) : undefined;
			if (route?.kind === 'unavailable') {
				answerUnavailable(stream, route.command);
				return {};
			}
			if (route?.kind === 'editor') {
				if (chat.session.isStreaming && route.name === 'compact') {
					stream.markdown(vscode.l10n.t('PiCode is still answering. Try /compact again when it has finished.'));
					return {};
				}
				built();
				const reload = await runEditorCommand(route.name, route.args, chat.session, stream, deps, cwd);
				if (reload) {
					// Built again, with everything re-read, on the next message; the conversation stays.
					built = await placeToBuild(chat, stream, token);
					if (built === undefined) {
						return {};
					}
					while (chat.turnsWaiting > 0) {
						if (!await answerInFlight(chat, stream, token)) {
							return {};
						}
					}
					chat.session?.dispose();
					chat.session = undefined;
					gentleAgents.clear(chat.key);
					backgroundJobs.clear(chat.key);
					notifyAgentStatus();
					sessionChangedEmitter.fire();
				}
				return {};
			}
			if (route?.kind === 'pi') {
				prompt = route.text;
			}

			const projectContext = settings.attachContext ? contextBlockFor(scope, picked, request.references, settings.contextMode) : undefined;
			// One turn at a time in THIS chat: its next message waits for its answer in flight to end.
			// Other chats are not held: they run their own turns at the same time.
			const previousTurn = chat.turnChain;
			let releaseTurn!: () => void;
			chat.turnChain = new Promise<void>(resolve => { releaseTurn = resolve; });
			chat.turnsWaiting++;
			built();
			// The way out while waiting: dropping the request makes it return at once, without
			// waiting for the running turn to end first — that is what "Cancel queued" means.
			let dropWaiting!: () => void;
			const droppedWhileWaiting = new Promise<void>(resolve => { dropWaiting = resolve; });
			let dropped = false;
			const waitingTurn: WaitingTurn = { chat: chat.key, drop: () => { dropped = true; dropWaiting(); } };
			// Only a message behind another one of this chat waits; the first is the answer itself.
			if (chat.turnsWaiting > 1) {
				waitingTurns.add(waitingTurn);
			}
			runningTurns++;
			notifyAgentStatus();
			try {
				if (chat.turnsWaiting > 1) {
					stream.progress(vscode.l10n.t('PiCode is finishing the answer already running in this chat…'));
				}
				await Promise.race([previousTurn.catch(() => undefined), droppedWhileWaiting]);
				waitingTurns.delete(waitingTurn);
				if (dropped || token.isCancellationRequested) {
					// Cancelled while waiting: the turn this request would have run must not start.
					return {};
				}
				// This chat's previous answer is over: its questions and editor tools are this request's now.
				claimTurn();
				// What the sessions load changed while this message waited: its session went, and is built again.
				if (chat.session === undefined && !await buildSession(chat, loaded, sessionPlan(chat, scope, picked, cwd, settings), selected)) {
					return {};
				}
				if (chat.session === undefined) {
					return {};
				}
				// A conversation is called by what it was opened with, as the Sessions list calls it: that is
				// the name another session addresses it by.
				if (chat.sessionManager?.getSessionName() === undefined) {
					const name = conversationName(ownPrompt ?? request.prompt);
					if (name !== undefined) {
						chat.session.setSessionName?.(name);
						void titleWithLightModel(chat, ownPrompt ?? request.prompt, name, deps.log);
					}
				}
				const framed = withContext(prompt, projectContext, readRuntimeMode());
				// An extension command is watched while it runs, so one that only works in pi's terminal is
				// learned the first time (`learned-commands.ts`).
				const slash = parseSlash(prompt);
				const watched = slash !== undefined && route?.kind === 'pi' && slashContextOf(chat.session).extensionCommands.has(slash.name)
					? { notices: [], shown: false }
					: undefined;
				if (chat.turn.current !== undefined) {
					chat.turn.current.command = watched;
				}
				// Pasted or attached images travel as images, whole or not at all: a cut-off one would make the
				// provider refuse every later turn of the conversation.
				const attached = await imagesOf(request.references);
				// The model decides what it can read: pi's own terminal sends images to deepseek-v4-flash although its
				// catalogue says text only, so nothing is held back here by what the catalogue declares.
				if (attached.skipped.length > 0) {
					stream.markdown(`${vscode.l10n.t('Some images could not be read and were not sent: {0}. Attach them again as PNG, JPEG, WebP or GIF.', attached.skipped.join(', '))}

`);
				}
				if (chat.worktree === cwd && !chat.worktreeAnnounced) {
					chat.worktreeAnnounced = true;
					let branch = await currentBranch(cwd);
					// A new session's copy starts on a placeholder branch; the first message names it.
					const named = branch !== undefined && isPlaceholderBranch(branch) ? branchSlugOf(request.prompt) : undefined;
					if (branch !== undefined && named !== undefined) {
						const renamed = await renameBranch(cwd, branch, named);
						if (renamed !== undefined) {
							const from = branch;
							const sessionId = chat.session.sessionId;
							await updateSessionGitStore(store => renameRecordedBranch(store, sessionId, from, renamed));
							branch = renamed;
						}
					}
					if (branch !== undefined) {
						stream.markdown(`${vscode.l10n.t('🌿 This session works on branch **{0}**, in its own copy of the project.', branch)}

`);
					}
				}
				// Tasks lists the chats answering at once, each by its name and, in a worktree, its branch.
				const answeringBranch = chat.worktree === cwd ? await currentBranch(cwd) : undefined;
				answeringChats.set(chat.turn, { name: chat.sessionManager?.getSessionName() ?? request.prompt.slice(0, 60), startedAt: Date.now(), ...(answeringBranch === undefined ? {} : { branch: answeringBranch }) });
				// A chat that cannot see gets what another model says each image shows; if any cannot be told, they all go as they are.
				let sent = framed;
				let images = attached.images;
				if (images.length > 0 && !seesImages(chat.session.model) && chosenHelper('vision') !== undefined) {
					const stop = new AbortController();
					const cancelled = token.onCancellationRequested(() => stop.abort());
					stream.progress(vscode.l10n.t('Looking at your images…'));
					const described = await Promise.all(images.map(image => describeImage(chat.services, image, deps.log, { signal: stop.signal, record: helperUsage(chat, 'vision', 'Images', deps.log) })));
					cancelled.dispose();
					if (described.every(text => text !== undefined)) {
						sent = `${framed}\n\n${imageNote(described)}`;
						images = [];
					}
				}
				await runTurn(chat.session, sent, stream, token, settings.showReasoning, deps.log, cwd, images, chat.turn,
					plan.agentDir === undefined ? undefined : (message, cancelled) => settleFirstRecoveryResponse(plan.agentDir!, piRuntimeRoot(deps.distributionRoot), message, cancelled, deps.log), request.prompt, chat.key);
				answeredBy = modelName(chat.session.model);
				if (watched !== undefined && slash !== undefined && !token.isCancellationRequested
					&& await judgeCommandRun(chat.session, slash.name, slash.args, watched, stream)) {
					sessionChangedEmitter.fire();
				}
			} finally {
				waitingTurns.delete(waitingTurn);
				// A dropped message never ran: the answer in flight is another one's, and goes on.
				if (!dropped) {
					answeringChats.delete(chat.turn);
					chat.turn.activity = undefined;
				}
				// Its row moves up now, and out of Archived if it was there.
				void vscode.commands.executeCommand('picode.mobile.refreshSessions');
				chat.turnsWaiting--;
				runningTurns--;
				// A message that made room for itself goes on with the goal; without one, it waits.
				if (thisTurn.yields?.() === true && goals.isRunning(chat.key)) {
					setTimeout(() => {
						if (chat.turnsWaiting === 0) {
							goals.halt(chat.key);
						}
					}, GOAL_HANDOVER_MS);
				} else if (chat.turnsWaiting === 0) {
					goals.halt(chat.key);
				}
				if (runningTurns === 0) {
					agentActivity = undefined;
				}
				notifyAgentStatus();
				if (dropped) {
					// The messages behind it still wait for the answer in flight.
					void previousTurn.catch(() => undefined).then(releaseTurn);
				} else {
					releaseTurn();
				}
			}
		} catch (error) {
			built?.();
			const message = error instanceof Error ? error.message : String(error);
			deps.log(`turn failed: ${message}`);
			if (readRuntimeMode() === 'internal') {
				const detail = error instanceof Error ? error.stack ?? error.message : String(error);
				await settleFirstRecoveryResponse(internalProfileDir(deps.distributionRoot), piRuntimeRoot(deps.distributionRoot), { role: 'assistant', errorMessage: detail }, false, deps.log);
			}
			stream.markdown(`\n\n${vscode.l10n.t('> PiCode: the turn could not finish — {0}', message)}\n`);
		} finally {
			built?.();
		}
		return answeredBy === undefined ? {} : { details: answeredBy };
	};

	// "Compare models": the same question to several models, answers side by side. Each model gets a
	// throwaway session with read-only tools, so a comparison never touches the project or the
	// conversation list.
	context.subscriptions.push(vscode.commands.registerCommand(COMPARE_MODELS_COMMAND_ID, async (presetQuestion?: unknown) => {
		const loaded = await loadSdk(deps.distributionRoot, deps.log);
		if (loaded === undefined) {
			void vscode.window.showInformationMessage(vscode.l10n.t('PiCode has no agent to compare models with yet. Set up PiCode first.'));
			return;
		}
		const catalogue = await vscode.window.withProgress(
			{ location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Looking for models…') },
			() => listModels({ distributionRoot: deps.distributionRoot, profileDir: internalProfileDir(deps.distributionRoot), refreshModels: () => undefined }).catch(() => ({ models: [] })),
		);
		if (catalogue.models.length < MIN_COMPARED_MODELS) {
			void vscode.window.showInformationMessage(vscode.l10n.t('Connect at least two models to compare them.'));
			return;
		}
		const chosen = await vscode.window.showQuickPick(
			catalogue.models.map(model => ({ label: model.model, description: model.provider, ref: model.ref })),
			{ canPickMany: true, title: vscode.l10n.t('Compare models'), placeHolder: vscode.l10n.t('Pick {0} to {1} models', MIN_COMPARED_MODELS, MAX_COMPARED_MODELS), matchOnDescription: true },
		);
		if (chosen === undefined) {
			return;
		}
		if (chosen.length < MIN_COMPARED_MODELS || chosen.length > MAX_COMPARED_MODELS) {
			void vscode.window.showInformationMessage(vscode.l10n.t('Pick between {0} and {1} models.', MIN_COMPARED_MODELS, MAX_COMPARED_MODELS));
			return;
		}
		const question = typeof presetQuestion === 'string' && presetQuestion.trim().length > 0
			? presetQuestion
			: await vscode.window.showInputBox({ title: vscode.l10n.t('Compare models'), prompt: vscode.l10n.t('What should they answer?'), ignoreFocusOut: true });
		if (question === undefined || question.trim().length === 0) {
			return;
		}
		const cwd = resolveSessionCwd(resolveProjectScope().folders, os.homedir()).cwd;
		const agentDir = chatAgentDir(deps.distributionRoot);
		const answers = await vscode.window.withProgress(
			{ location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Asking {0} models…', chosen.length), cancellable: true },
			async (_progress, token) => {
				const controller = new AbortController();
				token.onCancellationRequested(() => controller.abort());
				pinAgentDir(agentDir);
				const services = await loaded.sdk.createAgentSessionServices({ cwd, ...(agentDir === undefined ? {} : { agentDir }), ...settingsForFolder(loaded.sdk, cwd, agentDir) });
				return compareModels(chosen.map(item => item.ref), async (ref, signal) => {
					const slash = ref.indexOf('/');
					const model = services.modelRuntime.getModel(ref.slice(0, slash), ref.slice(slash + 1));
					if (model === undefined) {
						throw new Error(vscode.l10n.t('This model is not available.'));
					}
					const created = await loaded.sdk.createAgentSessionFromServices({
						services,
						sessionManager: loaded.sdk.SessionManager.inMemory(cwd),
						model,
						tools: ['read', 'grep', 'find', 'ls'],
					});
					const session = created.session;
					// The answer is the last assistant message: each new message starts the text over.
					let text = '';
					const stop = session.subscribe(event => {
						if (event.type === 'message_start') {
							text = '';
						} else if (event.type === 'message_update') {
							const delta = event.assistantMessageEvent;
							if (delta?.type === 'text_delta' && typeof delta.delta === 'string') {
								text += delta.delta;
							}
						}
					});
					const onAbort = (): void => { void session.abort(); };
					signal.addEventListener('abort', onAbort);
					try {
						await session.prompt(question);
					} finally {
						signal.removeEventListener('abort', onAbort);
						stop();
						session.dispose();
					}
					return text;
				}, controller.signal);
			},
		);
		const document = await vscode.workspace.openTextDocument({ language: 'markdown', content: renderComparison(question, answers) });
		await vscode.window.showTextDocument(document, { preview: false });
		await vscode.commands.executeCommand('markdown.showPreviewToSide');
	}));

	// "Enhance": the ✨ button of the chat input rewrites the draft into a clear message for the agent,
	// grounded in this chat, the project's memories and the files the draft names (`prompt-enhance.ts`).
	// The rewrite runs in a throwaway session with no tools, on the model the chat has picked; it never
	// enters the conversation, only its cost does.
	const enhancing = new Map<string, AbortController>();
	// What a rewrite built to reach the models, kept: loading the agent again on every tap is slow.
	const enhanceServices = new Map<string, PiServices>();
	/** What reaches the models from a folder, and the model of the chat in use or, without one, the default. */
	const modelsFor = async (cwd: string): Promise<{ services: PiServices; chatModel: PiModel | undefined }> => {
		const loaded = await loadSdk(deps.distributionRoot, deps.log);
		if (loaded === undefined) {
			throw new Error(vscode.l10n.t('PiCode is not set up yet.'));
		}
		const agentDir = chatAgentDir(deps.distributionRoot);
		const key = `${cwd}\u0000${agentDir ?? ''}`;
		let services = liveChatServices(cwd, agentDir) ?? enhanceServices.get(key);
		if (services === undefined) {
			pinAgentDir(agentDir);
			services = await loaded.sdk.createAgentSessionServices({ cwd, ...(agentDir === undefined ? {} : { agentDir }), ...settingsForFolder(loaded.sdk, cwd, agentDir) });
			enhanceServices.set(key, services);
		}
		const provider = services.settingsManager.getDefaultProvider();
		const id = services.settingsManager.getDefaultModel();
		const chatModel = [...chats.values()].map(chat => chat.session?.model).find(open => open !== undefined)
			?? (provider === undefined || id === undefined ? undefined : services.modelRuntime.getModel(provider, id) ?? services.modelRuntime.getModel(provider, id.slice(provider.length + 1)));
		return { services, chatModel };
	};
	context.subscriptions.push(...registerHelpers({
		models: () => modelsFor(resolveSessionCwd(resolveProjectScope().folders, os.homedir()).cwd),
		log: deps.log,
	}));
	// The Review page's "Write it for me": one plain request about the staged changes.
	context.subscriptions.push(vscode.commands.registerCommand('picode.review.message', async (root: unknown): Promise<string | undefined> => {
		if (typeof root !== 'string') {
			return undefined;
		}
		try {
			const { services, chatModel } = await modelsFor(root);
			const { patch, previous } = await messageSources(root);
			return cleanEnhanced(plainAnswer(await askHelper('commit', services, chatModel, { system: COMMIT_MESSAGE_PROMPT, text: commitMessageRequest(patch, previous) }, deps.log)), '') ?? '';
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			deps.log(`commit message failed: ${message}`);
			void vscode.window.showWarningMessage(vscode.l10n.t('PiCode could not write the message: {0}', message));
			return undefined;
		}
	}));
	context.subscriptions.push(vscode.commands.registerCommand(ENHANCE_CANCEL_COMMAND, (chatKey: unknown) => {
		if (typeof chatKey === 'string') {
			enhancing.get(chatKey)?.abort();
		}
	}));
	context.subscriptions.push(vscode.commands.registerCommand(ENHANCE_COMMAND, async (chatKey: unknown, draft: unknown, picked: unknown, pickedFiles: unknown): Promise<string | undefined> => {
		if (typeof chatKey !== 'string' || typeof draft !== 'string' || draft.trim().length === 0 || draft.length > 50_000) {
			return undefined;
		}
		enhancing.get(chatKey)?.abort();
		const controller = new AbortController();
		enhancing.set(chatKey, controller);
		try {
			const loaded = await loadSdk(deps.distributionRoot, deps.log);
			if (loaded === undefined) {
				throw new Error(vscode.l10n.t('PiCode is not set up yet.'));
			}
			const chat = chats.get(chatKey);
			const folders = resolveProjectScope().folders;
			const cwd = chat?.worktree ?? chat?.sessionFolder ?? resolveSessionCwd(foldersFrom(folderOfChat(chatKey), folders), os.homedir()).cwd;
			const agentDir = chatAgentDir(deps.distributionRoot);
			// A new chat has none of its own yet: another chat's on this folder and profile reach the same models.
			const servicesKey = `${cwd}\u0000${agentDir ?? ''}`;
			let services = chat?.services ?? liveChatServices(cwd, agentDir) ?? enhanceServices.get(servicesKey);
			if (services === undefined) {
				pinAgentDir(agentDir);
				services = await loaded.sdk.createAgentSessionServices({ cwd, ...(agentDir === undefined ? {} : { agentDir }), ...settingsForFolder(loaded.sdk, cwd, agentDir) });
				enhanceServices.set(servicesKey, services);
			}
			const ref = modelRefOf(typeof picked === 'object' && picked !== null ? picked as { vendor?: string; id: string } : undefined, VENDOR);
			const model = (ref === undefined ? undefined : services.modelRuntime.getModel(ref.providerId, ref.modelId)) ?? chat?.session?.model;
			if (model === undefined) {
				throw new Error(vscode.l10n.t('Pick a model for this chat first.'));
			}
			const files: EnhanceFile[] = [];
			for (const named of referencedPaths(draft, Array.isArray(pickedFiles) ? pickedFiles : [])) {
				const full = path.resolve(cwd, named);
				try {
					if (fs.statSync(full).size <= 512 * 1024) {
						files.push({ path: named, text: fs.readFileSync(full, 'utf8') });
					}
				} catch {
					// A name that is not a file stays in the draft as written.
				}
			}
			const projects = folders.length > 0 ? folders.map(folder => path.basename(folder)) : [path.basename(cwd)];
			const [branch, changed, memories] = await Promise.all([
				currentBranch(cwd),
				changedFiles(cwd),
				memorySearchesFor(services, model, draft, deps.log).then(async searches => {
					const found = await Promise.all([...searches, draft].map(search => matchingMemories(search, projects, controller.signal)));
					return [...new Map(found.flat().map(memory => [memory.title, memory])).values()];
				}),
			]);
			const instructions = projectInstructions(cwd, file => {
				try {
					return fs.readFileSync(file, 'utf8');
				} catch {
					return undefined;
				}
			});
			const request = enhanceRequest({ draft, messages: chat?.session?.messages ?? [], ...(branch === undefined ? {} : { branch }), instructions, changedFiles: changed, files, memories });
			// One plain request with its own short system prompt: a pi session would send pi's whole
			// system prompt (every skill and the full AGENTS.md) on every tap, for a one-paragraph answer.
			const text = await askHelper('enhance', services, model, { system: ENHANCE_SYSTEM_PROMPT, text: request, signal: controller.signal, record: helperUsage(chat, 'enhance', 'Enhance', deps.log) }, deps.log);
			if (controller.signal.aborted) {
				return undefined;
			}
			if (text.trim().length === 0) {
				throw new Error(vscode.l10n.t('It did not answer.'));
			}
			// Empty says "nothing to change"; `undefined` is for a stop or a failure already told.
			return cleanEnhanced(text, draft) ?? '';
		} catch (error) {
			if (controller.signal.aborted) {
				return undefined;
			}
			const message = error instanceof Error ? error.message : String(error);
			deps.log(`enhance failed: ${message}`);
			void vscode.window.showWarningMessage(vscode.l10n.t('PiCode could not improve this message: {0}', message));
			return undefined;
		} finally {
			if (enhancing.get(chatKey) === controller) {
				enhancing.delete(chatKey);
			}
		}
	}));

	// Which rows of the sessions list the given chats are, for archiving the ones nobody has open.
	context.subscriptions.push(vscode.commands.registerCommand('picode.session.ofChats', (keys: unknown): string[] => (Array.isArray(keys) ? keys : []).flatMap(key => {
		const file = chats.get(key)?.sessionManager?.getSessionFile() ?? transcriptOf(key);
		const id = file === undefined ? undefined : /([0-9a-f]{8}-[0-9a-f-]{27,})\.jsonl$/i.exec(file)?.[1];
		return id === undefined ? [] : [vscode.Uri.from({ scheme: 'pi', path: `/${id}` }).toString()];
	})));

	const attend: vscode.ChatRequestHandler = async (request, chatContext, stream, token) => {
		const chat = chatFor(request);
		chat.handling++;
		try {
			return await handler(request, chatContext, stream, token);
		} finally {
			chat.handling--;
		}
	};
	const participant = vscode.chat.createChatParticipant(PI_PARTICIPANT, attend);
	// The answer header's avatar is the participant's icon: the host turns `iconPath` into the
	// agent metadata the chat renderer reads (`chatListRenderer.getAgentIcon`), which is why the
	// manifest has no `iconPath` of its own. The brand mark is the line-art `media/picode.svg`.
	participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'picode.svg');
	context.subscriptions.push(
		participant,
		new vscode.Disposable(() => {
			for (const chat of chats.values()) {
				chat.session?.dispose();
				chat.session = undefined;
			}
			gentleAgents.clear();
		}),
	);
	return participant;
}

/** Disposes the chat's live pi session; the next message rebuilds it from scratch. */
export function resetChatSession(): void {
	sessionResetter?.();
}

/**
 * The live session's pi extension commands and its identity, or `undefined` while no
 * session runs — what the slash-command list reads (see `commands.ts`).
 */
export function liveSessionCommands(): { readonly key: string; readonly commands: readonly PiCommand[] } | undefined {
	return sessionCommandsProvider?.();
}

/** Fires when the chat's session was created, replaced or dropped. */
export const onPiSessionChanged = sessionChangedEmitter.event;

/** The live session's usage totals and current selection, as the status view shows them. */
export function getSessionUsage(): SessionUsage | undefined {
	return sessionUsageProvider?.();
}

/** The thinking levels a chat's model accepts (`key`: the chat's resource; the last chat otherwise). */
export function availableThinkingLevels(key?: unknown): AvailableThinkingLevels | undefined {
	return thinkingLevelsProvider?.(key);
}

/** Where the context of a chat goes (`key`: the chat's resource; the last chat otherwise). */
export function getSessionContext(key?: unknown): IContextBreakdown | undefined {
	return sessionContextProvider?.(key);
}

/** Compacts a chat's conversation now; `busy` while it is answering. */
export function compactSession(key?: unknown): Promise<'done' | 'busy' | 'unavailable'> {
	return sessionCompactor?.(key) ?? Promise.resolve('unavailable');
}
