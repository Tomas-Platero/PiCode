/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { logLine } from './log-line';
import { EVERY_APP, readAppClients } from './app-clients';
import { googleScopesOf, readGoogleClient } from './google-plugins';
import { accountState, pluginAccounts, runAccounts } from './plugin-accounts';
import { accessToken, isSignedIn, NATIVE_CLOUDS, oneDriveDownload, oneDriveList, oneDrivePreview, pickPhotos, readMicrosoftClient, signIn as nativeSignIn, signOut as nativeSignOut, type NativeClient, type NativeCloud } from './cloud-native';
import { cloudCall, cloudEntries, directChildren, downloadUrlIn, PREVIEW_IMAGE_BYTES, previewCall, previewOf, runCloudCall, type CloudEntry, type CloudPreview, type CloudRequest } from './cloud-files';
import { sharedVaultKey, useVaultKey, vaultKey } from './token-vault';
import { useConfirm } from './mcp-confirm';
import { PLUGINS_LIST_COMMAND } from './plugins';
import * as fs from 'node:fs';
import { profileModelsSignature } from './profile-models-signature';
import { changeReviewMode, readReviewMode, REVIEW_MODE_COMMAND, REVIEW_MODE_SET_COMMAND, type ReviewModeChange, type ReviewModeState } from './review-mode';
import * as os from 'node:os';
import * as path from 'node:path';
import { agentRoots, coalesce, discoverAgents, discoverSkills, nodeFs, skillRoots, type ResourceRoot } from './customizations';
import { declarationsFromSetting, fillKeylessProviders, isChatModelEntry, isRecord, projectDeclaration } from './declarations';
import { memoryBinary, memoryEnabled, restartMemory, startMemory, stopStartedMemory } from './engram-activation';
import { CONTROL_PANEL_PARTS_COMMAND, CONTROL_PANEL_PROCESSES_COMMAND, CONTROL_PANEL_STOP_COMMAND, folderBytes, readInstalledPackages, readPanelProcesses, stopPanelProcess } from './control-panel';
import { STARTUP_STATUS_COMMAND, startupStatus } from './startup-status';
import { fetchModels } from './endpoint';
import { refreshNanProviderModels, refreshStaleNanProfile, type ProviderRefreshRow } from './provider-models';
import { NAN_PROVIDER_ID } from './usage-data';
import { splitModelId } from './providerIds';
import { connectSubscription } from './login';
import { registerProviderAuthCommands } from './provider-auth';
import { mcpServersFrom, mcpCliEntryOf, mcpLoginArgs, mcpLoginEnv, storedDiscoveryOf, type McpConfigFile, type PiMcpServer } from './mcp-provider';
import { mcpServersText, mcpServersTextWithOAuthScope, normalizedServersFile, splitArguments, type McpServerSetting } from './mcpServers';
import { mcpServersTextWithAdded, mcpServersTextWithEdited, mcpServersTextWithRemoved, mcpServersTextWithProtocol, mcpServersTextWithToggled, parseKeyValueLines, serverEntry, serverFileEntry, serverNames, validateDraft, validateServerName, type AddServerDraft, type McpServerFileEntry } from './mcp-add';
import { cacheKey, cachedModels, deserialiseCache, sameIds, serialiseCache, singleFlight, storeModels, type CacheEntry } from './models-cache';
import { installPackage, packagePreviews, searchPackages } from './packages-registry';
import { checkPackageUpdates, clearPackageUpdateCache, updateCheckableSource, updatePackage, type PackageUpdateStatusRow } from './packages-updates';
import { piSessionsDir, registerAutomaticSessionsBackup, registerSessionsBackupCommands } from './sessions-backup';
import {
	DISABLED_PACKAGES_KEY,
	disablePackageSource,
	disabledRecordWithout,
	enablePackageSource,
	packageDisplayInfo,
	packageInstallPaths,
	removePackage,
	removeUndeclaredPackage,
	type DisabledRecord,
	type ManageFs,
	type PiPackageRow,
} from './packages-manage';
import { packageSkillDirs, parsePackageSource, parseSettings, piPackages, projectPackageScope, userPackageScope, type PackageReadResult, type PiPackage } from './packages-data';
import { loadPiSdk, mcpOauthModuleOf, importPiModule, sdkCandidates, type OfficialSdk } from './piSdk';
import { settingsForFolder } from './folder-trust';
import { offlineAccessScope, signsInWithOAuth } from './mcp-scopes';
import { externalProfileDir } from './profile-import';
import {
	CONNECT_PROVIDER_COMMAND,
	declarationFrom,
	modelsForConfiguration,
	readConfiguration,
	type ProviderConfiguration,
} from './providers';
import { answeringChatRows, BACKGROUND_JOBS_COMMAND, busySessions, onDidChangeBusySessions, rememberChatTranscript, liveChatServices, cancelQueuedTurns, isLearnedTerminalOnly, liveSessionCommands, onPiSessionChanged, registerPiAgent, resetChatSession, chatIsAnswering, finishedBackgroundJobs, runningBackgroundJobs, currentTodos, onDidChangeAgentWork, getSessionContext, availableThinkingLevels, compactSession, UNDO_TURN_EDITS_COMMAND_ID, undoTurnEditsCommand } from './agent';
import { absolutePathOfBeforeUriPath, beforeContentFor, PICODE_BEFORE_SCHEME } from './chat-edits';
import { registerPiCommandPromptFiles } from './commands';
import { registerWizardModelCommands } from './wizard-models';
import { mcpHealth } from './mcp-health';
import { AGENT_MODELS_COMMAND, registerAgentModelsStateCommands } from './gentle-models-ui';
import { registerInstructionsCommands } from './instructions-ui';
import { registerPiSessionsProvider } from './sessions-register';
import { setSessionGitProfile } from './session-git';
import { registerSessionBranchCommands } from './session-branch-commands';
import { registerSessionActions } from './session-actions';
import { registerReviewCommands } from './review-commands';
import { registerPlanMode } from './plan-mode-ui';
import { applyProductEnv, pointChildPiAtThisPi, subagentInjectionEnv } from './product-env';
import { explainTaskFailure } from './subagent-failure';
import { askpassEnv, startAskpassServer } from './askpass';
import { traceChildPi } from './child-trace';
import { distributionRootOf } from './distribution-root';
import { userDataPathOf } from './user-data-path';
import { registerAgentProfilesCommands } from './agent-profiles-ui';
import { gentleAgents } from './gentle-agents-store';
import { disposeResumedSessions } from './sessions-resume';
import { readInternalPiVersion, registerSetupCommands } from './onboarding';
import { registerPendingExtensions } from './import-extensions';
import { failureDetails } from './failure-details';
import { ensureGentleCompatibility, ensureProfilePackages, pinInstalledProductDependencies } from './packages-install';
import { LEFT_BEHIND_PACKAGE_NAMES } from './left-behind-packages';
import { packageWarning } from './package-warnings';
import { isCheckedPackage } from './reviewed-packages';
import { isProductPackage, PRODUCT_PACKAGES, withProductPackageVersion } from './product-packages';
import { compatibleTestedVersion, fetchAgentList, fetchTestedInner, fetchTestedVersions } from './tested-versions';
import { bundledGentleAiVersion } from './gentle-review-runtime';
import { failedVersions, pendingNpmRecovery, runJoinedNpmUpdate, runRecoverableNpmUpdate, runRecoverableRuntimeUpdate, settleUnfinishedUpdates } from './update-recovery';
import { probeEngineVersionAsync, updateEngine } from './memory-update';
import { readDefaultModel, readGit, registerStatusDataCommand, registerUsagePanelCommand } from './status-data';
import { readUsageHistory } from './usage-history';
import { refreshLiveCredentials } from './agent-profiles-live';
import { GENTLE_REVIEW_ENV, GENTLE_REVIEW_SETTING } from './gentle-review-runtime';
import { parseProviderStreamEvent, type ProviderApi } from './provider-stream';
import { STATUS_PROVIDER_SETTINGS_COMMAND, UPDATES_APPLY_COMMAND, UPDATES_CHECK_COMMAND, VOICE_CANCEL_COMMAND, VOICE_DOWNLOAD_COMMAND, VOICE_FINISH_COMMAND, VOICE_LISTEN_COMMAND, VOICE_MICROPHONES_COMMAND, VOICE_POLL_COMMAND, VOICE_REMOVE_COMMAND } from './status-contract';
import { shouldDownloadOnStart, VoiceController } from './voice-controller';
import { forkVoiceWorker } from './voice-fork';
import type { Microphone } from './voice-microphone';
import { readMicrophones, VoiceSession, type SessionEvent } from './voice-session';
import { dictationWords } from './voice-words';
import { findVoiceModel } from './voice-model';
import { installVoice, readVoiceState, removeVoice, voiceDir, voiceDownloadSize, voiceManifestFor } from './voice-install';
import { MEMORY_ENABLED_CONTEXT, registerMemoryView } from './memory-view';
import { registerTasksView } from './tasks-view';
import { isRunning, isTaskId, transcriptOf, transcriptOfJson } from './agent-transcript';
import { showAgentTranscript } from './agent-transcript-panel';
import { registerThemeGalleryCommands } from './theme-gallery';
import { chatAgentDir, internalProfileDir, PICODE_RUNTIME_SETTING, piRuntimeRoot, readRuntimeMode, sdkEntryCandidates, sessionWindow } from './runtime';
import { launchedAgents, lastActivity, type AgentState } from './agents';
import { artifactKindOf, artifactsOfTranscripts } from './artifacts';
import { showTimeMachine, startTimeMachine, TIME_MACHINE_COMMAND_ID } from './time-machine-live';
import { startUnreadChanges } from './unread-live';
import { startCloudCopies } from './cloud-copies';
import { startShareComments } from './share-comments-live';
import { bundledSkillPaths } from './bundled-skills';
import { searchSkills } from './helper-run';
import { registerStore } from './store-run';
import { startPulse } from './pulse-live';
import { OPEN_OUTSIDE_COMMAND, showOfficePreview } from './office-preview-panel';
import { readWellbeingReport } from './wellbeing-report';
import { windowSessionsReport, listSessionFiles } from './sessions-provider';
import { REASONING_SETTING, THINKING_TOGGLE_COMMAND } from './piConfig';
import { describeTargets, fetchNpmLatest, parseSnapshot, runPiUpdate, updatableTargets, UPDATES_STATE_KEY, type CandidateTarget, type UpdatesSnapshot } from './updates-check';
import { locateNpmCli } from './npm-run';
import { diffStat, DIFF_STAT_COMMAND } from './diff-stat';
import { onSlowWork, recordTiming, timed, timingReport } from './perf-timings';
import { modelPricing, type PiModelCost } from './model-info';
import { worktreeOfChatKey } from './session-branch-commands';
import { setCommandOutputSink } from './command-output';

/**
 * PiCode's bridge, living **inside the core**.
 *
 * ## Why this is an extension at all, and why that is not a contradiction
 *
 * The rule is that PiCode has no extension of its own — no surface beside the editor. This
 * is not that: everything under `vscode/extensions/` **is** the core. These extensions are
 * compiled with the editor, ship inside the binary, and are how VS Code itself puts
 * anything that needs Node in its place (`git`, `github-authentication`, …).
 *
 * That is the problem this file solves. The workbench renderer has no Node, so it cannot
 * read pi's profile or call a provider's API; the extension host has Node and is part of the
 * build. So the *runtime* side of pi lives here, while every **surface** stays in Chat.
 *
 * ## What this first piece does
 *
 * It makes **pi's models appear in the editor's own model list** — the window that until now
 * only knew about Copilot's. Providers get there two ways, and both end in the profile PiCode
 * owns (`data/pi-agent`), which is what makes the editor's list and pi's own runtime agree:
 *
 * - the **lines the owner writes in the settings list** under Chat (`omni | <address> |
 *   <dialect> | <key>`), declared in place with the editor's own list widget, and
 * - the **editor's own provider form**, whose fields are the ones the manifest declares and
 *   whose key the editor keeps as a secret.
 *
 * It does not draw anything: no panel, no tab, no settings of its own — and no chain of
 * dialogs either, which is what the first version of this flow had.
 */

/** The vendor this extension registers with the editor. */
const VENDOR = 'picode';

/* ------------------------------------------------------------------ *
 * Where pi's profile is
 * ------------------------------------------------------------------ */

/**
 * PiCode's own profile directory.
 *
 * Derived from the editor's own location rather than configured, because there is only one
 * answer and a wrong one would read somebody else's models: the application lives at
 * `<root>/resources/app`, so two levels up is the distribution (the repository itself in a dev
 * run), and the profile is `<root>/data/pi-agent` — the same directory `instance.ts` resolves for
 * the host. **Nothing outside PiCode is ever read.**
 */
/** The distribution root: `<root>` in a pack, the repository in a dev run (`distribution-root.ts`). */
function distributionRoot(_extensionUri: vscode.Uri): string {
	return distributionRootOf(vscode.env.appRoot);
}

/**
 * PiCode's own profile — the only thing this function can mean. It is the write target of
 * everything PiCode projects for pi, whatever pi is running (see `runtime.ts`); the chat's
 * agent directory follows the runtime choice instead and comes from `chatAgentDir`.
 */
function profileDirectory(extensionUri: vscode.Uri): string {
	return internalProfileDir(distributionRoot(extensionUri));
}

/* ------------------------------------------------------------------ *
 * pi's models, as the editor needs to see them
 * ------------------------------------------------------------------ */

/** One model as pi's `models.json` declares it. */
interface PiModelEntry {
	readonly id: string;
	readonly name?: string;
	readonly contextWindow?: number;
	readonly maxTokens?: number;
	readonly reasoning?: boolean;
	readonly cost?: PiModelCost;
	readonly input?: readonly string[];
	/** Per-model API override pi understands (NaN's GPT models use `openai-responses` for tools). */
	readonly api?: string;
	/** PiCode's own: NaN's service says this per model, and pi's schema has no field for it. */
	readonly toolCalling?: boolean;
}

/** One provider as pi's `models.json` declares it. */
interface PiProviderEntry {
	readonly baseUrl?: string;
	readonly api?: string;
	readonly apiKey?: string;
	readonly models?: readonly PiModelEntry[];
}

interface PiModelsFile {
	readonly providers?: Record<string, PiProviderEntry>;
}

function readModelsFile(profile: string): PiModelsFile | undefined {
	try {
		const text = fs.readFileSync(path.join(profile, 'models.json'), 'utf8');
		const parsed: unknown = JSON.parse(text);
		return typeof parsed === 'object' && parsed !== null ? (parsed as PiModelsFile) : undefined;
	} catch {
		// A missing or broken file is "no models", not a crash: the first run has no file at
		// all, and the editor asks for models before anybody has connected anything.
		return undefined;
	}
}

/**
 * pi's models, in the shape the editor's model list wants.
 *
 * The id is qualified with the provider (`omni/anthropic/claude-sonnet-4`) because two
 * providers can offer the same model name, and the response call has to know which one to
 * reach. `family` is what the editor groups by, so it carries the provider too.
 */
function toChatInformation(models: PiModelsFile): vscode.LanguageModelChatInformation[] {
	const out: vscode.LanguageModelChatInformation[] = [];
	for (const [providerId, provider] of Object.entries(models.providers ?? {})) {
		for (const model of provider.models ?? []) {
			if (typeof model.id !== 'string' || model.id.length === 0 || !isChatModelEntry(model)) {
				continue;
			}
			out.push({
				id: `${providerId}/${model.id}`,
				name: model.name ?? model.id,
				family: providerId,
				version: '1',
				// pi's own defaults when the entry does not say, so the editor's budget is never
				// zero — a zero budget is read as "cannot be used".
				maxInputTokens: model.contextWindow ?? 128000,
				maxOutputTokens: model.maxTokens ?? 16384,
				detail: providerId,
				// What the model takes is what the entry says, not a blanket yes: a model with
				// `input: ["text"]` does not look at pictures.
				capabilities: { toolCalling: model.toolCalling !== false, imageInput: (model.input ?? []).includes('image') },
				...modelPricing(model.cost),
			});
		}
	}
	return out;
}


/* ------------------------------------------------------------------ *
 * The MCP servers pi runs
 * ------------------------------------------------------------------ */

/** Where pi's own MCP file lives, inside PiCode's profile. */
function mcpServersFile(profile: string): string {
	return path.join(profile, 'mcp.json');
}

/**
 * Writes the MCP servers the owner declared, in the shape pi's own MCP reads.
 *
 * The setting is the surface and this file is the projection, the same arrangement the model
 * providers use: what the owner fills in the form becomes what pi reads. The write is skipped when
 * the file already says exactly this, because activation and every settings change call it.
 *
 * Nothing is installed beside it: this is the file pi's own MCP reads, by name and shape. Whether
 * the editor's chat sessions reach it is a separate question.
 */
function writeMcpServers(profile: string, servers: readonly McpServerSetting[]): void {
	const file = mcpServersFile(profile);
	const text = mcpServersText(readJsonFile(file), servers);
	try {
		if (fs.readFileSync(file, 'utf8') === text) {
			return;
		}
	} catch {
		// No file yet: the first time a server is declared.
	}
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, text, { mode: 0o600 });
}

/**
 * The file's content as an object, or `undefined` when there is none, it is broken, or it is not an
 * object.
 *
 * Every entry comes back **normalized** (`mcpServers.ts`): a file that arrived with the old
 * adapter's `auth: "oauth"` / `oauth: false` is healed by the next write, which is what makes the
 * entries usable by pi's own MCP. It happens here, where the file is read for writing, so both
 * writers inherit it — the settings row's and the Add Server flow's.
 */
function readJsonFile(file: string): Record<string, unknown> | undefined {
	try {
		const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
			? normalizedServersFile(parsed as Record<string, unknown>, isExistingFile)
			: undefined;
	} catch {
		return undefined;
	}
}

/** Whether a local server's command is a program file on disk (a path with spaces stays whole). */
function isExistingFile(candidate: string): boolean {
	try {
		return fs.statSync(candidate).isFile();
	} catch {
		return false;
	}
}

/** The servers the settings declare. */
function declaredMcpServers(): McpServerSetting[] {	const configured = vscode.workspace.getConfiguration('picode').get<McpServerSetting[]>('mcp.servers');
	return Array.isArray(configured) ? configured : [];
}

/** Writes the servers pi reads. Nothing is installed beside it: the file is pi's own. */
function applyMcpServers(profile: string): void {
	writeMcpServers(profile, declaredMcpServers());
}

/** How long the metadata lookup before a sign-in may take: it is a hint, not the sign-in itself. */
const MCP_DISCOVERY_TIMEOUT_MS = 15_000;

/**
 * Makes a sign-in durable before it starts, when the server's own metadata allows it.
 *
 * A remote server whose authorization server can issue a refresh token is asked for
 * `offline_access` (`mcp-scopes.ts` says why), so the credential pi stores can be renewed instead
 * of being asked for again the hour it expires. The discovery for that is pi's own: what it cached
 * beside the server's sign-in, or — for a server never contacted — pi's own
 * `discoverOAuthServerInfo`, loaded from the same install as the SDK entry.
 *
 * Best-effort by construction: this only changes what a sign-in asks for, so a lookup that fails
 * must leave the sign-in exactly as it was rather than block it.
 */
async function ensureSignInCanBeRenewed(profile: string, server: string, sdkEntry: string): Promise<void> {
	try {
		const file = mcpServersFile(profile);
		const existing = readJsonFile(file);
		const servers = isRecord(existing) && isRecord(existing['mcpServers']) ? existing['mcpServers'] : undefined;
		const entry = servers !== undefined && isRecord(servers[server]) ? servers[server] : undefined;
		// A local server, or one that authenticates itself with its own headers, has no OAuth sign-in
		// to make durable — pi would not even open a browser for it.
		if (entry === undefined || !signsInWithOAuth(entry)) {
			return;
		}
		const url = entry['url'] as string;
		let authText: string | undefined;
		try {
			authText = fs.readFileSync(path.join(profile, 'mcp-auth.json'), 'utf8');
		} catch {
			authText = undefined;
		}
		let discovery: unknown = storedDiscoveryOf(authText === undefined ? undefined : { text: authText }, server, url);
		if (discovery === undefined) {
			const module = mcpOauthModuleOf(sdkEntry);
			if (module !== undefined) {
				const loaded = await importPiModule<{ discoverOAuthServerInfo?: (serverUrl: string, options?: { signal?: AbortSignal }) => Promise<unknown> }>(module);
				discovery = await loaded.discoverOAuthServerInfo?.(url, { signal: AbortSignal.timeout(MCP_DISCOVERY_TIMEOUT_MS) });
			}
		}
		const scope = offlineAccessScope(isRecord(entry['oauth']) ? entry['oauth']['scope'] : undefined, discovery);
		if (scope === undefined) {
			return;
		}
		const text = mcpServersTextWithOAuthScope(existing, server, scope);
		if (text !== undefined) {
			fs.writeFileSync(file, text, { mode: 0o600 });
		}
	} catch {
		// A sign-in that cannot be improved is still a sign-in.
	}
}

/**
 * Asks the owner what the new server is, one quick pick at a time, and writes it into the
 * profile's `mcp.json` — the same file the management page's MCP section lists.
 *
 * Every step can be cancelled, and a cancellation ends the flow quietly: an `undefined` answer
 * is not an error. The name is checked as it is typed, and a name the file already holds is
 * overwritten only after the owner says so. The project's `.pi/mcp.json` is deliberately out
 * of reach here: the profile is the one file every window and every pi session agrees on.
 *
 * A failure is **not** rethrown: the core's button falls back to the editor's own add flow
 * when this command rejects, and that flow writes a file pi never reads. The failure is said
 * here instead, and the file is left as it was.
 */
async function addMcpServer(profile: string): Promise<void> {
	const file = mcpServersFile(profile);
	const existing = readJsonFile(file);

	const name = (await vscode.window.showInputBox({
		prompt: vscode.l10n.t('Name of the MCP server'),
		placeHolder: 'my-server',
		validateInput: validateServerName,
	}))?.trim();
	if (name === undefined || name.length === 0) {
		return;
	}
	if (serverNames(existing).includes(name)) {
		const overwrite = await vscode.window.showQuickPick([vscode.l10n.t('Overwrite it'), vscode.l10n.t('Cancel')], {
			placeHolder: vscode.l10n.t('An MCP server named "{0}" is already in your profile', name),
		});
		if (overwrite !== vscode.l10n.t('Overwrite it')) {
			return;
		}
	}

	const picked = await vscode.window.showQuickPick(['stdio', 'http'], {
		placeHolder: vscode.l10n.t('How the server is reached: a local command or a remote URL'),
	});
	if (picked === undefined) {
		return;
	}
	const transport: AddServerDraft['transport'] = picked === 'http' ? 'http' : 'stdio';

	let draft: AddServerDraft;
	if (transport === 'stdio') {
		const command = (await vscode.window.showInputBox({
			prompt: vscode.l10n.t('Command that starts the server'),
			placeHolder: 'npx -y some-mcp-server',
		}))?.trim();
		if (command === undefined || command.length === 0) {
			return;
		}
		const argsText = await vscode.window.showInputBox({
			prompt: vscode.l10n.t('Arguments of the command, separated by spaces; quote one that holds spaces (optional)'),
			placeHolder: '--port 3000',
		});
		if (argsText === undefined) {
			return;
		}
		const env = await collectKeyValueLines(vscode.l10n.t('Environment variable of the server'));
		if (env === undefined) {
			return;
		}
		draft = { name, transport, command, args: splitArguments(argsText), ...env };
	} else {
		const url = (await vscode.window.showInputBox({
			prompt: vscode.l10n.t('URL of the server'),
			placeHolder: 'https://example.test/mcp',
		}))?.trim();
		if (url === undefined || url.length === 0) {
			return;
		}
		const headers = await collectKeyValueLines(vscode.l10n.t('Header sent to the server'));
		if (headers === undefined) {
			return;
		}
		draft = { name, transport, url, ...headers };
	}

	const problems = validateDraft(draft);
	if (problems.length > 0) {
		// Everything above was validated as it was asked; this is the net under it.
		void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: the server is not complete — {0}', problems.join(' ')));
		return;
	}

	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, mcpServersTextWithAdded(existing, draft), { mode: 0o600 });

	// The list repaints itself through the file watcher: pi reads the server from the file, so
	// nothing else has to be told that one was added.
	void vscode.window.showInformationMessage(vscode.l10n.t('MCP server {0} added to PiCode. It will appear in the list.', name));
}

/** Every file the MCP section's pi servers can live in, in the order `mcpServersFrom` reads them: profile first, then each folder. */
function piMcpServerFiles(profile: string): string[] {
	return [path.join(profile, 'mcp.json'), ...workspaceFolderPaths().map(folder => path.join(folder, '.pi', 'mcp.json'))];
}

/**
 * The file whose entry is the one pi actually runs for a server, or `undefined` when no file
 * holds it. The files are read profile-first and a later file's entry of the same name replaces
 * the earlier one (`mcp-provider.ts`), so the **last** file that declares the name is the
 * effective one — the same reading the list itself answers with.
 */
function locateMcpServerFile(profile: string, name: string): string | undefined {
	let found: string | undefined;
	for (const file of piMcpServerFiles(profile)) {
		const existing = readJsonFile(file);
		if (existing !== undefined && serverNames(existing).includes(name)) {
			found = file;
		}
	}
	return found;
}

/** The command's entry point: the page hands the server's name over; without one, the owner picks it. */
async function editMcpServerCommand(profile: string, name?: string): Promise<string | undefined> {
	const picked = name ?? await pickPiMcpServerName(profile, vscode.l10n.t('Which MCP server to edit'));
	if (picked === undefined) {
		return undefined;
	}
	const file = locateMcpServerFile(profile, picked);
	if (file === undefined) {
		void vscode.window.showWarningMessage(vscode.l10n.t('PiCode: there is no MCP server named "{0}" any more.', picked));
		return undefined;
	}
	await editMcpServer(file, picked);
	return picked;
}

/**
 * Asks what one existing server should say now and writes the entry back into the file that
 * holds it — the same file the list reads, in the shape pi's own MCP documents.
 *
 * The name is kept: it is the entry's key and the identity the page handed over. Everything
 * else starts prefilled from the entry as it is now, and every step can be cancelled. A failure
 * is said here and the file is left as it was, for the same reason `addMcpServer` never rejects.
 */
async function editMcpServer(file: string, name: string): Promise<void> {
	const existing = readJsonFile(file) ?? {};
	const current = serverEntry(existing, name);

	// The transport the entry says now is offered first, so accepting the pick keeps it.
	const transports = current !== undefined && 'command' in current ? ['stdio', 'http'] : ['http', 'stdio'];
	const picked = await vscode.window.showQuickPick(transports, {
		placeHolder: vscode.l10n.t('How "{0}" is reached: a local command or a remote URL', name),
	});
	if (picked === undefined) {
		return;
	}
	const transport: AddServerDraft['transport'] = picked === 'http' ? 'http' : 'stdio';

	let entry: McpServerFileEntry;
	if (transport === 'stdio') {
		const command = (await vscode.window.showInputBox({
			prompt: vscode.l10n.t('Command that starts the server'),
			placeHolder: 'npx -y some-mcp-server',
			value: current !== undefined && 'command' in current ? current.command : undefined,
		}))?.trim();
		if (command === undefined || command.length === 0) {
			return;
		}
		const argsText = await vscode.window.showInputBox({
			prompt: vscode.l10n.t('Arguments of the command, separated by spaces; quote one that holds spaces (optional)'),
			placeHolder: '--port 3000',
			value: current !== undefined && 'command' in current && current.args.length > 0 ? current.args.join(' ') : undefined,
		});
		if (argsText === undefined) {
			return;
		}
		const env = await collectKeyValueLines(vscode.l10n.t('Environment variable of the server'), current !== undefined && 'command' in current ? { ...current.env } as Record<string, string> : undefined);
		if (env === undefined) {
			return;
		}
		entry = serverFileEntry({ name, transport, command, args: splitArguments(argsText), ...env });
	} else {
		const url = (await vscode.window.showInputBox({
			prompt: vscode.l10n.t('URL of the server'),
			placeHolder: 'https://example.test/mcp',
			value: current !== undefined && 'url' in current ? current.url : undefined,
		}))?.trim();
		if (url === undefined || url.length === 0) {
			return;
		}
		const headers = await collectKeyValueLines(vscode.l10n.t('Header sent to the server'), current !== undefined && 'url' in current ? { ...current.headers } : undefined);
		if (headers === undefined) {
			return;
		}
		entry = serverFileEntry({ name, transport, url, ...headers });
	}

	const problems = validateDraft({ ...entry, name, transport });
	if (problems.length > 0) {
		// Everything above was validated as it was asked; this is the net under it.
		void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: the server is not complete — {0}', problems.join(' ')));
		return;
	}

	// The file may have changed under the flow; what is on disk now decides whether the entry is
	// still there to be edited. Rewriting from a stale read would resurrect a removed entry.
	const text = mcpServersTextWithEdited(readJsonFile(file) ?? {}, name, entry);
	if (text === undefined) {
		void vscode.window.showWarningMessage(vscode.l10n.t('PiCode: there is no MCP server named "{0}" any more.', name));
		return;
	}
	fs.writeFileSync(file, text, { mode: 0o600 });
	void vscode.window.showInformationMessage(vscode.l10n.t('MCP server {0} updated in PiCode. It will appear in the list.', name));
}

/** The command's entry point: the page hands the server's name over; without one, the owner picks it. */
async function removeMcpServerCommand(profile: string, name?: string): Promise<void> {
	const picked = name ?? await pickPiMcpServerName(profile, vscode.l10n.t('Which MCP server to remove'));
	if (picked === undefined) {
		return;
	}
	const file = locateMcpServerFile(profile, picked);
	if (file === undefined) {
		void vscode.window.showWarningMessage(vscode.l10n.t('PiCode: there is no MCP server named "{0}" any more.', picked));
		return;
	}

	// Where the entry lives, in the words of the person reading the question: the path is PiCode's own
	// business, and the scope is what decides whether removing it affects this project or everything.
	const inProject = path.basename(path.dirname(file)) === '.pi';
	const removeLabel = vscode.l10n.t('Remove');
	const confirmed = await vscode.window.showWarningMessage(inProject
		? vscode.l10n.t('Remove the MCP server "{0}" from PiCode? It is declared in this project.', picked)
		: vscode.l10n.t('Remove the MCP server "{0}" from PiCode? It is declared in your profile.', picked), { modal: true }, removeLabel);
	if (confirmed !== removeLabel) {
		return;
	}

	const text = mcpServersTextWithRemoved(readJsonFile(file) ?? {}, picked);
	if (text === undefined) {
		void vscode.window.showWarningMessage(vscode.l10n.t('PiCode: there is no MCP server named "{0}" any more.', picked));
		return;
	}
	fs.writeFileSync(file, text, { mode: 0o600 });
	void vscode.window.showInformationMessage(vscode.l10n.t('MCP server {0} removed from PiCode.', picked));
}

/** Every server name the files hold, in the order pi reads them, for the pick that runs without a name. */
async function pickPiMcpServerName(profile: string, subject: string): Promise<string | undefined> {
	const names = new Set<string>();
	for (const file of piMcpServerFiles(profile)) {
		for (const name of serverNames(readJsonFile(file) ?? {})) {
			names.add(name);
		}
	}
	if (names.size === 0) {
		void vscode.window.showInformationMessage(vscode.l10n.t('There are no MCP servers to edit.'));
		return undefined;
	}
	return vscode.window.showQuickPick([...names], { placeHolder: subject });
}

/**
 * Asks for `KEY=VALUE` lines one at a time — the editor's input box is single-line — until an
 * empty answer ends it. A malformed line is said inline and asked again. `undefined` is a
 * cancellation; an empty record is "none".
 *
 * `initial` prefills the list with what the entry already said, so an edit starts from what is
 * there rather than from a blank sheet.
 */
async function collectKeyValueLines(subject: string, initial?: Record<string, string>): Promise<Record<string, string> | undefined> {
	const lines: string[] = Object.entries(initial ?? {}).map(([key, value]) => `${key}=${value}`);
	for (;;) {
		const line = await vscode.window.showInputBox({
			prompt: lines.length === 0
				? vscode.l10n.t('{0} as KEY=VALUE', subject)
				: vscode.l10n.t('{0} as KEY=VALUE — leave empty to finish', subject),
			placeHolder: 'KEY=VALUE',
			validateInput: value => value.trim().length === 0 || parseKeyValueLines([value]).malformed.length === 0
				? undefined
				: vscode.l10n.t('Use KEY=VALUE, for example TOKEN=abc.'),
		});
		if (line === undefined) {
			return undefined;
		}
		const trimmed = line.trim();
		if (trimmed.length === 0) {
			return parseKeyValueLines(lines).values;
		}
		lines.push(trimmed);
	}
}

/* ------------------------------------------------------------------ *
 * The chat's management page: pi's own data
 * ------------------------------------------------------------------ */

/**
 * The packages pi has installed, asked for by the chat's page.
 *
 * A **contract**, not a contribution: the editor's own plugin discovery calls this command and gets
 * pi's real list back, so the page never hardcodes a pi path — the profile in force is resolved
 * here, where the runtime choice is known (`runtime.ts`).
 */
export const PACKAGES_COMMAND = 'picode.setup.packages';

/**
 * The Packages section's catalog: what npm says about packages tagged with pi's keywords —
 * the very list `pi.build/packages` renders, asked straight from npm's search endpoint (pi.dev
 * has no public API of its own). A **contract**, like `PACKAGES_COMMAND` above: the page
 * calls it programmatically, with the owner's query as an optional string argument.
 */
export const PACKAGES_SEARCH_COMMAND = 'picode.packages.search';

/** The previews of the catalog rows on screen, by package name. A **contract** with the browse list. */
export const PACKAGES_PREVIEWS_COMMAND = 'picode.packages.previews';

/**
 * The Packages section's install: pi's own installer, run into the profile in force. A
 * **contract** like the search: the page hands the target the owner chose (an npm name or a
 * git URL) and shows the one sentence this answers.
 */
export const PACKAGES_INSTALL_COMMAND = 'picode.packages.install';

/**
 * The Packages section's disable: pi has no per-package disable of its own — the
 * `packages` array of a settings file is a plain list of source strings — so this takes the
 * declaration out of the settings file that spells it (profile or workspace), keeps the
 * package's files where pi installed them, and remembers the source per profile so the
 * listing can still show the row and {@link PACKAGES_ENABLE_COMMAND} can restore it. A
 * **contract**, like the search and the install: the page hands the source to disable and
 * shows the one sentence this answers.
 */
export const PACKAGES_DISABLE_COMMAND = 'picode.packages.disable';

/**
 * The Packages section's enable: the declaration goes back into the profile settings file
 * and the source leaves the disabled record; a package whose files are gone on disk is
 * installed again through the same flow {@link PACKAGES_INSTALL_COMMAND} uses. A
 * **contract**, like the disable.
 */
export const PACKAGES_ENABLE_COMMAND = 'picode.packages.enable';

/**
 * The Packages section's uninstall: pi's own `pi remove`, run into the profile in force the
 * same way the installer runs `pi install`, with the source dropped from the disabled record.
 * The confirmation is the page's to ask; this command performs. A **contract**, like the
 * disable and the enable.
 */
export const PACKAGES_UNINSTALL_COMMAND = 'picode.packages.uninstall';
/** Removes a package folder no declaration names: the row the page lists with only Reinstall. */
export const PACKAGES_REMOVE_UNDECLARED_COMMAND = 'picode.packages.removeUndeclared';

/**
 * The Packages section's update **check**: for every installed package, whether npm's registry
 * knows a newer version. A row that is behind is told so, with the version it is behind to; a
 * git or local one is told npm cannot say; a current one says nothing. The check runs after
 * the page has rendered and carries its own ten-minute cache, so refreshing never hammers the
 * registry. A **contract**, like the listing above.
 */
export const PACKAGES_UPDATES_CHECK_COMMAND = 'picode.packages.updatesCheck';

/**
 * The Packages section's update: one package taken to the newest version npm knows, run on the
 * profile in force through `npm-run.ts`'s shell-free planner — the click on a row that says it
 * is behind, not a reinstall by hand. A **contract**, like the other package commands.
 */
export const PACKAGES_UPDATE_COMMAND = 'picode.packages.update';

/**
 * The MCP section's "Add Server", which the core invokes: it asks this connector for the new
 * server instead of the editor's own add flow, because the servers this page lists live in
 * pi's own `mcp.json` — the editor's flow would write a file pi never reads.
 */
export const ADD_MCP_SERVER_COMMAND = 'picode.mcp.addServer';

/**
 * The MCP section's "Edit Server" for a server pi provides: the page hands the server's name
 * over and this connector asks what the entry should say now, writing it back into the file
 * that holds it — the profile's `mcp.json` or a project's `.pi/mcp.json`. Like "Add Server",
 * it exists because the editor's own edit flows open files pi never reads.
 */
export const EDIT_MCP_SERVER_COMMAND = 'picode.mcp.editServer';

/**
 * The MCP section's "Remove Server" for a server pi provides: the page hands the server's name
 * over, this connector asks the owner to confirm, and the entry leaves the file that holds it.
 * A **contract** like {@link EDIT_MCP_SERVER_COMMAND}.
 */
export const REMOVE_MCP_SERVER_COMMAND = 'picode.mcp.removeServer';

/**
 * The MCP switch, run from the status panel's rows: pi reads `enabled` in the file that holds the
 * entry, so flipping it turns a server off without losing it.
 *
 * The panel is the only place a switched-off server is still listed — the MCP page stops offering it
 * the moment it is off (`mcp-provider.ts`), by design — which is why its rows are the switch. A
 * **contract** like {@link CHECK_MCP_SERVER_COMMAND}.
 */
export const TOGGLE_MCP_SERVER_COMMAND = 'picode.mcp.toggleServer';
/** Asks one server for MCP's newest revision from the start, or hands the choice back to pi. */
export const MCP_PROTOCOL_COMMAND = 'picode.mcp.setProtocol';

/**
 * The MCP sign-in, run from the status panel's "needs sign-in" row and the MCP page's Sign in
 * button: it starts pi's own `mcp login <server>` pointed at PiCode's own profile, so the
 * credential lands in `<app>/data/pi-agent/mcp-auth.json` — the file the sign-in rows read.
 *
 * The click that fixes a server is deliberately **not** the switch: a row that needs sign-in
 * signs in, and switching it off stays on the MCP page through {@link TOGGLE_MCP_SERVER_COMMAND}.
 */
export const SIGN_IN_MCP_SERVER_COMMAND = 'picode.mcp.signInServer';

/** How long the editor lets pi's login wait for the browser before the child is stopped. pi's own default is 300 s (`mcp login --timeout`); the slack is pi's own shutdown. */
const MCP_LOGIN_TIMEOUT_MS = 330_000;

/** The id the servers below are registered under; it must match the manifest's contribution. */
const MCP_PROVIDER_ID = 'pi';

/**
 * How long the watchers wait before telling the chat that something changed.
 *
 * A save fires one event per file and a `git checkout` fires dozens; the chat re-reads and re-lists
 * on every one of them, and the run the events were coalesced into reads what is on disk at that
 * moment anyway (`customizations.ts`) — so a short wait loses nothing and saves a burst of work.
 */
const CUSTOMIZATIONS_WAIT_MS = 250;

/**
 * A resource as the chat's prompt-file host reads it.
 *
 * The declared shape is `ChatResource` (`uri`, `when`, `sessionTypes`), but the host also reads
 * `name` and `description` off what a provider returns — `mainThreadChatAgents2` maps them into
 * `IPromptFileResource` — so they travel with the resource. The `source` a provider would declare
 * is **not** part of that crossing: it is lost in the extension host, and the files land as
 * extension-provided customizations whoever they came from.
 */
interface NamedChatResource extends vscode.ChatResource {
	readonly name: string;
	readonly description?: string;
}

/** The workspace folders, as plain paths: pi's project resources live under `<folder>/.pi`. */
function workspaceFolderPaths(): string[] {
	return (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
}

/**
 * The profile **in force**, exactly as the status view resolves it.
 *
 * The internal pi keeps everything in PiCode's own profile; the external one keeps its own on the
 * machine and this editor only reads it. Reading PiCode's own profile under an external runtime
 * would list another pi's agents as if they were the running one's.
 */
function profileInForce(): string {
	return readRuntimeMode() === 'external' ? externalProfileDir() : profileDirectory(requireProfileUri());
}

/** The directory holding the bundled pi runtime's `node_modules` — what npm reinstalls into. */
function piRuntimeDir(): string {
	return piRuntimeRoot(distributionRoot(requireProfileUri()));
}

/** The bundled pi CLI's entry script; a path that does not exist when the runtime is absent. */
function piCliEntry(): string {
	return path.join(piRuntimeDir(), 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'cli.js');
}

/**
 * The sentence a package action gives back when the profile in force is not PiCode's to write.
 *
 * With PiCode's own pi every write belongs here. With the machine's it never does: that pi and its
 * packages are the owner's, the setting that selects it says PiCode "uses it and never changes it",
 * and the whole product is built around writing inside its own profile only. The page keeps listing
 * them — reading is what the external mode is for — so what stops is the actions, not the list.
 */
function externalProfileRefusal(): string | undefined {
	if (readRuntimeMode() !== 'external') {
		return undefined;
	}
	return vscode.l10n.t('The agent installed on your computer keeps its own packages, and PiCode never writes to them. Manage them there.');
}

/**
 * The npm project an npm-declared package is installed in — the directory npm runs over when
 * the package is updated: `<profile>/npm`, or a trusted workspace's `<folder>/.pi/npm` when
 * that is where the package was found. An unspellable source answers the profile's, which is
 * where the updater's own refusal sentences come from instead of a wrong install root.
 */
/**
 * After a package update, offers the changelog the package ships (pi 1.5 reads the same
 * `CHANGELOG.md`), so what changed is one click away instead of a search on the registry.
 * Packages without one say nothing.
 */
function offerChangelog(name: string, profileDir: string): void {
	for (const scope of packageScopes(profileDir)) {
		const changelog = path.join(scope.npmRoot, name, 'CHANGELOG.md');
		if (fs.existsSync(changelog)) {
			void vscode.window.showInformationMessage(vscode.l10n.t('Package {0} updated to the latest version.', name), vscode.l10n.t('What’s new')).then(choice => {
				if (choice !== undefined) {
					void vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.file(changelog)).then(undefined, () => vscode.commands.executeCommand('vscode.open', vscode.Uri.file(changelog)));
				}
			});
			return;
		}
	}
}

function npmProjectFor(source: string, profileDir: string): string {
	const parsed = parsePackageSource(source);
	if (parsed !== undefined && parsed.kind === 'npm') {
		for (const scope of packageScopes(profileDir)) {
			if (fs.existsSync(path.join(scope.npmRoot, parsed.name))) {
				return path.dirname(scope.npmRoot);
			}
		}
	}
	return path.join(profileDir, 'npm');
}


/** A file's text, or `undefined` when it is not there. */
function readTextFile(file: string): string | undefined {
	try {
		return fs.readFileSync(file, 'utf8');
	} catch {
		return undefined;
	}
}

/**
 * The package scopes of the current window.
 *
 * A project's declarations are read only while the folder is **trusted**: pi itself throws its
 * project settings away when it is not (`SettingsManager.loadFromStorage`), so listing a project's
 * packages in an untrusted window would show packages pi is not loading.
 */
function packageScopes(profileDir: string): ReturnType<typeof userPackageScope>[] {
	const scopes = [userPackageScope(profileDir, parseSettings(readTextFile(path.join(profileDir, 'settings.json'))))];
	if (vscode.workspace.isTrusted) {
		for (const folder of workspaceFolderPaths()) {
			scopes.push(projectPackageScope(folder, parseSettings(readTextFile(path.join(folder, '.pi', 'settings.json')))));
		}
	}
	return scopes;
}

/**
 * Every problem reported once per session.
 *
 * An entry that could not be read is said out loud — an empty list and a broken file look the same
 * on the page, and only one of them is worth acting on — but the listing runs on every open of the
 * page, so the same line is not repeated until the window is reloaded.
 */
const reportedProblems = new Set<string>();

function report(line: string): void {
	if (!reportedProblems.has(line)) {
		reportedProblems.add(line);
		console.error(`[pi] ${line}`);
	}
}

/** The `mcp.json` files of the current window: pi's own, then each folder's project file. */
function mcpConfigFiles(profileDir: string): McpConfigFile[] {
	const files: McpConfigFile[] = [];
	const add = (file: string, source: 'user' | 'local'): void => {
		const text = readTextFile(file);
		if (text !== undefined) {
			files.push({ path: file, text, source });
		}
	};
	add(path.join(profileDir, 'mcp.json'), 'user');
	for (const folder of vscode.workspace.isTrusted ? workspaceFolderPaths() : []) {
		add(path.join(folder, '.pi', 'mcp.json'), 'local');
	}
	return files;
}

/** One server as the editor's own definition, which is what its MCP list renders. */
function mcpDefinition(server: PiMcpServer): vscode.McpServerDefinition {
	if (server.kind === 'stdio') {
		// No `cwd`: the editor starts a local server in the workspace folder, which is where pi runs
		// one too.
		return new vscode.McpStdioServerDefinition(server.label, server.command, [...server.args], { ...server.env });
	}
	return new vscode.McpHttpServerDefinition(server.label, vscode.Uri.parse(server.url), { ...server.headers });
}

/**
 * Registers pi's own data with the chat's management page: agents, skills, MCP servers and the
 * package list.
 *
 * Everything is read from disk on every call — no snapshot is kept of what the files said — and the
 * three watchers below are only a hint that the answer changed. The one thing kept is the package
 * read, which walks `node_modules`; the watchers drop it, so it is never staler than the events.
 *
 * The package commands also take the extension context's global state: the disabled-packages
 * record lives there, keyed per profile directory, the same way `registerSetupCommands` keeps
 * its state.
 */
/**
 * The slash commands of pi's session, for the customization list of a conversation opened from the
 * Sessions panel. That session type answers its own list instead of the prompt files the live chat
 * reads, and until commands were added to it those conversations offered skills and nothing else
 * (`/export`, `/compact`… were missing). Set when the commands register.
 */
let piCommandResources: (() => Promise<readonly vscode.ChatResource[]>) | undefined;

function registerCustomizations(globalState: vscode.Memento): vscode.Disposable[] {
	const changed = new vscode.EventEmitter<void>();
	const fsReader = nodeFs();
	const disposables: vscode.Disposable[] = [changed];

	/** The last package read, and what it was read from: a runtime or folder change reads again. */
	let packages: { readonly from: string; readonly value: PackageReadResult } | undefined;
	const readPackages = (): PackageReadResult => {
		const profileDir = profileInForce();
		const from = [profileDir, String(vscode.workspace.isTrusted), ...workspaceFolderPaths()].join('\u0000');
		if (packages?.from !== from) {
			const value = piPackages(packageScopes(profileDir), fsReader);
			for (const line of value.unresolved) {
				report(`packages: ${line}`);
			}
			packages = { from, value };
		}
		return packages.value;
	};

	// The one run a burst of file events collapses into. The package read is dropped first: a change
	// that reaches the page has to be a change the listing can see.
	const fire = coalesce(CUSTOMIZATIONS_WAIT_MS, (run, delayMs) => { setTimeout(run, delayMs); }, () => {
		packages = undefined;
		changed.fire();
	});

	/** Tells the chat that a directory it lists changed, and releases the watcher with the rest. */
	const watch = (base: string, pattern: string): void => {
		const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(base), pattern));
		disposables.push(watcher, watcher.onDidCreate(fire), watcher.onDidDelete(fire), watcher.onDidChange(fire));
	};

	/** The disabled packages, as the global state holds them: one source list per profile directory. */
	const readDisabledRecord = (): DisabledRecord => {
		const record = globalState.get<DisabledRecord>(DISABLED_PACKAGES_KEY);
		return typeof record === 'object' && record !== null ? record : {};
	};
	const writeDisabledRecord = (record: DisabledRecord): void => {
		void globalState.update(DISABLED_PACKAGES_KEY, { ...record });
	};

	/** The filesystem the package flows run against: the window's real one, nothing beside it. */
	const manageFs: ManageFs = {
		readText: readTextFile,
		writeText: (file, text) => fs.writeFileSync(file, text),
		exists: file => fs.existsSync(file),
	};

	/** The folders the project scope reads, empty while the window is untrusted — like the listing. */
	const trustedWorkspaceDirs = (): string[] => (vscode.workspace.isTrusted ? workspaceFolderPaths() : []);

	const agentsProvider: vscode.ChatCustomAgentProvider = {
		onDidChangeCustomAgents: changed.event,
		provideCustomAgents: (): NamedChatResource[] => timed('agents: listing', () => discoverAgents(agentRoots(profileInForce(), trustedWorkspaceDirs()), fsReader))
			.map(agent => ({ uri: vscode.Uri.file(agent.file), name: agent.name, ...(agent.description === undefined ? {} : { description: agent.description }) })),
	};

	/** Where pi's skills are right now: the packages it has decide part of it. */
	const currentSkillRoots = (): readonly ResourceRoot[] =>
		skillRoots(profileInForce(), trustedWorkspaceDirs(), readPackages().packages.flatMap(found => packageSkillDirs(found.path, fsReader)));

	const skillsProvider: vscode.ChatSkillProvider = {
		onDidChangeSkills: changed.event,
		provideSkills: (): NamedChatResource[] => timed('skills: listing', () => discoverSkills(currentSkillRoots(), fsReader))
			.map(skill => ({ uri: vscode.Uri.file(skill.file), name: skill.name, ...(skill.description === undefined ? {} : { description: skill.description }) })),
	};
	// For the skill review (`helper-run.ts`).
	disposables.push(vscode.commands.registerCommand('picode.skills.installed', () => ({ skills: discoverSkills(currentSkillRoots(), fsReader), profileDir: profileInForce() })));

	disposables.push(...registerStore({
		profileDir: profileInForce,
		refusal: externalProfileRefusal,
		search: query => searchSkills([query]),
		bundled: () => bundledSkillPaths(path.join(__dirname, '..')).map(dir => path.basename(dir)),
		taken: () => [
			...bundledSkillPaths(path.join(__dirname, '..')).map(dir => path.basename(dir)),
			...discoverSkills(currentSkillRoots(), fsReader).flatMap(skill => [skill.name, path.basename(path.dirname(skill.file))]),
		],
		skills: () => discoverSkills(currentSkillRoots(), fsReader),
		projectSkills: () => currentSkillRoots().filter(root => root.source === 'local').map(root => root.dir),
		changed: fire,
		log: report,
	}));

	const mcpProvider: vscode.McpServerDefinitionProvider = {
		onDidChangeMcpServerDefinitions: changed.event,
		provideMcpServerDefinitions: (): vscode.McpServerDefinition[] => {
			const read = mcpServersFrom(mcpConfigFiles(profileInForce()));
			for (const line of read.skipped) {
				report(`MCP: ${line}`);
			}
			return read.servers.map(mcpDefinition);
		},
	};

	// The three registrations. `chat` carries the two proposed providers (declared in the manifest
	// as `chatPromptFiles`), and `lm`'s MCP provider is stable.
	disposables.push(vscode.chat.registerCustomAgentProvider(agentsProvider));
	disposables.push(vscode.chat.registerSkillProvider(skillsProvider));
	disposables.push(vscode.lm.registerMcpServerDefinitionProvider(MCP_PROVIDER_ID, mcpProvider));

	// The Agent Customizations page, when it is looking at one of PiCode's own sessions: the agents
	// and skills it lists, and — what the page could not do before — the folders it **creates** them
	// in. The page's default folders are GitHub's (`.github/agents`, the editor's prompts home), so an
	// agent created there appeared in the list and was never loaded by pi: it looked real and could
	// not answer. With this registration the creation picker offers pi's own places, and a new file is
	// picked up by the same discovery the chat's pickers use.
	const customizationType = vscode.ChatSessionCustomizationType;
	const piCreationFolders = (type: string): { uri: vscode.Uri; label: string; source: 'user' | 'local' }[] => {
		if (type === customizationType.Agent.id) {
			return agentRoots(profileInForce(), workspaceFolderPaths()).map(root => ({
				uri: vscode.Uri.file(root.dir),
				label: root.source === 'local' ? vscode.l10n.t('This project') : vscode.l10n.t('PiCode profile'),
				source: root.source === 'local' ? 'local' as const : 'user' as const,
			}));
		}
		if (type === customizationType.Skill.id) {
			// Only the two places a person writes skills: the profile, and the project. A package's own
			// skill directory is the package's to keep, not a place to create somebody else's file.
			return [
				{ uri: vscode.Uri.file(path.join(profileInForce(), 'skills')), label: vscode.l10n.t('PiCode profile'), source: 'user' },
				...workspaceFolderPaths().map(folder => ({ uri: vscode.Uri.file(path.join(folder, '.pi', 'skills')), label: folder, source: 'local' as const })),
			];
		}
		return [];
	};
	disposables.push(vscode.chat.registerChatSessionCustomizationProvider('pi', { label: 'PiCode' }, {
		onDidChange: changed.event,
		provideChatSessionCustomizations: async () => [
			...discoverAgents(agentRoots(profileInForce(), trustedWorkspaceDirs()), fsReader).map(agent => ({
				uri: vscode.Uri.file(agent.file),
				type: customizationType.Agent,
				name: agent.name,
				...(agent.description === undefined ? {} : { description: agent.description }),
				source: agent.source,
			})),
			...discoverSkills(currentSkillRoots(), fsReader).map(skill => ({
				uri: vscode.Uri.file(skill.file),
				type: customizationType.Skill,
				name: skill.name,
				...(skill.description === undefined ? {} : { description: skill.description }),
				source: skill.source,
			})),
			...(await (piCommandResources?.() ?? Promise.resolve([]))).map(command => ({
				uri: command.uri,
				type: customizationType.Prompt,
				name: (command as NamedChatResource).name,
				...((command as NamedChatResource).description === undefined ? {} : { description: (command as NamedChatResource).description }),
				source: 'extension' as const,
			})),
		],
		provideSourceFolders: (_session, type) => piCreationFolders(type.id),
	}));

	// pi's agents and skills, wherever they are: the profile in force, each folder's project
	// directory, and the skill directories of the installed packages.
	const profileDir = profileInForce();
	for (const root of [...agentRoots(profileDir, workspaceFolderPaths()), ...currentSkillRoots()]) {
		watch(root.dir, '**/*.md');
	}
	// The files that decide the other two lists: the settings file says which packages pi has, and
	// `mcp.json` says which servers. Watching the `npm` install itself would mean watching
	// `node_modules`, which the editor excludes from watching by default — a package installed while
	// the window is open appears after a reload, and that is reported rather than hidden.
	for (const file of [
		path.join(profileDir, 'settings.json'),
		path.join(profileDir, 'mcp.json'),
		...workspaceFolderPaths().flatMap(folder => [
			path.join(folder, '.pi', 'settings.json'),
			path.join(folder, '.pi', 'mcp.json'),
		]),
	]) {
		watch(path.dirname(file), path.basename(file));
	}

	// A folder added to the window changes what the lists answer. The watchers of the folders that
	// were already open stay where they are, which is enough: the event makes the page re-ask.
	disposables.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
		packages = undefined;
		changed.fire();
	}));
	// Trusting the folder opens its `.pi`: the lists re-ask, and the next turn starts a pi that loads it.
	disposables.push(vscode.workspace.onDidGrantWorkspaceTrust(() => {
		packages = undefined;
		forgetPiRuntime();
		resetChatSession();
		disposeResumedSessions();
		changed.fire();
	}));

	// The page's own door onto the package list, for the discovery that cannot use a provider.
	// The answer now carries each package's state: its declaration as the settings file spells
	// it, Enabled or Disabled, and the scope the declaration was found in — the disabled record
	// merged in, so a disabled package still appears and the page can offer to enable it.
	const packageRows = (): PiPackageRow[] => {
		const profileDir = profileInForce();
		const read = readPackages();
		const info = packageDisplayInfo(read.packages, packageScopes(profileDir), readDisabledRecord(), profileDir);
		return read.packages.map(found => {
			const row = { ...found, ...info.get(found.path) };
			const warning = packageWarning(found.id, row.source);
			// A package from a link can carry any name: only the one npm has under it was looked at.
			const checked = isCheckedPackage(found.id) && (row.source === undefined || row.source === `npm:${found.id}` || row.source.startsWith(`npm:${found.id}@`));
			return { ...row, ...(warning === undefined ? {} : { warning }), ...(checked ? {} : { unchecked: true as const }) };
		});
	};

	disposables.push(vscode.commands.registerCommand(PACKAGES_COMMAND, async (): Promise<PiPackageRow[]> => packageRows()));
	disposables.push(vscode.commands.registerCommand('picode.usage.history', () => {
		const uri = requireProfileUri();
		return readUsageHistory(path.dirname(profileDirectory(uri)), piRuntimeRoot(distributionRoot(uri)));
	}));

	// The `+N −M` under Changes in the Agent layout's status column, for the folder the editor asks about.
	disposables.push(vscode.commands.registerCommand(DIFF_STAT_COMMAND, (folder: unknown) => typeof folder === 'string' ? timed('status: lines changed', () => diffStat(folder)) : undefined));
	// The active chat's own branch copy, when it has one: Status shows its branch and changes instead of the window's.
	// The chat is the one the person is looking at (its resource, from the editor), so switching sessions switches the branch.
	disposables.push(vscode.commands.registerCommand('picode.git.activeWorktree', async (chatKey: unknown) => {
		const folder = typeof chatKey === 'string' ? worktreeOfChatKey(chatKey) : undefined;
		if (folder === undefined) {
			return undefined;
		}
		const git = await readGit(folder);
		return { folder, branch: git.branch, files: git.changes ?? 0, added: git.insertions ?? 0, removed: git.deletions ?? 0 };
	}));
	// The Context block of Status: where a chat's context goes, and its Compact button.
	disposables.push(vscode.commands.registerCommand('picode.context.breakdown', (chat: unknown) => getSessionContext(chat)));
	// The thinking levels the chat's model accepts, for the chat's thinking picker.
	disposables.push(vscode.commands.registerCommand('picode.pi.availableThinkingLevels', (chat: unknown) => availableThinkingLevels(chat)));
	disposables.push(vscode.commands.registerCommand('picode.context.compact', async (chat: unknown) => {
		const result = await compactSession(chat);
		if (result === 'busy') {
			void vscode.window.showInformationMessage(vscode.l10n.t('PiCode is still answering. Compact the conversation when it has finished.'));
		}
		return result;
	}));
	// Not in the palette: the table a performance change is compared with (docs/RENDIMIENTO.md).
	disposables.push(vscode.commands.registerCommand('picode.perf.report', async () => {
		const document = await vscode.workspace.openTextDocument({ language: 'markdown', content: timingReport() });
		await vscode.window.showTextDocument(document, { preview: true });
	}));

	// The Library's data: what pi made in this window's sessions, or in every project's when asked
	// (documents, pages, pictures, links), rebuilt from the transcripts. Not in the palette: the
	// editor's page asks for it.
	disposables.push(vscode.commands.registerCommand('picode.artifacts.list', async (everywhere: unknown) => {
		try {
			const sessionsDir = path.join(profileInForce(), 'sessions');
			return await artifactsOfTranscripts(everywhere === true ? listSessionFiles(sessionsDir) : windowSessionsReport(sessionsDir, sessionWindow()).files);
		} catch {
			return [];
		}
	}));

	// Spreadsheets and Word documents, shown inside PiCode. Internal: the Library asks.
	disposables.push(vscode.commands.registerCommand('picode.artifacts.preview', (file: unknown) =>
		typeof file === 'string' ? showOfficePreview(file) : undefined));
	disposables.push(vscode.commands.registerCommand(OPEN_OUTSIDE_COMMAND, (file: unknown) =>
		typeof file === 'string' && artifactKindOf(file) !== undefined ? vscode.env.openExternal(vscode.Uri.file(file)) : undefined));

	// Settings › Wellbeing › Your report: counts and times from every conversation in the profile
	// over the last days. Nothing of the conversations' text is returned, and nothing leaves the computer.
	disposables.push(vscode.commands.registerCommand('picode.wellbeing.report', (days: unknown) => {
		const span = typeof days === 'number' && Number.isInteger(days) && days >= 1 && days <= 90 ? days : 7;
		return readWellbeingReport(path.join(profileInForce(), 'sessions'), span).catch(() => undefined);
	}));

	// "Launched agents": the HOST panel's row opens this. The count the panel shows is the
	// same listing read (`agents.ts`), so the picker answers what the number promises — the
	// delegations the open projects launched, what each was asked, and what its own
	// transcript says it is doing. A pick reveals the agent's transcript: the file is the
	// record of what it did, and no richer surface exists for a conversation the panel
	// cannot open as its own.
	disposables.push(vscode.commands.registerCommand('picode.agents', async () => {
		const sessionsDir = path.join(profileInForce(), 'sessions');
		let agents: ReturnType<typeof launchedAgents>;
		try {
			agents = launchedAgents(windowSessionsReport(sessionsDir, sessionWindow()).files);
		} catch (error) {
			report(`could not list the agents: ${String(error)}`);
			void vscode.window.showErrorMessage(vscode.l10n.t('PiCode couldn\'t read what the agents did. Give it another try.'));
			return;
		}
		if (agents.length === 0) {
			void vscode.window.showInformationMessage(vscode.l10n.t('PiCode: no agent has been launched from the open projects.'));
			return;
		}
		const stateIcon: Record<AgentState, string> = { working: 'loading~spin', answered: 'check', empty: 'circle-outline' };
		const stateWord: Record<AgentState, string> = { working: vscode.l10n.t('working'), answered: vscode.l10n.t('answered'), empty: vscode.l10n.t('not started') };
		const pick = await vscode.window.showQuickPick(
			agents.map(agent => ({
				label: agent.label,
				description: vscode.l10n.t('{0} · last active {1}', stateWord[agent.state], lastActivity(agent.mtime, Date.now())),
				detail: agent.parentLabel === undefined ? undefined : vscode.l10n.t('launched by: {0}', agent.parentLabel),
				iconPath: new vscode.ThemeIcon(stateIcon[agent.state]),
				agent,
			})),
			{ placeHolder: vscode.l10n.t('Agents launched from the open projects'), matchOnDescription: true, matchOnDetail: true },
		);
		if (pick !== undefined) {
			void vscode.window.showTextDocument(vscode.Uri.file(pick.agent.file), { preview: true });
		}
	}));

	// The background jobs the agent left running, as the pill above the chat input reads them.
	// Pure reading of what the transcript already reported: the same starts and completions the
	// chat cards draw, minus the cards. It answers even before the first turn — as "nothing
	// running" — which is why it is a plain read and not part of the status answer.
	disposables.push(vscode.commands.registerCommand(BACKGROUND_JOBS_COMMAND, () => runningBackgroundJobs()));

	// "Cancel queued": every turn waiting for its slot in this window returns without running.
	// The pill's Cancel button calls it; the turn in flight is never touched by it.
	disposables.push(vscode.commands.registerCommand('picode.cancelQueuedTurns', (chat: unknown) => cancelQueuedTurns(typeof chat === 'string' ? chat : undefined)));
	disposables.push(vscode.commands.registerCommand(TIME_MACHINE_COMMAND_ID, () => showTimeMachine()));
	disposables.push(vscode.commands.registerCommand(UNDO_TURN_EDITS_COMMAND_ID, (key: unknown) => undoTurnEditsCommand(key)));
	// The update check: which installed packages npm knows a newer version of. It runs after the
	// page has rendered — the page calls it without holding the list open — and
	// `checkPackageUpdates` caches each package's latest version for ten minutes, so refreshing
	// the page asks the registry for nothing inside that lifetime. Reading is all it does, so it
	// runs in external mode too, where only the writes stop.
	// Only packages the owner **declared** take part in the check. The list also carries modules
	// pi installed as dependencies (`quickjs-wasi` arrives inside `pi-lens`), and offering those as
	// updates is a notice that cannot be satisfied: updating them would declare them, npm would
	// keep the pinned version nested, and the same notice would come back on the next check. A
	// declaration is what makes a package the owner's to update.
	const declaredRows = (): PiPackageRow[] => packageRows().filter(row =>
		typeof row.source === 'string' && row.source.length > 0
		&& (!isProductPackage(row.name) || isInside(path.join(profileInForce(), 'npm', 'node_modules'), row.path)));

	disposables.push(vscode.commands.registerCommand(PACKAGES_UPDATES_CHECK_COMMAND, async (): Promise<readonly PackageUpdateStatusRow[]> =>
		checkPackageUpdates(declaredRows().map(found => ({
			path: found.path,
			name: found.name,
			...(found.version === undefined ? {} : { version: found.version }),
			...(found.source === undefined ? {} : { source: found.source }),
		})), { log: report, testedVersions: await fetchTestedVersions(), installedVersions: await installedCompatibilityVersions(profileInForce()) })));

	// The update of one package: the click on a row that says it is behind. npm runs through
	// `npm-run.ts`'s shell-free planner, over the npm project of the scope the package was
	// found installed in — the profile's first, then a trusted workspace's — so a side-by-side
	// build's spaced install folder arrives as one argument, as everywhere else here.
	disposables.push(vscode.commands.registerCommand(PACKAGES_UPDATE_COMMAND, async (source?: string): Promise<{ ok: boolean; message: string }> => {
		const target = typeof source === 'string' ? source.trim() : '';
		if (target.length === 0) {
			return { ok: false, message: vscode.l10n.t('No package source was given.') };
		}
		const refusal = externalProfileRefusal();
		if (refusal !== undefined) {
			return { ok: false, message: refusal };
		}
		const profileDir = profileInForce();
		// The product's own packages move their floor instead: `npm install` would be undone by the
		// declaration on pi's next load.
		const checkable = updateCheckableSource(target);
		const productName = checkable.kind === 'npm' && isProductPackage(checkable.name) ? checkable.name : undefined;
		const result = productName !== undefined
			? await (async () => {
				const installed = await installedCompatibilityVersions(profileDir);
				const latest = compatibleTestedVersion(await fetchTestedVersions(), productName, installed);
				return latest === undefined
					? { ok: false, message: vscode.l10n.t('PiCode could not find a newer {0}.', productName) }
					: updateProductPackages([{ name: productName, latest }]).then(outcome => outcome.message === '' ? { ok: true, message: vscode.l10n.t('{0} is up to date.', productName) } : outcome);
			})()
			: await updateUnmanagedPackage(target, profileDir);
		if (result.ok) {
			try {
				ensureGentleCompatibility(profileDir);
			} catch (error) {
				report(`gentle-pi compatibility fix failed: ${String(error)}`);
				return { ok: false, message: vscode.l10n.t('Package {0} could not be updated.', 'gentle-pi') };
			}
			// The panel reads the STORED snapshot: an update that does not re-run the check
			// leaves the row saying it is behind until the next six-hourly pass — the "it
			// said it updated and it still says so" the owner hit. The check runs now, over
			// the profile the update just touched, and the panel repaints its answer.
			// And npm's cached "latest" goes too: after the update, the previous answer is what
			// would keep the row red.
			clearPackageUpdateCache();
			void runUpdateCheck(globalState).then(() => fire(), () => fire());
			if (productName === undefined && checkable.kind === 'npm') {
				offerChangelog(checkable.name, profileDir);
			}
		}
		return result;
	}));

	// The Packages section's catalog and install. The search resolves nothing of the editor —
	// the rules live in `packages-registry.ts` and its failures are said here, once per session,
	// the way the package listing's are. The install resolves the editor-only parts first: the
	// bundled pi CLI (a missing one is a sentence, not an error) and the profile in force, which
	// is the directory pi installs into.
	disposables.push(vscode.commands.registerCommand(PACKAGES_SEARCH_COMMAND, async (query?: string) =>
		searchPackages(typeof query === 'string' ? query : '', { log: report })));
	disposables.push(vscode.commands.registerCommand(PACKAGES_PREVIEWS_COMMAND, async (names?: unknown) =>
		packagePreviews(Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : [], { log: report })));
	disposables.push(vscode.commands.registerCommand(PACKAGES_INSTALL_COMMAND, async (target?: string) => {
		const refusal = externalProfileRefusal();
		if (refusal !== undefined) {
			return { ok: false, message: refusal };
		}
		const cliEntry = path.join(distributionRoot(requireProfileUri()), 'resources', 'pi-runtime', 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'cli.js');
		if (!fs.existsSync(cliEntry)) {
			return { ok: false, message: vscode.l10n.t('The agent is missing from this installation.') };
		}
		return installPackage(typeof target === 'string' ? target : '', { cliEntry, profileDir: profileInForce() });
	}));

	// Disable: the declaration out of the settings file(s) that spell it, the source remembered
	// per profile. The listing's cache is dropped and the page is told, so the row turns
	// Disabled without waiting for the file watcher.
	disposables.push(vscode.commands.registerCommand(PACKAGES_DISABLE_COMMAND, async (source?: string): Promise<{ ok: boolean; message: string }> => {
		const target = typeof source === 'string' ? source.trim() : '';
		if (target.length === 0) {
			return { ok: false, message: vscode.l10n.t('No package source was given.') };
		}
		const refusal = externalProfileRefusal();
		if (refusal !== undefined) {
			return { ok: false, message: refusal };
		}
		const result = disablePackageSource(target, {
			profileDir: profileInForce(),
			workspaceDirs: trustedWorkspaceDirs(),
			fs: manageFs,
			record: readDisabledRecord(),
		});
		writeDisabledRecord(result.record);
		fire();
		return { ok: true, message: vscode.l10n.t('Package {0} turned off. Its files are untouched.', target) };
	}));

	// Enable: the declaration back into the profile settings, the record cleaned, and — when
	// the package's files are gone from every scope — pi's installer run again, the same flow
	// the install command uses.
	disposables.push(vscode.commands.registerCommand(PACKAGES_ENABLE_COMMAND, async (source?: string): Promise<{ ok: boolean; message: string }> => {
		const target = typeof source === 'string' ? source.trim() : '';
		if (target.length === 0) {
			return { ok: false, message: vscode.l10n.t('No package source was given.') };
		}
		const refusal = externalProfileRefusal();
		if (refusal !== undefined) {
			return { ok: false, message: refusal };
		}
		const profileDir = profileInForce();
		const result = enablePackageSource(target, {
			profileDir,
			workspaceDirs: trustedWorkspaceDirs(),
			fs: manageFs,
			record: readDisabledRecord(),
		});
		writeDisabledRecord(result.record);
		const installed = packageInstallPaths(target, profileDir, trustedWorkspaceDirs());
		if (!installed.some(file => fs.existsSync(file))) {
			const cliEntry = piCliEntry();
			if (!fs.existsSync(cliEntry)) {
				return { ok: false, message: vscode.l10n.t('The agent is missing from this installation.') };
			}
			const reinstall = await installPackage(target, { cliEntry, profileDir });
			if (!reinstall.ok) {
				return reinstall;
			}
		}
		fire();
		return { ok: true, message: vscode.l10n.t('Package {0} enabled.', target) };
	}));

	// Uninstall: pi's own `pi remove`, the same spawn the install runs, and the source out of
	// the disabled record. The confirmation is the page's to ask; this command performs.
	disposables.push(vscode.commands.registerCommand(PACKAGES_UNINSTALL_COMMAND, async (source?: string): Promise<{ ok: boolean; message: string }> => {
		const target = typeof source === 'string' ? source.trim() : '';
		if (target.length === 0) {
			return { ok: false, message: vscode.l10n.t('No package source was given.') };
		}
		const refusal = externalProfileRefusal();
		if (refusal !== undefined) {
			return { ok: false, message: refusal };
		}
		const cliEntry = piCliEntry();
		if (!fs.existsSync(cliEntry)) {
			return { ok: false, message: vscode.l10n.t('The agent is missing from this installation.') };
		}
		const result = await removePackage(target, { cliEntry, profileDir: profileInForce() });
		if (result.ok) {
			writeDisabledRecord(disabledRecordWithout(readDisabledRecord(), profileInForce(), target));
			fire();
		}
		return result;
	}));

	disposables.push(vscode.commands.registerCommand(PACKAGES_REMOVE_UNDECLARED_COMMAND, async (dir?: string): Promise<{ ok: boolean; message: string }> => {
		if (typeof dir !== 'string' || dir.trim().length === 0) {
			return { ok: false, message: vscode.l10n.t('No package source was given.') };
		}
		const refusal = externalProfileRefusal();
		if (refusal !== undefined) {
			return { ok: false, message: refusal };
		}
		const result = await removeUndeclaredPackage(dir, profileInForce());
		if (result.ok) {
			fire();
		}
		return result;
	}));

	// The MCP section's "Add Server": it writes into pi's profile through `addMcpServer`, and a
	// failure inside it is said there rather than rejected — the core falls back to the editor's
	// own add flow on a rejection, and that flow writes a file pi never reads.
	disposables.push(vscode.commands.registerCommand(ADD_MCP_SERVER_COMMAND, async () => {
		try {
			await addMcpServer(profileInForce());
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: the MCP server could not be added ({0}).', message));
		}
	}));

	// The MCP section's "Edit Server" and "Remove Server" for pi's own rows: the page hands the
	// server's name over, and the file that holds the entry is located here, where the profile
	// in force and the workspace folders are known. Like "Add Server", a failure is said here
	// rather than rejected, and the file is left as it was.
	disposables.push(vscode.commands.registerCommand(EDIT_MCP_SERVER_COMMAND, async (name?: string) => {
		try {
			const edited = await editMcpServerCommand(profileInForce(), typeof name === 'string' ? name : undefined);
			if (edited !== undefined) {
				mcpHealth.forget(edited);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: the MCP server could not be edited ({0}).', message));
		}
	}));
	disposables.push(vscode.commands.registerCommand(REMOVE_MCP_SERVER_COMMAND, async (name?: string) => {
		try {
			await removeMcpServerCommand(profileInForce(), typeof name === 'string' ? name : undefined);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: the MCP server could not be removed ({0}).', message));
		}
	}));


	// The MCP switch, run from the status panel's rows: pi reads `enabled` in the file that holds the
	// entry, so flipping it turns a server off without losing it. The entry lives in the profile's file or
	// in a workspace folder's; the first that holds it is the one that owns it, because a project entry
	// replaces the profile's of the same name.
	disposables.push(vscode.commands.registerCommand(TOGGLE_MCP_SERVER_COMMAND, (name?: string): { name: string; on: boolean } | undefined => {
		const server = (name ?? '').trim();
		if (server.length === 0) {
			return;
		}
		for (const file of mcpConfigFiles(profileInForce())) {
			const toggled = mcpServersTextWithToggled(readJsonFile(file.path), server);
			if (toggled === undefined) {
				continue;
			}
			try {
				fs.writeFileSync(file.path, toggled.text, { mode: 0o600 });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: "{0}" could not be switched ({1}).', server, message));
				return;
			}
			mcpHealth.forget(server);
			// The editor's own list follows: an entry that is off stops being offered as a server, so the
			// page re-reads and its own row moves by one.
			fire();
			void vscode.window.showInformationMessage(toggled.on ? vscode.l10n.t('PiCode: "{0}" is now on.', server) : vscode.l10n.t('PiCode: "{0}" is now off.', server));
			// Answered so the MCP page can move its own row with what was just written, rather
			// than re-reading the whole status (git included) to learn one boolean.
			return { name: server, on: toggled.on };
		}
		void vscode.window.showErrorMessage(vscode.l10n.t("PiCode: \"{0}\" is not one of PiCode's servers any more.", server));
		return undefined;
	}));

	// The newest MCP version for one server, from the MCP page's menu: only `protocol` moves in the file
	// that holds the entry, the same file the switch above writes.
	disposables.push(vscode.commands.registerCommand(MCP_PROTOCOL_COMMAND, (name?: string): { name: string; latest: boolean } | undefined => {
		const server = (name ?? '').trim();
		if (server.length === 0) {
			return undefined;
		}
		for (const file of mcpConfigFiles(profileInForce())) {
			const changed = mcpServersTextWithProtocol(readJsonFile(file.path), server);
			if (changed === undefined) {
				continue;
			}
			try {
				fs.writeFileSync(file.path, changed.text, { mode: 0o600 });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: "{0}" could not be changed ({1}).', server, message));
				return undefined;
			}
			mcpHealth.forget(server);
			fire();
			void vscode.window.showInformationMessage(changed.latest
				? vscode.l10n.t('"{0}" will use the newest MCP version from now on.', server)
				: vscode.l10n.t('"{0}" is back to automatic: PiCode picks the MCP version that works.', server));
			return { name: server, latest: changed.latest };
		}
		void vscode.window.showErrorMessage(vscode.l10n.t("PiCode: \"{0}\" is not one of PiCode's servers any more.", server));
		return undefined;
	}));

	// The MCP sign-in, from the status panel's "needs sign-in" row and the MCP page's Sign in
	// button: pi's own `mcp login <server>` as a child process. The child carries
	// `PI_CODING_AGENT_DIR` pointed at **PiCode's own profile** (`mcp-provider.ts`), which is
	// what makes pi's OAuth store write the credential into `data/pi-agent/mcp-auth.json` — the
	// file the sign-in rows read, and the one that has to survive the editor closing. A sign-in
	// run without that variable (a bare terminal, say) writes the machine's own pi file instead,
	// which is the relogin-every-restart the profile's empty file was measuring.
	//
	// The browser step is the owner's, and by design: the child opens it itself, and pi waits
	// for the callback exactly as it does from a terminal. This command returns at once; the
	// completion messages below are what tells the owner how it ended.
	disposables.push(vscode.commands.registerCommand(SIGN_IN_MCP_SERVER_COMMAND, async (name?: string): Promise<void> => {
		const server = (name ?? '').trim();
		if (server.length === 0) {
			return;
		}
		// PiCode's own profile only, whatever runtime is in force: this is where PiCode's pi
		// reads its credentials, and the external pi's directory is never written to.
		const profile = profileDirectory(requireProfileUri());
		const candidates = sdkCandidates(distributionRoot(requireProfileUri()));
		const entry = candidates.map(mcpCliEntryOf).find(file => fs.existsSync(file));
		if (entry === undefined) {
			void vscode.window.showErrorMessage(vscode.l10n.t("PiCode: \"{0}\" could not be signed in — the agent's command line is missing from this installation.", server));
			return;
		}
		// The sign-in is repaired before it starts: a credential the server cannot renew is one it
		// will ask for again the hour it expires.
		const sdkEntry = candidates.find(file => fs.existsSync(file));
		if (sdkEntry !== undefined) {
			await ensureSignInCanBeRenewed(profile, server, sdkEntry);
		}
		void vscode.window.showInformationMessage(vscode.l10n.t('PiCode: signing in to "{0}" — complete it in the browser window that just opens.', server));
		execFile(process.execPath, [entry, ...mcpLoginArgs(server)], {
			// The workspace's first folder, so pi resolves the same project file the sessions do;
			// the profile's servers are read whatever the folder is.
			cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? profile,
			env: mcpLoginEnv(profile, process.env),
			windowsHide: true,
			timeout: MCP_LOGIN_TIMEOUT_MS,
		}, (error, _stdout, stderr) => {
			if (error === null) {
				mcpHealth.forget(server);
				void vscode.window.showInformationMessage(vscode.l10n.t('PiCode: signed in to "{0}".', server));
				return;
			}
			// pi's last stderr line is the sentence that matters (a cancelled sign-in, a server
			// that does not use OAuth); the rest is its log, which is not for the dialog.
			const reason = typeof stderr === 'string' && stderr.trim().length > 0
				? stderr.trim().split('\n').pop()?.trim() ?? error.message
				: error.message;
			void vscode.window.showErrorMessage(vscode.l10n.t('PiCode: "{0}" could not be signed in ({1}).', server, reason));
		});
	}));

	// Sign-in for the servers plugins bring, asked for by the Connectors page (docs/PLUGINS.md).
	const pluginRequest = async () => {
		const profile = profileDirectory(requireProfileUri());
		const sdkEntry = sdkCandidates(distributionRoot(requireProfileUri())).find(file => fs.existsSync(file));
		if (sdkEntry === undefined) {
			throw new Error('the agent is missing from this installation');
		}
		const raw: unknown = await vscode.commands.executeCommand(PLUGINS_LIST_COMMAND, true);
		return {
			raw,
			accounts: pluginAccounts(raw, readGoogleClient(profile), readAppClients(profile)),
			module: pathToFileURL(path.join(path.dirname(sdkEntry), 'extensions', 'mcp', 'oauth.js')).href,
			env: mcpLoginEnv(profile, process.env),
			key: await sharedVaultKey(),
		};
	};
	// Which registered apps this PiCode has keys for (docs/PLUGINS.md): only yes or no, never a key.
	// Without one, the Connectors page shows the apps that need it as coming soon.
	disposables.push(vscode.commands.registerCommand('picode.plugins.apps', (): Record<string, boolean> => {
		const profile = profileDirectory(requireProfileUri());
		const apps = readAppClients(profile);
		return { google: readGoogleClient(profile) !== undefined, ...Object.fromEntries(Object.keys(EVERY_APP).map(name => [name, apps[name] !== undefined])) };
	}));
	disposables.push(vscode.commands.registerCommand('picode.plugins.accounts', async (): Promise<Record<string, string>> => {
		const { accounts, module, env, key } = await pluginRequest();
		const servers = accounts.flatMap(account => account.servers);
		const look = servers.length > 0 ? await runAccounts('status', servers, module, env, undefined, key) : { signedIn: new Set<string>(), open: new Set<string>() };
		appStates = Object.fromEntries(accounts.map(account => [account.plugin, accountState(account, look.signedIn, look.open)]));
		appStatesAt = Date.now();
		return appStates;
	}));
	let signingIn: AbortController | undefined;
	disposables.push(vscode.commands.registerCommand('picode.plugins.signIn', async (plugin: string): Promise<void> => {
		const { accounts, module, env, key } = await pluginRequest();
		const servers = accounts.find(account => account.plugin === plugin)?.servers ?? [];
		if (servers.length === 0) {
			return;
		}
		signingIn?.abort();
		const controller = signingIn = new AbortController();
		try {
			await runAccounts('signIn', servers, module, env, controller.signal, key);
			servers.forEach(server => mcpHealth.forget(server.name));
		} catch (error) {
			// Cancelling is the person's choice, not a failure to report.
			if (!controller.signal.aborted) {
				throw error;
			}
		}
	}));
	disposables.push(vscode.commands.registerCommand('picode.plugins.cancelSignIn', () => signingIn?.abort()));
	disposables.push(vscode.commands.registerCommand('picode.plugins.signOut', async (plugin: string): Promise<void> => {
		const { raw, module, env, key } = await pluginRequest();
		// Every address the plugin names, whether or not it could sign in today: nothing is left behind.
		const own = (Array.isArray(raw) ? raw : []).filter(item => (item as { name?: unknown } | null)?.name === plugin);
		const servers = pluginAccounts(own.map(item => ({ ...(item as object), official: true })), { clientId: '', clientSecret: '' }, EVERY_APP)
			.flatMap(account => account.servers.map(({ name, url }) => ({ name, url, settings: {} })));
		if (servers.length > 0) {
			await runAccounts('signOut', servers, module, env, undefined, key);
		}
	}));
	// The chat's + menu browses the cloud storage connectors through these two.
	const cloudRun = async (plugin: string, call: { tool: string; args: Record<string, unknown> }): Promise<unknown> => {
		const { accounts, module, env, key } = await pluginRequest();
		const server = accounts.find(account => account.plugin === plugin)?.servers[0];
		if (server === undefined) {
			throw new Error(`${plugin} is not installed`);
		}
		const dist = path.dirname(fileURLToPath(module));
		const client = [['node_modules', '@earendil-works'], ['..']]
			.map(at => path.join(dist, '..', '..', '..', ...at, 'pi-mcp', 'dist', 'index.js'))
			.find(file => fs.existsSync(file));
		if (client === undefined) {
			throw new Error('the agent is missing from this installation');
		}
		const privateUrls = googleScopesOf(server.url) !== undefined ? [server.url] : [];
		return runCloudCall(server, call, { oauth: module, client: pathToFileURL(client).href }, env, privateUrls, key);
	};
	// Google Photos and OneDrive: no MCP server to use, so PiCode signs in and calls them itself.
	const nativeClient = (cloud: NativeCloud): NativeClient | undefined => {
		const profile = profileDirectory(requireProfileUri());
		return cloud === 'google-photos' ? readGoogleClient(profile) : readMicrosoftClient(profile);
	};
	const nativeToken = async (cloud: NativeCloud): Promise<string> => {
		const client = nativeClient(cloud);
		if (client === undefined || nativeSecrets === undefined) {
			throw new Error('not available in this copy of PiCode');
		}
		return accessToken(cloud, client, nativeSecrets);
	};
	/** Where picked photos and OneDrive files are saved before they join a message. */
	const cloudFolder = (cloud: NativeCloud) => path.join(profileDirectory(requireProfileUri()), 'cloud-files', cloud, new Date().toISOString().slice(0, 10));
	const openPage = (url: string) => void vscode.env.openExternal(vscode.Uri.parse(url));
	disposables.push(vscode.commands.registerCommand('picode.cloudNative.accounts', async (): Promise<Record<string, string>> => {
		const states: Record<string, string> = {};
		for (const cloud of NATIVE_CLOUDS) {
			states[cloud] = nativeClient(cloud) === undefined || nativeSecrets === undefined ? 'unavailable' : (await isSignedIn(cloud, nativeSecrets)) ? 'signedIn' : 'signedOut';
		}
		return states;
	}));
	let nativeSigningIn: AbortController | undefined;
	disposables.push(vscode.commands.registerCommand('picode.cloudNative.signIn', async (cloud: NativeCloud): Promise<void> => {
		const client = nativeClient(cloud);
		if (client === undefined || nativeSecrets === undefined) {
			throw new Error('not available in this copy of PiCode');
		}
		nativeSigningIn?.abort();
		nativeSigningIn = new AbortController();
		await nativeSignIn(cloud, client, nativeSecrets, openPage, nativeSigningIn.signal);
	}));
	disposables.push(vscode.commands.registerCommand('picode.cloudNative.cancelSignIn', () => nativeSigningIn?.abort()));
	disposables.push(vscode.commands.registerCommand('picode.cloudNative.signOut', async (cloud: NativeCloud): Promise<void> => {
		if (nativeSecrets !== undefined) {
			await nativeSignOut(cloud, nativeSecrets);
		}
	}));
	let picking: AbortController | undefined;
	disposables.push(vscode.commands.registerCommand('picode.photos.pick', async (): Promise<string[]> => {
		picking?.abort();
		picking = new AbortController();
		return pickPhotos(() => nativeToken('google-photos'), cloudFolder('google-photos'), openPage, picking.signal);
	}));
	disposables.push(vscode.commands.registerCommand('picode.photos.cancel', () => picking?.abort()));
	disposables.push(vscode.commands.registerCommand('picode.cloud.download', async (plugin: string, entry: CloudEntry): Promise<string | undefined> =>
		plugin === 'onedrive' ? oneDriveDownload(await nativeToken('onedrive'), entry, cloudFolder('onedrive')) : undefined));
	disposables.push(vscode.commands.registerCommand('picode.cloud.files', async (plugin: string, request: CloudRequest = {}): Promise<CloudEntry[]> => {
		if (plugin === 'onedrive') {
			return oneDriveList(await nativeToken('onedrive'), request);
		}
		const call = cloudCall(plugin, request);
		if (call === undefined) {
			return [];
		}
		const entries = cloudEntries(await cloudRun(plugin, call));
		return plugin === 'dropbox' && !request.query?.trim() ? directChildren(entries, request.folder) : entries;
	}));
	disposables.push(vscode.commands.registerCommand('picode.cloud.preview', async (plugin: string, entry: CloudEntry): Promise<CloudPreview> => {
		if (plugin === 'onedrive') {
			return oneDrivePreview(await nativeToken('onedrive'), entry);
		}
		const call = previewCall(plugin, entry);
		if (call === undefined) {
			return { kind: 'none' };
		}
		const result = await cloudRun(plugin, { tool: call.tool, args: call.args });
		const address = call.image ? downloadUrlIn(result) : undefined;
		if (address !== undefined) {
			const response = await fetch(address, { signal: AbortSignal.timeout(20000) });
			const length = Number(response.headers.get('content-length') ?? '0');
			if (!response.ok || length > PREVIEW_IMAGE_BYTES) {
				await response.body?.cancel();
				return { kind: 'none' };
			}
			const bytes = new Uint8Array(await response.arrayBuffer());
			return bytes.byteLength > PREVIEW_IMAGE_BYTES ? { kind: 'none' } : previewOf(entry, result, bytes);
		}
		return previewOf(entry, result);
	}));

	return disposables;
}

/* ------------------------------------------------------------------ *
 * The provider
 * ------------------------------------------------------------------ */


/**
 * The credential as **this process** can use it, for asking an endpoint its own model list.
 *
 * `$NAME` is pi's interpolation, so it is read from the environment here. `!command` is left to
 * pi — running a command to list models would be a side effect nobody asked for — and the
 * endpoint is then asked without a key, which is what an endpoint that needs none expects.
 */
function resolveKey(key: string | undefined): string | undefined {
	if (key === undefined || key.length === 0) {
		return undefined;
	}
	if (key.startsWith('$')) {
		return process.env[key.slice(1).replace(/^\{|\}$/g, '')];
	}
	if (key.startsWith('!')) {
		return undefined;
	}
	return key;
}

/**
 * The providers the settings row declares, projected into the profile.
 *
 * The row is the surface; the profile is where pi finds them. Both are needed: the editor can
 * list a model from its own file, and only pi can run it, so a declaration that was not
 * projected would be a model row that fails the moment the agent picks it.
 *
 * An endpoint that does not answer keeps whatever the profile already had for it. A provider
 * whose list came back empty because the network was down must not vanish from the editor and
 * take its models with it.
 */
async function projectDeclaredProviders(profile: string): Promise<void> {
	const configuration = vscode.workspace.getConfiguration('picode');
	// `providers` is where the row lives now (`Settings > Chat > Providers`); `pi.providers` is read
	// as well, because a settings file written before the row moved is not a reason to lose the
	// providers written in it.
	const declared = declarationsFromSetting(configuration.get('providers') ?? configuration.get('pi.providers'));
	for (const declaration of declared) {
		const models = await fetchModels(declaration.baseUrl, resolveKey(declaration.key));
		if (models !== undefined && models.length > 0) {
			projectDeclaration(profile, declaration, models);
		}
	}
}

/**
 * Fired after a credential is stored, so the editor asks for the model list again.
 *
 * A subscription login adds no model to any file the editor can see by itself: the models come
 * from pi's profile, and the editor only re-reads them when it is told to.
 */
const onDidChangeModels = new vscode.EventEmitter<void>();

/**
 * A model as **pi's** catalogue describes it, reduced to what a row of the editor's list needs.
 *
 * This is the other half of "connect a subscription": logging in gives pi a credential, and the
 * models that credential unlocks are pi's to know — its catalogue carries the context window, the
 * token budget and the dialect, none of which is written down here.
 */
interface PiRuntimeModel {
	readonly id: string;
	readonly name?: string;
	readonly contextWindow?: number;
	readonly maxTokens?: number;
	readonly cost?: PiModelCost;
	readonly input?: readonly string[];
	readonly thinkingLevelMap?: unknown;
	readonly compat?: unknown;
}

interface PiRuntimeProvider {
	readonly id: string;
	readonly name?: string;
}

interface PiRuntimeServices {
	readonly modelRuntime: {
		getProviders?(): readonly PiRuntimeProvider[];
		getModels?(providerId?: string): readonly PiRuntimeModel[];
		hasConfiguredAuth?(providerId: string): boolean;
		/**
		 * Reads the model catalogues again, and over the network when asked.
		 *
		 * A subscription's models are pi's to know: the service that adds one publishes it in pi's
		 * catalogue, which is only re-read when someone asks. `force` skips pi's own freshness window
		 * — the difference between "check when convenient" and "I asked you just now".
		 */
		refresh?(options?: { readonly allowNetwork?: boolean; readonly force?: boolean }): Promise<unknown>;
	};
}

interface PiRuntimeSdk {
	SettingsManager: OfficialSdk['SettingsManager'];
	createAgentSessionServices: OfficialSdk['createAgentSessionServices'];
}

/**
 * pi's runtime for one folder, kept between listings.
 *
 * Building it loads extensions, skills and the model catalogue, which is far more work than a model
 * list is worth on every open of the picker — and the editor asks for the list often. It is
 * dropped when the folder changes and whenever a credential changes, because those are the two
 * things that change what the catalogue answers.
 */
let runtimeCache: { readonly cwd: string; readonly agentDir: string | undefined; readonly services: PiRuntimeServices } | undefined;

/**
 * How long an answer the connector already holds is served before the source is asked again.
 *
 * The configured endpoint is a network read, so its answer lives five minutes; pi's catalogue
 * is cheap once the runtime is built, and the runtime itself is cached separately, so its
 * answer lives one minute — long enough to absorb the listings the editor fires in bursts,
 * short enough that a login is never hidden behind a stale list for long.
 */
const CONFIGURED_MODELS_TTL_MS = 5 * 60_000;
const SUBSCRIPTION_MODELS_TTL_MS = 60_000;

/**
 * The last model list each source answered with, and the reads in flight for them.
 *
 * These are what make the picker open **now**: the listing serves whatever is here — fresh or
 * stale — and schedules the refreshes it needs instead of awaiting them, because the editor
 * re-asks the moment `onDidChangeLanguageModelChatInformation` fires and a slow source asked
 * once per listing would hold the picker hostage exactly when the owner is looking at it.
 * The configured cache is keyed by a **digest** of the endpoint and the key, so the key itself
 * is never held past the request (the same rule `usage-data.ts` keeps), and the subscription
 * cache is keyed by the agent directory, the one thing that changes what pi's catalogue answers.
 */
const configuredModelsCache = new Map<string, CacheEntry<vscode.LanguageModelChatInformation[]>>();
const configuredModelsInFlight = new Map<string, Promise<vscode.LanguageModelChatInformation[]>>();
const subscriptionModelsCache = new Map<string, CacheEntry<vscode.LanguageModelChatInformation[]>>();
const subscriptionModelsInFlight = new Map<string, Promise<vscode.LanguageModelChatInformation[]>>();

/** The configured cache's key: a digest, so the raw key never sits in a map. */
function configuredModelsCacheKey(config: ProviderConfiguration): string {
	return createHash('sha256').update(cacheKey(config.endpoint, config.apiKey)).digest('hex');
}

/**
 * Asks the configured endpoint for its models **in the background**, and repaints when they moved.
 *
 * Scheduled, never awaited: the listing that needs this has already answered with the stale
 * value. A failure is reported, not thrown — an endpoint that does not answer is a fact for
 * the owner, and the last list it gave stays in place either way.
 */
function refreshConfiguredModels(profile: string, configured: ProviderConfiguration, key: string): void {
	void singleFlight(configuredModelsInFlight, key, () => modelsForConfiguration(configured))
		.then(models => {
			const changed = !sameIds(configuredModelsCache.get(key)?.value ?? [], models);
			storeModels(configuredModelsCache, key, models, Date.now());
			const declaration = declarationFrom(configured);
			if (declaration !== undefined) {
				projectDeclaration(profile, declaration, models.map(info => ({ id: splitModelId(info.id).modelId, name: info.name })));
			}
			if (changed) {
				onDidChangeModels.fire();
			}
		})
		.catch((error: unknown) =>
			report(`models: the configured endpoint could not be read (${error instanceof Error ? error.message : String(error)})`));
}

/**
 * Builds pi's catalogue **in the background**, and repaints when it moved.
 *
 * The expensive part is the first runtime build for a folder — pi's extensions and skills are
 * scanned there — and it must never sit between the owner and an open picker. The runtime
 * cache inside `subscriptionModels` absorbs the rebuilds; this cache absorbs the re-reads.
 */
function refreshSubscriptionModels(agentDir: string | undefined, key: string): void {
	const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
	// Re-reading means building pi's services, which loads every extension of every package on this
	// process's only thread — the long freeze of a fresh window. With a list already saved and no
	// chat to read from, the saved list stands until the first chat builds its services; then the
	// re-read costs nothing (`onPiSessionChanged` in `activate`).
	if ((subscriptionModelsCache.get(key)?.value.length ?? 0) > 0 && liveChatServices(cwd, agentDir) === undefined) {
		subscriptionRefreshWaitsForChat = true;
		return;
	}
	subscriptionRefreshWaitsForChat = false;
	void singleFlight(subscriptionModelsInFlight, key, () =>
		subscriptionModels(distributionRoot(requireProfileUri()), agentDir, cwd))
		.then(models => {
			const changed = !sameIds(subscriptionModelsCache.get(key)?.value ?? [], models);
			storeModels(subscriptionModelsCache, key, models, Date.now());
			// Written down here, where the answer is known to be good: the next window opens
			// with this list instead of waiting for the runtime to be built again.
			persistCachedModels();
			if (changed) {
				onDidChangeModels.fire();
			}
		})
		.catch((error: unknown) =>
			report(`models: pi's catalogue could not be read (${error instanceof Error ? error.message : String(error)})`));
}

/** A re-read of pi's catalogue was put off until a chat has built pi's services. */
let subscriptionRefreshWaitsForChat = false;

/** The first chat's services exist: the catalogue re-read that waited for them runs now, for free. */
export function refreshModelsWaitingForChat(): void {
	if (subscriptionRefreshWaitsForChat) {
		warmUpModels();
	}
}

/** Forgets the cached runtime, so the next listing reads credentials as they are now. */
export function forgetPiRuntime(): void {
	runtimeCache = undefined;
	// The subscription list is read through that runtime, so a dropped runtime must not leave
	// a cached answer standing behind it: the next listing refreshes it in the background. The
	// written-down copy goes with it — a login that changed what pi can answer must not be
	// undone by a catalogue the next window reads back off disk.
	subscriptionModelsCache.clear();
	persistCachedModels();
}

/**
 * Where the catalogue's last answer is written down, set once at activation.
 *
 * `undefined` until then, and in a host with no storage: the caches are the in-memory ones again,
 * which is what they were before this existed.
 */
let modelCacheFile: string | undefined;

/**
 * Tells the profile watcher a change it is about to see was already read, so the Refresh's own
 * write does not start a second pass that empties the list behind the first.
 */
let noteModelsSignature: ((profileDir: string) => void) | undefined;

/**
 * Reads the written-down catalogue into the cache, so the first listing of a window has it.
 *
 * Without this every window is a cold start: the picker opens with the profile's own rows and
 * pi's models arrive seconds later, once its runtime has been built again. The file holds what the
 * last window saw, which is what the wizard already hands the chat when it fetches the list.
 */
export function loadCachedModels(): boolean {
	const file = modelCacheFile;
	if (file === undefined) {
		return false;
	}
	try {
		for (const [key, entry] of deserialiseCache<vscode.LanguageModelChatInformation[]>(fs.readFileSync(file, 'utf8'))) {
			subscriptionModelsCache.set(key, entry);
		}
	} catch {
		// No file yet, or one that cannot be read: the first listing refreshes it in the
		// background, which is exactly what a cold window did before it existed.
	}
	return subscriptionModelsCache.size > 0;
}

/** Writes the catalogue down, so the next window opens with it. */
function persistCachedModels(): void {
	const file = modelCacheFile;
	if (file === undefined) {
		return;
	}
	try {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, serialiseCache(subscriptionModelsCache), 'utf8');
	} catch {
		// A cache that cannot be written is a slower next start, never a failure now.
	}
}

/**
 * Warms the model caches **without being asked**.
 *
 * The editor resolves the list when the provider registers (and again whenever the window
 * feels like it), but between those moments the caches would sit and age. This re-reads
 * both sources on a fixed rhythm — the subscription catalogue through pi's runtime, and the
 * configured endpoint once a listing has seen its configuration — so a picker opened after
 * any stretch of idle time still answers instantly with something current.
 */
export function warmUpModels(): void {
	const agentDir = chatAgentDir(distributionRoot(requireProfileUri()));
	refreshSubscriptionModels(agentDir, agentDir ?? '');
	if (lastConfiguration?.endpoint !== undefined) {
		refreshConfiguredModels(profileDirectory(requireProfileUri()), lastConfiguration, configuredModelsCacheKey(lastConfiguration));
	}
}

/**
 * The runtime half of the Providers panel's Refresh, in one pass.
 *
 * Asks pi for its own catalogues over the network, fills in the chat models gentle-pi's NaN
 * table lacks — its provider has no address in `models.json`, so the service's own catalogue
 * is where the missing ones come from — and puts the settled list in front of the editor
 * **without emptying** the one it had.
 *
 * One runtime serves the whole pass: the chat's own when there is one, else the cached one,
 * else one built here, because building it is the expensive part of the refresh. The list goes
 * into the cache before the event fires, so no listing in between falls back to the profile
 * rows alone, and the write is noted as known so the file watcher does not start a second pass
 * for a change this one caused.
 */
export async function refreshProviderCatalogues(profileDir: string): Promise<ProviderRefreshRow | undefined> {
	// The probes just wrote what they found; the watcher must not start a second pass for it.
	noteModelsSignature?.(profileDir);
	const root = distributionRoot(requireProfileUri());
	const agentDir = chatAgentDir(root);
	const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
	let runtime = (liveChatServices(cwd, agentDir) as PiRuntimeServices | undefined)?.modelRuntime ?? runtimeCache?.services.modelRuntime;
	if (runtime === undefined) {
		try {
			const loaded = await loadPiSdk<PiRuntimeSdk>(sdkEntryCandidates(root));
			if ('problem' in loaded || typeof loaded.sdk.createAgentSessionServices !== 'function') {
				return undefined;
			}
			await ensureProfilePackages({ profileDir, runtimeRoot: piRuntimeRoot(root), npmCli: locateNpmCli(), log: line => logLine('picode', line) });
			runtimeCache = { cwd, agentDir, services: await loaded.sdk.createAgentSessionServices({ cwd, ...(agentDir === undefined ? {} : { agentDir }), ...settingsForFolder(loaded.sdk, cwd, agentDir) }) as PiRuntimeServices };
			runtime = runtimeCache.services.modelRuntime;
		} catch (error) {
			report(`models: pi's runtime could not be built to refresh its catalogues (${error instanceof Error ? error.message : String(error)})`);
			return undefined;
		}
	}
	let nan: ProviderRefreshRow | undefined;
	try {
		// The runtime models are what pi already knows for NaN (gentle-pi's table plus what this
		// wrote before): their ids tell what is new, and what they carry of pi's own
		// (`thinkingLevelMap`, `compat`) is kept where NaN's answer does not say.
		const known = runtime.getModels?.(NAN_PROVIDER_ID) ?? [];
		nan = await refreshNanProviderModels(profileDir, known.map(model => ({
			id: model.id,
			...(model.thinkingLevelMap === undefined ? {} : { thinkingLevelMap: model.thinkingLevelMap }),
			...(model.compat === undefined ? {} : { compat: model.compat }),
		})));
		// Noted here, right after the write: the watcher looks a second later, and the network
		// refresh below can take much longer than that.
		noteModelsSignature?.(profileDir);
	} catch (error) {
		report(`models: NaN's catalogue could not be read (${error instanceof Error ? error.message : String(error)})`);
	}
	if (typeof runtime.refresh === 'function') {
		try {
			await runtime.refresh({ allowNetwork: true, force: true });
		} catch (error) {
			report(`models: pi's catalogues could not be refreshed (${error instanceof Error ? error.message : String(error)})`);
		}
	}
	// The list this pass leaves behind goes into the cache before anyone asks for it: a listing
	// served in between would carry the profile rows alone, and the owner would watch the models
	// pi knows vanish for as long as a rebuild takes.
	try {
		const models = await subscriptionModels(root, agentDir, cwd);
		storeModels(subscriptionModelsCache, agentDir ?? '', models, Date.now());
		persistCachedModels();
	} catch {
		// The next listing refreshes in the background, as it always did.
	}
	await refreshLiveCredentials(profileDir);
	onDidChangeModels.fire();
	return nan;
}

/**
 * The models of the providers **with a credential**, read from pi.
 *
 * Without this, connecting a subscription would leave the model list empty: those providers have no
 * address and no `models.json` entry, and their models exist only in pi's own catalogue. A provider
 * without a credential is skipped — listing models that cannot be used would put rows in the picker
 * that fail the moment they are chosen.
 */
async function subscriptionModels(distributionRoot: string, agentDir: string | undefined, cwd: string): Promise<vscode.LanguageModelChatInformation[]> {
	const loaded = await loadPiSdk<PiRuntimeSdk>(sdkEntryCandidates(distributionRoot));
	if ('problem' in loaded || typeof loaded.sdk.createAgentSessionServices !== 'function') {
		return [];
	}
	const sdk = loaded.sdk;

	// A chat that already runs has built these services: reading its catalogue costs nothing, while
	// building them again would load every extension a second time on this process's only thread.
	const live = liveChatServices(cwd, agentDir) as PiRuntimeServices | undefined;
	try {
		if (live === undefined && (runtimeCache === undefined || runtimeCache.cwd !== cwd || runtimeCache.agentDir !== agentDir)) {
			// The same guard every pi load has: if any declared package is still missing, it is
			// installed here (hidden, one run) rather than being left for pi's loader to install
			// with its own process — and its own window — per package.
			await ensureProfilePackages({ profileDir: profileDirectory(requireProfileUri()), runtimeRoot: piRuntimeRoot(distributionRoot), npmCli: locateNpmCli(), log: line => logLine('picode', line) });
			runtimeCache = { cwd, agentDir, services: await sdk.createAgentSessionServices({ cwd, ...(agentDir === undefined ? {} : { agentDir }), ...settingsForFolder(sdk, cwd, agentDir) }) };
		}
	} catch {
		// A runtime that cannot be built is "no models from pi": the declared providers are still
		// listed, and the reason is nothing the owner could act on from here.
		return [];
	}

	const runtime = (live ?? runtimeCache?.services)?.modelRuntime;
	if (runtime === undefined) {
		return [];
	}
	const models: vscode.LanguageModelChatInformation[] = [];
	for (const provider of runtime.getProviders?.() ?? []) {
		if (typeof runtime.hasConfiguredAuth === 'function' && !runtime.hasConfiguredAuth(provider.id)) {
			continue;
		}
		for (const model of runtime.getModels?.(provider.id) ?? []) {
			if (typeof model.id !== 'string' || model.id.length === 0) {
				continue;
			}
			models.push({
				id: `${provider.id}/${model.id}`,
				name: model.name ?? model.id,
				family: provider.id,
				version: '1',
				maxInputTokens: model.contextWindow ?? 128000,
				maxOutputTokens: model.maxTokens ?? 16384,
				detail: provider.id,
				// A model's own input list says whether it looks at pictures; pi models text-only
				// ones as `["text"]`.
				capabilities: { toolCalling: true, imageInput: (model.input ?? []).includes('image') },
				...modelPricing(model.cost),
			});
		}
	}
	return models;
}

const provider: vscode.LanguageModelChatProvider = {
	onDidChangeLanguageModelChatInformation: onDidChangeModels.event,


	async provideLanguageModelChatInformation(options, _token) {
		const profile = profileDirectory(requireProfileUri());
		const now = Date.now();

		// The editor's **own provider form**, when the owner filled it in: it is the surface that
		// renders the declared fields, with the key stored as a secret. Kept from the last listing
		// because the request that follows carries the model but not the configuration.
		const configured = readConfiguration(options.configuration);
		if (configured.endpoint === undefined) {
			lastConfiguration = undefined;
		} else {
			lastConfiguration = configured;
		}

		// The listing answers **now** with what the caches hold — fresh or stale, never missing
		// once a previous listing saw the value — and schedules the refreshes it needs instead of
		// awaiting them. A slow source must not hold the picker hostage exactly when the owner is
		// looking at it: the editor re-asks the moment `onDidChangeLanguageModelChatInformation`
		// fires, and the refreshed lists arrive that way.
		const configuredKey = configuredModelsCacheKey(configured);
		const configuredRead = configured.endpoint === undefined
			? { value: undefined as vscode.LanguageModelChatInformation[] | undefined, fresh: true }
			: cachedModels(configuredModelsCache, configuredKey, CONFIGURED_MODELS_TTL_MS, now);
		const fromConfigured = configuredRead.value ?? [];
		if (configuredRead.value !== undefined) {
			// The declaration the editor's form projects carries the model ids, so it is written
			// from the cached list when there is one — the ids read from a previous listing are
			// what pi needs, and a projection from a guess would be worse than none.
			const declaration = declarationFrom(configured);
			if (declaration !== undefined) {
				projectDeclaration(profile, declaration, fromConfigured.map(info => ({ id: splitModelId(info.id).modelId, name: info.name })));
			}
		}
		if (!configuredRead.fresh) {
			refreshConfiguredModels(profile, configured, configuredKey);
		}

		// The **lines the owner writes in the settings list**, projected so pi knows them too, and
		// then the profile read back: it now holds both of the above plus every provider an earlier
		// version of the connecting flow wrote there. This stays in the response path on purpose:
		// pi depends on the projection being done before the owner's next request, and deferring
		// it would let a request reach a model pi cannot yet see.
		await projectDeclaredProviders(profile);

		const models = readModelsFile(profile);
		const fromProfile = models === undefined ? [] : toChatInformation(models);

		const agentDir = chatAgentDir(distributionRoot(requireProfileUri()));
		const subscriptionKey = agentDir ?? '';
		const subscriptionRead = cachedModels(subscriptionModelsCache, subscriptionKey, SUBSCRIPTION_MODELS_TTL_MS, now);
		const fromSubscriptions = subscriptionRead.value ?? [];
		if (!subscriptionRead.fresh) {
			refreshSubscriptionModels(agentDir, subscriptionKey);
		}

		const configuredIds = new Set(fromConfigured.map(info => info.id));
		const profileIds = new Set(fromProfile.map(info => info.id));
		const merged = [
			...fromConfigured,
			...fromProfile.filter(info => !configuredIds.has(info.id)),
			...fromSubscriptions.filter(info => !configuredIds.has(info.id) && !profileIds.has(info.id)),
		];
		// The model **pi is configured with** is the picker's default, so the chat opens on the
		// model a session actually runs instead of whichever name happens to sort first — the
		// two disagreeing is the defect this closes. It is read live from pi's own
		// `settings.json`, so changing pi's default moves the chat's default with it, and it is
		// only the *seed*: a model the owner picked for a conversation still outranks it.
		const piDefault = readDefaultModel(profile);
		if (piDefault === undefined || !merged.some(info => info.id === piDefault)) {
			return merged;
		}
		return merged.map(info => info.id === piDefault ? { ...info, isDefault: true } : info);
	},

	/**
	 * How many tokens a piece of text is worth, for the editor's context budget.
	 *
	 * An **estimate**, and said as such: the real count needs the provider's own tokeniser,
	 * which none of these endpoints exposes, and pi reports its own real usage after every
	 * turn anyway. Four characters per token is the usual rule of thumb, and it errs on the
	 * safe side for the one thing this number decides — how much room is left. It is never
	 * shown to the owner as a fact.
	 */
	provideTokenCount(_model, text, _token): Thenable<number> {
		let length = 0;
		if (typeof text === 'string') {
			length = text.length;
		} else {
			length = text.content.reduce<number>(
				(sum, part) => sum + (part instanceof vscode.LanguageModelTextPart ? part.value.length : 0),
				0,
			);
		}
		return Promise.resolve(Math.ceil(length / 4));
	},

	async provideLanguageModelChatResponse(model, messages, _options, progress, token) {
		// The configured provider answers only for **its own** models: a declared provider's models
		// are routed from the profile, or every request would be sent to whichever endpoint the
		// owner last filled in the editor's form.
		const { providerId, modelId } = splitModelId(model.id);
		const configuredId = lastConfiguration?.endpoint === undefined ? undefined : lastConfiguration.id ?? 'pi';
		if (lastConfiguration !== undefined && configuredId === providerId) {
			return sendToEndpoint(
				lastConfiguration.endpoint!,
				lastConfiguration.api ?? 'openai-completions',
				lastConfiguration.apiKey,
				modelId,
				messages,
				progress,
				token,
			);
		}

		const models = readModelsFile(profileDirectory(requireProfileUri()));
		const entry = models?.providers?.[providerId];
		if (entry === undefined || typeof entry.baseUrl !== 'string') {
			throw new Error(
				`Model ${model.id} points at a provider that is not declared in PiCode's profile.`,
			);
		}
		const modelApi = entry.models?.find(candidate => candidate.id === modelId && isChatModelEntry(candidate))?.api ?? entry.api;

		// The key is kept in `auth.json` for providers connected through pi's own login, and
		// in `models.json` for an endpoint declared by hand. Both are read; the value never
		// leaves this process and is never shown.
		return sendToEndpoint(
			entry.baseUrl,
			modelApi,
			resolveApiKey(entry, providerId),
			modelId,
			messages,
			progress,
			token,
		);
	},
};

/**
 * Sends one request to an endpoint and streams the answer back.
 *
 * Shared by the two ways a provider can be known — the editor's own configuration and the
 * `models.json` the connecting command writes — because the request is the same HTTP call in
 * both cases and a second copy of it would be a second place to keep right.
 */
async function sendToEndpoint(
	baseUrl: string,
	api: string | undefined,
	apiKey: string | undefined,
	modelId: string,
	messages: readonly vscode.LanguageModelChatRequestMessage[],
	progress: vscode.Progress<vscode.LanguageModelResponsePart2>,
	token: vscode.CancellationToken,
): Promise<void> {
	const body = buildRequestBody(api, modelId, messages);
	const url = `${baseUrl.replace(/\/$/, '')}${api === 'openai-responses' ? '/responses' : '/chat/completions'}`;

	const response = await fetch(url, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			...(apiKey === undefined || apiKey.length === 0 ? {} : { authorization: `Bearer ${apiKey}` }),
		},
		body: JSON.stringify(body),
		// Cancelling the editor's request has to cancel the one in flight; otherwise the answer
		// keeps arriving for a question nobody is waiting for any more.
		signal: token.isCancellationRequested ? AbortSignal.abort() : undefined,
	});

	if (!response.ok || response.body === null) {
		throw new Error(`the provider answered ${response.status}`);
	}

	// The two dialects the editor's providers speak; anything else arrives as chat
	// completions, which is what a compatible endpoint expects by default.
	const dialect: ProviderApi = api === 'openai-responses' ? 'openai-responses' : 'openai-completions';
	await streamInto(response.body, dialect, progress, token);
}

/** How a provider's key is found: the entry's own, or the profile's `auth.json`. */
function resolveApiKey(entry: PiProviderEntry, providerId: string): string | undefined {
	const declared = entry.apiKey;
	if (typeof declared === 'string' && declared.length > 0) {
		// pi's forms: a literal, `$NAME` for an environment variable, or `!command`.
		if (declared.startsWith('$')) {
			return process.env[declared.slice(1).replace(/^\{|\}$/g, '')];
		}
		if (!declared.startsWith('!')) {
			return declared;
		}
	}
	try {
		const file = path.join(profileDirectory(requireProfileUri()), 'auth.json');
		const auth: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
		const record =
			typeof auth === 'object' && auth !== null
				? (auth as Record<string, { key?: unknown }>)[providerId]
				: undefined;
		return typeof record?.key === 'string' ? record.key : undefined;
	} catch {
		return undefined;
	}
}

/** The request body, in one of the two dialects the editor's providers speak. */
type ProviderRequestBody =
	| { readonly model: string; readonly input: readonly unknown[]; readonly stream: true }
	| { readonly model: string; readonly messages: readonly unknown[]; readonly stream: true };

/** The request body, in the dialect the provider declares. */
function buildRequestBody(api: string | undefined, modelId: string, messages: readonly vscode.LanguageModelChatRequestMessage[]): ProviderRequestBody {
	const converted = messages.map(message => ({
		role: message.role === vscode.LanguageModelChatMessageRole.User ? 'user' : 'assistant',
		content: message.content
			.map(part => (part instanceof vscode.LanguageModelTextPart ? part.value : ''))
			.join(''),
	}));
	// The two shapes the editor's own providers use; anything else is sent as chat
	// completions, which is what a compatible endpoint expects by default.
	return api === 'openai-responses'
		? { model: modelId, input: converted, stream: true }
		: { model: modelId, messages: converted, stream: true };}

/**
 * Reads the provider's stream and forwards the answer AND the model's thinking as they
 * arrive.
 *
 * Server-sent events: lines beginning `data:` carry a JSON object, and `[DONE]` ends it.
 * The dialect table (`parseProviderStreamEvent`) tells text from reasoning — the reasoning
 * is what the owner reads as the thinking section, and dropping it was why the model
 * thought on record and the chat showed nothing. Whether it is forwarded at all is the
 * same switch the chat participant obeys (`picode.pi.reasoning`), read live so the
 * Thinking row's flip lands on the next turn without a reload.
 */
async function streamInto(
	body: ReadableStream<Uint8Array>,
	api: 'openai-completions' | 'openai-responses',
	progress: vscode.Progress<vscode.LanguageModelResponsePart2>,
	token: vscode.CancellationToken,
): Promise<void> {
	const showThinking = vscode.workspace.getConfiguration('picode').get<string>('pi.reasoning') !== 'hide';
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	while (!token.isCancellationRequested) {
		const chunk = await reader.read();
		if (chunk.done) {
			break;
		}
		buffer += decoder.decode(chunk.value, { stream: true });
		const lines = buffer.split('\n');
		buffer = lines.pop() ?? '';
		for (const line of lines) {
			const trimmed = line.trim();
			if (!trimmed.startsWith('data:')) {
				continue;
			}
			const payload = trimmed.slice(5).trim();
			if (payload === '[DONE]') {
				return;
			}
			const parts = parseProviderStreamEvent(payload, api);
			if (parts === undefined) {
				continue;
			}
			if (parts.thinking !== undefined && parts.thinking.length > 0 && showThinking) {
				progress.report(new vscode.LanguageModelThinkingPart(parts.thinking));
			}
			if (parts.text !== undefined && parts.text.length > 0) {
				progress.report(new vscode.LanguageModelTextPart(parts.text));
			}
		}
	}
}

/* ------------------------------------------------------------------ *
 * Activation
 * ------------------------------------------------------------------ */

/**
 * This extension's own location, resolved once at activation.
 *
 * Module state on purpose: the provider's methods are called by the editor with no context
 * of ours, and resolving the path on every model listing would be a filesystem walk per
 * keystroke in the picker.
 */
let profileUri: vscode.Uri | undefined;

/**
 * The provider the owner configured in the editor's own settings, kept from the last time the
 * editor asked for models.
 *
 * Kept because the request that follows carries the model but not the configuration: the
 * editor asks for the model list first and then sends into one of those models, so the
 * configuration read at listing time is the one that belongs to the request.
 */
let lastConfiguration: ProviderConfiguration | undefined;

/**
 * That location, or a refusal.
 *
 * Read through a function so an early call — the editor can ask for models before
 * activation has run — fails with a sentence instead of dereferencing nothing.
 */
/* ------------------------------------------------------------------ *
 * The update check
 *
 * One question — is what this editor runs behind what npm has — asked quietly: 30 seconds
 * after activation and then every six hours, never competing with startup. The answer shows
 * as a notification and as a status-bar item (the workbench's toast position is its own, so
 * the item is the corner the owner actually sees), and the snapshot it produced survives
 * restarts in globalState until an update happens or a check says clean.
 * ------------------------------------------------------------------ */

/** The setting that turns the whole check off; on unless the owner says otherwise. */
const UPDATES_CHECK_SETTING = 'picode.updates.check';

// Where the answer is stored is `updates-check.ts`'s business, beside the shape it holds: the status
// panel reads the same answer, and two spellings of that key would be one too many.

/** The check starts this long after activation: past the work every startup actually does. */
const UPDATES_FIRST_CHECK_DELAY_MS = 30_000;

/** And then every six hours for as long as the window is open. */
const UPDATES_CHECK_INTERVAL_MS = 6 * 60 * 60_000;

/** Whether the owner wants the check to run at all. */
function updatesCheckEnabled(): boolean {
	return vscode.workspace.getConfiguration().get<boolean>(UPDATES_CHECK_SETTING, true);
}

/** The stored value as a snapshot, or `undefined` when nothing usable was stored. */
function readUpdatesSnapshot(globalState: vscode.Memento): UpdatesSnapshot | undefined {
	return parseSnapshot(globalState.get<unknown>(UPDATES_STATE_KEY));
}

/** Whether `file` lives under `dir` — path-relative, so a sibling sharing a prefix is not inside. */
function isInside(dir: string, file: string): boolean {
	const relative = path.relative(dir, file);
	return relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** Read the package actually installed in PiCode's profile, not a workspace copy. */
function installedProductVersion(profileDir: string, name: string): string | undefined {
	if (!isProductPackage(name)) { return undefined; }
	try {
		const manifest: unknown = JSON.parse(fs.readFileSync(path.join(profileDir, 'npm', 'node_modules', name, 'package.json'), 'utf8'));
		return isRecord(manifest) && typeof manifest['version'] === 'string' ? manifest['version'] : undefined;
	} catch {
		return undefined;
	}
}

/** Versions that actually run together in this internal profile. */
async function installedCompatibilityVersions(profileDir: string): Promise<Record<string, string | null | undefined>> {
	const result: Record<string, string | null | undefined> = {
		pi: readInternalPiVersion(distributionRoot(requireProfileUri())),
	};
	result['gentle-ai'] = bundledGentleAiVersion(piRuntimeRoot(distributionRoot(requireProfileUri())));
	for (const pkg of PRODUCT_PACKAGES) { result[pkg.name] = installedProductVersion(profileDir, pkg.name); }
	const binary = process.env['ENGRAM_BIN'];
	result['engram'] = !memoryEnabled() ? null : binary !== undefined && fs.existsSync(binary) ? await probeEngineVersionAsync(binary) : undefined;
	return result;
}

/** An unrelated npm install must not float PiCode's own packages. */
async function updateUnmanagedPackage(source: string, profileDir: string, log: (line: string) => void = report): Promise<{ ok: boolean; message: string }> {
	const npmProject = npmProjectFor(source, profileDir);
	let result: { ok: boolean; message: string } = { ok: false, message: vscode.l10n.t('Package {0} could not be updated.', source) };
	const update = async (): Promise<boolean> => {
		pinInstalledProductDependencies(profileDir);
		result = await updatePackage(source, { npmProject, npmCli: locateNpmCli() });
		pinInstalledProductDependencies(profileDir);
		if (result.ok) { ensureGentleCompatibility(profileDir); }
		return result.ok;
	};
	// The version in use is kept until a chat has started with the new one. A project's own packages
	// live in its folder, where PiCode keeps no copies.
	const parsed = parsePackageSource(source);
	const name = parsed?.kind === 'npm' ? parsed.name : undefined;
	const from = name === undefined ? undefined : installedNpmVersion(npmProject, name);
	if (name === undefined || from === undefined || path.relative(path.join(profileDir, 'npm'), npmProject) !== '') {
		try {
			await update();
			return result;
		} catch (error) {
			log(`Package update failed: ${String(error)}`);
			return { ok: false, message: vscode.l10n.t('Package {0} could not be updated.', source) };
		}
	}
	const to = await fetchNpmLatest(name, { log }) ?? 'latest';
	const ok = await runJoinedNpmUpdate(profileDir, [{ name, from, to }], update, log);
	return ok || !result.ok ? result : { ok: false, message: vscode.l10n.t('Package {0} could not be updated.', source) };
}

/** The version of a package npm has in a project, or `undefined`. */
function installedNpmVersion(npmProject: string, name: string): string | undefined {
	try {
		const version = (JSON.parse(fs.readFileSync(path.join(npmProject, 'node_modules', name, 'package.json'), 'utf8')) as { version?: unknown }).version;
		return typeof version === 'string' && version.length > 0 ? version : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The candidates one check compares: the runtime in force, and the npm packages of the
 * profile pi loads. Everything arrives as "installed version if readable" — the assembly
 * in `updates-check.ts` decides what is actually behind, and a missing or junk version is
 * simply not a claim the check makes.
 */
async function gatherUpdateCandidates(tested: unknown, installed: Readonly<Record<string, string | null | undefined>>): Promise<readonly CandidateTarget[]> {
	// With the machine's own pi in force there is nothing PiCode may update: that pi and its packages
	// are the owner's, and this product promises never to change them (the setting says so in as many
	// words). The check goes quiet instead of offering an update it must refuse to perform — an
	// unavailable update is not news, and a status-bar item leading to "no" is worse than none.
	if (readRuntimeMode() === 'external') {
		return [];
	}

	const candidates: CandidateTarget[] = [];

	// The runtime: the internal one from its manifest, the external one from the probe of the
	// machine's pi. Both are versions of the same npm package, so the latest is the same lookup.
	const installedPi = installed['pi'] ?? undefined;
	candidates.push({ kind: 'runtime', name: 'pi', installed: installedPi, latest: compatibleTestedVersion(tested, 'pi', installed) });

	// The npm packages of the profile in force. Git checkouts carry no version to compare and
	// are skipped.
	const scopes = packageScopes(profileInForce());
	const npmRoots = scopes.map(scope => scope.npmRoot);
	const profileDir = profileInForce();
	// Only what the owner **declared**. The list pi loads also carries modules it installed as
	// dependencies of a package (`quickjs-wasi` arrives inside `pi-lens`); offering those as updates
	// is a notice nobody can satisfy — "updating" one only declares it, npm keeps the pinned copy
	// nested, and the same notice returns on the next check.
	//
	// The mark of a declaration is its **source string**: `packageDisplayInfo` fills an entry for
	// every package (that is what the page needs), so testing for membership decided nothing — the
	// first version of this filter let everything through.
	const allPackages = piPackages(scopes, nodeFs()).packages;
	const declaredPaths = new Set(
		[...packageDisplayInfo(allPackages, scopes, {}, profileDir).entries()]
			.filter(([, info]) => info.source !== undefined && info.source.length > 0 && !isPinnedSource(info.source))
			.map(([path]) => path),
	);
	const npmPackages = allPackages.filter((found): found is PiPackage & { version: string } =>
		found.version !== undefined
		&& !isProductPackage(found.name)
		// A package the product left behind is not news: nothing here installs or uses it.
		&& !LEFT_BEHIND_PACKAGE_NAMES.includes(found.name)
		&& declaredPaths.has(found.path)
		&& npmRoots.some(root => isInside(root, found.path)));

	// The product's own packages are declared at an exact version, so the filter above leaves them
	// out; their pin is a floor the app moves itself, so they are offered like any other.
	const productPackages = PRODUCT_PACKAGES
		.map(pkg => ({ name: pkg.name, version: installedProductVersion(profileDir, pkg.name) }))
		.filter((found): found is { name: string; version: string } => found.version !== undefined);

	const checked = [...npmPackages, ...productPackages];
	const [latestVersions, engine] = await Promise.all([
		Promise.all(checked.map(found => isProductPackage(found.name) ? Promise.resolve(compatibleTestedVersion(tested, found.name, installed)) : fetchNpmLatest(found.name, { log: report }))),
		memoryEngineCandidate(tested, installed),
	]);
	checked.forEach((found, index) => {
		const latest = latestVersions[index];
		if (latest !== undefined) {
			candidates.push({ kind: 'package', name: found.name, installed: found.version, latest });
		}
	});
	if (engine !== undefined) {
		candidates.push(engine);
	}
	// A version PiCode already went back from would only fail again.
	const failed = await failedVersions(profileDir);
	return candidates.filter(target => target.kind !== 'package' || target.latest === undefined || failed[target.name] !== target.latest);
}

/** The PiCode version, as the person knows it; the editor's own number is a different one. */
function picodeVersion(): string | undefined {
	try {
		const product: unknown = JSON.parse(fs.readFileSync(path.join(vscode.env.appRoot, 'product.json'), 'utf8'));
		return isRecord(product) && typeof product['picodeVersion'] === 'string' ? product['picodeVersion'] : undefined;
	} catch {
		return undefined;
	}
}

/** The user and computer names, which can show up in what a command prints. */
function personalNames(): string[] {
	const names = [os.hostname(), path.basename(os.homedir())];
	try {
		names.push(os.userInfo().username);
	} catch {
		// Without a user entry the other two are enough.
	}
	return names;
}

/**
 * A failure the person can act on: the message, plus a way to copy what happened or report it on GitHub.
 * The details carry `cause`, what the update logged, without paths, accounts, keys or chat text
 * (`failure-details.ts`). GitHub opens with the report filled in, and the person decides whether to send it.
 */
async function showFailureWithHelp(message: string, cause: readonly string[]): Promise<void> {
	const copy = vscode.l10n.t('Copy details');
	const reportIssue = vscode.l10n.t('Report on GitHub');
	const version = picodeVersion();
	const details = failureDetails({
		message,
		cause,
		environment: [`${vscode.env.appName}${version === undefined ? '' : ` ${version}`} · editor ${vscode.version} · ${process.platform} ${process.arch}`],
		names: personalNames(),
		at: new Date(),
	});
	const choice = await vscode.window.showWarningMessage(message, copy, reportIssue);
	if (choice === copy) {
		await vscode.env.clipboard.writeText(details);
		void vscode.window.showInformationMessage(vscode.l10n.t('Copied. Paste it wherever you need to share it.'));
	} else if (choice === reportIssue) {
		const url = `https://github.com/Tomas-Platero/PiCode/issues/new?title=${encodeURIComponent(details.split('\n', 1)[0]!.slice(0, 120))}&body=${encodeURIComponent(`What happened:\n\n${details}\n`)}`;
		await vscode.env.openExternal(vscode.Uri.parse(url));
	}
}

/**
 * One check, run and stored: the snapshot is what the status bar and the notification read,
 * and what the next start finds in globalState.
 */
async function runUpdateCheck(globalState: vscode.Memento): Promise<UpdatesSnapshot | undefined> {
	const targets = readRuntimeMode() === 'external' ? [] : updatableTargets(await gatherUpdateCandidates(await fetchTestedVersions(), await installedCompatibilityVersions(profileInForce())));
	const snapshot: UpdatesSnapshot = { checkedAt: Date.now(), targets };
	await globalState.update(UPDATES_STATE_KEY, snapshot);
	return snapshot;
}

/**
 * The whole update surface, registered once: the status-bar item, the command behind it, the
 * notification with its two buttons, and the `pi update` flow the Update button runs.
 */
function registerUpdateChecks(context: vscode.ExtensionContext): void {
	// Left of the status bar, low priority: the corner the owner reads, without pushing the
	// editor's own indicators around.
	const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1_000);
	status.name = vscode.l10n.t('PiCode updates');
	status.text = vscode.l10n.t('$(cloud-download) PiCode updates');
	status.command = 'picode.updates.show';
	context.subscriptions.push(status);

	const showStatus = (snapshot: UpdatesSnapshot | undefined): void => {
		if (snapshot !== undefined && snapshot.targets.length > 0) {
			status.tooltip = vscode.l10n.t('PiCode: updates available — {0}', describeTargets(snapshot.targets));
			status.show();
		} else {
			status.hide();
		}
	};

	/**
	 * The update itself: stop the chat's pi, update what the last check found behind, then reload.
	 *
	 * Three parts, each only when the check found it behind (all of pi's when there is no answer yet):
	 * pi and the packages the owner installed (`pi update`), the product's own packages, whose pin is
	 * a floor the app moves (`updateProductPackages`), and the memory engine (`memory-update.ts`).
	 */
	/**
	 * Runs every update the last check found. `quiet` is the automatic run (update mode Automatic):
	 * a failure goes to the log and the usual notice instead of an error, and success says so once,
	 * gently, without asking for anything.
	 */
	const runUpdateFlow = async (quiet = false): Promise<boolean> => {
		// What this run logged, for the person who wants to copy or report a failure.
		const cause: string[] = [];
		const note = (line: string): void => {
			cause.push(line);
			report(line);
		};
		const tell = (message: string): void => {
			if (quiet) {
				report(`updates: the automatic update stopped (${message})`);
				showUpdatesNotice(readUpdatesSnapshot(context.globalState));
			} else {
				void showFailureWithHelp(message, cause);
			}
		};
		// The check is quiet with the machine's pi in force, but a snapshot from before a runtime switch
		// (or the status-bar item it left) must not be able to talk this flow into writing there.
		if (readRuntimeMode() === 'external') {
			if (!quiet) {
				void vscode.window.showInformationMessage(vscode.l10n.t('PiCode: the agent installed on your computer and its packages update where they live. PiCode never writes to them.'));
			}
			return false;
		}
		const cliEntry = piCliEntry();
		if (!fs.existsSync(cliEntry)) {
			tell(vscode.l10n.t('PiCode could not be updated: its agent is missing from this installation.'));
			return false;
		}
		const tested = await fetchTestedVersions();
		const installed = await installedCompatibilityVersions(profileInForce());
		const candidates = updatableTargets(await gatherUpdateCandidates(tested, installed));
		const firstProtected = candidates.find(target => target.kind !== 'package' || isProductPackage(target.name));
		const targets = candidates.filter(target => target.kind === 'package' && !isProductPackage(target.name) || target === firstProtected);
		const products = targets.filter(target => target.kind === 'package' && isProductPackage(target.name));
		const engine = targets.find(target => target.kind === 'engine');
		let engineRestarted = false;
		const piPackages = targets.filter(target => target.kind === 'package' && !isProductPackage(target.name));
		const runtime = targets.find(target => target.kind === 'runtime');
		const runtimeWork = runtime !== undefined;
		if (targets.length === 0) {
			await context.globalState.update(UPDATES_STATE_KEY, undefined);
			showStatus(undefined);
			return true;
		}
		// The chat runs pi in this very process: its session must be gone before the files under
		// it change, or it keeps running the code being replaced.
		resetChatSession();
		if (runtimeWork && runtime !== undefined) {
			const profileDir = profileInForce();
			let result: { ok: boolean; message: string } | undefined;
			const updated = await runRecoverableRuntimeUpdate(profileDir, piRuntimeDir(), runtime.installed, runtime.latest, async () => {
				result = await runPiUpdate({ testedVersions: tested, installedVersions: installed, version: runtime.latest, cliEntry, runtimeDir: piRuntimeDir(), profileDir, npmCli: locateNpmCli(), agentList: await fetchAgentList(runtime.latest) });
				return result.ok;
			}, note);
			if (!updated) {
				tell(result?.message ?? vscode.l10n.t('PiCode could not update its agent.'));
				return false;
			}
			try {
				ensureGentleCompatibility(profileInForce());
			} catch (error) {
				note(`gentle-pi compatibility fix failed: ${String(error)}`);
				tell(vscode.l10n.t('Package {0} could not be updated.', 'gentle-pi'));
				return false;
			}
		}
		// The product's own first: a package the person installed joins the copy that keeps, and one
		// that cannot be updated does not hold back the rest.
		let failure: string | undefined;
		if (products.length > 0) {
			const result = await updateProductPackages(products, note);
			if (!result.ok) {
				failure = result.message;
			}
		}
		for (const target of piPackages) {
			const result = await updateUnmanagedPackage(`npm:${target.name}`, profileInForce(), note);
			if (!result.ok) {
				failure ??= result.message;
			}
		}
		if (failure !== undefined) {
			tell(failure);
			return false;
		}
		if (engine !== undefined) {
			// The owner already said Update: the engine's own question is answered yes.
			const result = await updateEngine({ profileDir: profileInForce(), home: os.homedir(), currentVersion: engine.installed, testedVersions: tested, installedVersions: installed, confirm: async () => true, progress: line => note(`updates: ${line}`) });
			if (!result.ok) {
				tell(vscode.l10n.t('PiCode: the memory engine was not updated. {0}', result.message));
				return false;
			}
			// The old engine keeps serving until it is restarted: do it now, so the update takes effect.
			if (result.restart === true) {
				const restart = await restartMemory(line => note(`updates: ${line}`), profileInForce());
				engineRestarted = restart === 'restarted';
				if (restart === 'failed') { tell(vscode.l10n.t('Package {0} could not be updated.', vscode.l10n.t('Memory engine'))); return false; }
			}
		}
		// The optimistic clear: the new version is on disk, the reload loads it, and the check
		// that runs after the reload rebuilds the truth from scratch.
		await context.globalState.update(UPDATES_STATE_KEY, undefined);
		showStatus(undefined);
		const reloadLabel = vscode.l10n.t('Reload Window');
		if (quiet) {
			// Nothing to decide: the next chat already loads the new pi. The reload is only a shortcut.
			forgetPiRuntime();
			void vscode.window.showInformationMessage(vscode.l10n.t('PiCode is up to date. Your next chat already uses the new version.'), reloadLabel).then(choice => {
				if (choice === reloadLabel) {
					void vscode.commands.executeCommand('workbench.action.reloadWindow');
				}
			});
			return true;
		}
		// The memory engine runs on its own, outside the window: a reload keeps the old one serving.
		void vscode.window.showInformationMessage(
			engine === undefined || engineRestarted
				? vscode.l10n.t('PiCode updated. Reload the window to start using the new version.')
				: vscode.l10n.t('PiCode updated. Reload the window to use the new packages; the new memory engine starts the next time PiCode opens.'),
			reloadLabel,
		).then(choice => {
			if (choice === reloadLabel) {
				void vscode.commands.executeCommand('workbench.action.reloadWindow');
			}
		});
		return true;
	};

	/** Forgets npm's cached answers: what was "latest" before an update may not be after it. */
	const forgetUpdateAnswers = (): void => {
		clearPackageUpdateCache();
	};

	const showUpdatesNotice = (snapshot: UpdatesSnapshot | undefined): void => {
		if (snapshot === undefined || snapshot.targets.length === 0) {
			void vscode.window.showInformationMessage(vscode.l10n.t('PiCode: everything is up to date.'));
			return;
		}
		const updateLabel = vscode.l10n.t('Update');
		void vscode.window.showInformationMessage(
			vscode.l10n.t('PiCode: updates available — {0}', describeTargets(snapshot.targets)),
			updateLabel,
			vscode.l10n.t('Later'),
		).then(choice => {
			if (choice === updateLabel) {
				void runUpdateFlow();
			}
			// "Later" and a dismissal need no action: the status-bar item stays until the update
			// happens or a check says clean.
		});
	};

	context.subscriptions.push(vscode.commands.registerCommand('picode.updates.show', () =>
		showUpdatesNotice(readUpdatesSnapshot(context.globalState))));

	/** Update mode Automatic covers everything: PiCode itself, pi, its packages and the memory engine. */
	const automaticUpdates = (): boolean => vscode.workspace.getConfiguration('update').get<string>('mode', 'default') === 'default';
	let autoTimer: ReturnType<typeof setTimeout> | undefined;
	/** Applies what the check found, but never in the middle of an answer: it waits for the chats to finish. */
	const applyAutomatically = (): void => {
		if (autoTimer !== undefined) {
			return;
		}
		const attempt = (): void => {
			autoTimer = undefined;
			if (!automaticUpdates() || (readUpdatesSnapshot(context.globalState)?.targets.length ?? 0) === 0) {
				return;
			}
			if (chatIsAnswering()) {
				autoTimer = setTimeout(attempt, 60_000);
				return;
			}
			void runUpdateFlow(true);
		};
		attempt();
	};

	// The check in flight, so a click while a background check runs waits for its answer.
	let checking: Promise<'done' | 'failed'> | undefined;
	let firstBackgroundCheck = true;
	/**
	 * One check, run now: by the timer on its own rhythm, or by the owner asking (`picode.updates.check`).
	 *
	 * `force` is that second case. The setting silences the **background** check; somebody asking for an
	 * answer out loud has already overruled it, so a manual check runs even with the setting off.
	 */
	const scheduledCheck = async (force = false): Promise<'done' | 'failed' | 'skipped'> => {
		// One flight at a time — a slow registry must not stack checks — and the setting is read
		// at fire time, so turning it off silences the check without a restart.
		if (checking) {
			return force ? checking : 'skipped';
		}
		if (!force && !updatesCheckEnabled()) {
			return 'skipped';
		}
		// Asked for out loud ("Check again"): forget what was cached, so the answer describes the
		// disk as it is now rather than as it was before the update.
		if (force) {
			forgetUpdateAnswers();
		}
		const run = (async (): Promise<'done' | 'failed'> => {
			try {
				const snapshot = await runUpdateCheck(context.globalState);
				showStatus(snapshot);
				// Automatic: no question to ask, the update just happens (once the chats are quiet).
				if (!force && snapshot !== undefined && snapshot.targets.length > 0 && automaticUpdates() && readRuntimeMode() !== 'external') {
					applyAutomatically();
				} else if (firstBackgroundCheck && snapshot !== undefined && snapshot.targets.length > 0) {
					// Say it once, on the first background check of the session, when something new appeared
					// since the last time. After that the status bar carries the news until the owner acts.
					void showUpdatesNotice(snapshot);
				}
				firstBackgroundCheck = false;
			} catch (error) {
				report(`updates: the check failed (${error instanceof Error ? error.message : String(error)})`);
				// Offline on startup: the last answer is all there is, and it is still worth saying once.
				const cached = readUpdatesSnapshot(context.globalState);
				if (firstBackgroundCheck && cached !== undefined && cached.targets.length > 0) {
					void showUpdatesNotice(cached);
				}
				firstBackgroundCheck = false;
				return 'failed';
			}
			return 'done';
		})();
		checking = run;
		try {
			return await run;
		} finally {
			checking = undefined;
		}
	};

	// The last check's answer survives restarts, so the item is back the moment the window is —
	// before the first check of this session has run.
	showStatus(readUpdatesSnapshot(context.globalState));
	// If a previous check already found updates, the first check of this session runs early, and its
	// answer is the one toast of the session. Toasting the stored answer as well showed two notices,
	// the older one with versions that were no longer installed.
	const cachedSnapshot = readUpdatesSnapshot(context.globalState);
	const firstCheckDelay = cachedSnapshot !== undefined && cachedSnapshot.targets.length > 0 ? 8_000 : UPDATES_FIRST_CHECK_DELAY_MS;
	const firstCheck = setTimeout(() => { void scheduledCheck(); }, firstCheckDelay);
	const interval = setInterval(() => { void scheduledCheck(); }, UPDATES_CHECK_INTERVAL_MS);
	context.subscriptions.push(new vscode.Disposable(() => {
		clearTimeout(firstCheck);
		clearInterval(interval);
		if (autoTimer !== undefined) {
			clearTimeout(autoTimer);
		}
	}));

	// The status panel's Updates block reaches the very same two flows: this extension has one update
	// path and one check path, and the panel is a second door onto them, not a second copy of them.
	context.subscriptions.push(vscode.commands.registerCommand(UPDATES_APPLY_COMMAND, () => runUpdateFlow()));
	context.subscriptions.push(vscode.commands.registerCommand(UPDATES_CHECK_COMMAND, () => scheduledCheck(true)));

	// Dictation: the card's three buttons. Nothing is fetched until the owner presses Download, and
	// the size is on the card before they do.
	context.subscriptions.push(vscode.commands.registerCommand(VOICE_DOWNLOAD_COMMAND, async () => {
		const result = await voice.start();
		if (result.ok) {
			void vscode.window.showInformationMessage(vscode.l10n.t('Dictation is ready.'));
		} else if (!result.cancelled) {
			void vscode.window.showErrorMessage(vscode.l10n.t('Dictation could not be downloaded. {0}', result.message));
		}
	}));
	context.subscriptions.push(vscode.commands.registerCommand(VOICE_CANCEL_COMMAND, () => voice.cancel()));

	// The setup window can only note that the owner wants dictation; the transfer itself happens here,
	// where its progress shows and it can be cancelled. The note is spent the moment it is read.
	const voiceSettings = vscode.workspace.getConfiguration('picode.voice');
	if (voiceSettings.get<boolean>('downloadOnStart') === true) {
		void voiceSettings.update('downloadOnStart', false, vscode.ConfigurationTarget.Global);
		if (shouldDownloadOnStart(true, voice.status())) {
			void vscode.commands.executeCommand(VOICE_DOWNLOAD_COMMAND);
		}
	}

	// Listening. The chat polls for what was heard: the phrase so far, finished phrases, and the end
	// at the time limit. Events wait here until asked for, so a poll never misses one.
	let heard: SessionEvent[] = [];
	// The loudest moment since the last poll, so a short syllable between two polls still shows.
	let level = 0;
	let levelSeen = false;
	const voiceWorker = () => forkVoiceWorker(path.join(context.extensionPath, 'out', 'voice-worker.js'));
	const dictation = new VoiceSession(
		voiceWorker,
		voiceDir(os.homedir()),
		event => {
			if (event.kind === 'level') {
				level = levelSeen ? Math.max(level, event.value) : event.value;
				levelSeen = true;
			} else {
				heard.push(event);
			}
		},
	);
	dictation.customModel = customVoiceModel;
	dictation.words = () => dictationWords(vscode.workspace.getConfiguration('picode.voice').get('words'));
	dictation.microphone = () => (vscode.workspace.getConfiguration('picode.voice').get<string>('microphone') ?? '').trim();
	// Nothing to ask with until the engine is downloaded.
	context.subscriptions.push(vscode.commands.registerCommand(VOICE_MICROPHONES_COMMAND, async (): Promise<Microphone[]> =>
		voice.status().state === 'ready' ? readMicrophones(voiceWorker, voiceDir(os.homedir())) : []));
	// Choosing another model: the engine is loaded again with it on the next dictation, and the card
	// asks for what that choice needs (the whole model, or just the engine).
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
		if (event.affectsConfiguration('picode.voice.model') || event.affectsConfiguration('picode.voice.customModelFolder') || event.affectsConfiguration('picode.voice.language')) {
			dictation.dispose();
			if (voice.status().state !== 'downloading') {
				voice = makeVoice();
			}
		}
	}));
	const drain = (): SessionEvent[] => { const events = heard; heard = []; return events; };
	context.subscriptions.push(new vscode.Disposable(() => dictation.dispose()));
	context.subscriptions.push(vscode.commands.registerCommand(VOICE_LISTEN_COMMAND, async (): Promise<{ ok: boolean; message?: string; needsDownload?: boolean }> => {
		if (voice.status().state !== 'ready') {
			return voice.status().state === 'downloading'
				? { ok: false, message: vscode.l10n.t('Dictation is still downloading.') }
				: { ok: false, needsDownload: true, message: vscode.l10n.t('Dictation is not downloaded yet.') };
		}
		const custom = customVoiceModel();
		if (custom !== undefined) {
			const found = findVoiceModel(custom.folder);
			if (!found.ok) {
				return { ok: false, message: found.message };
			}
		}
		heard = [];
		level = 0;
		levelSeen = false;
		try {
			await dictation.start();
			return { ok: true };
		} catch (err) {
			return { ok: false, message: err instanceof Error ? err.message : vscode.l10n.t('Dictation could not start.') };
		}
	}));
	context.subscriptions.push(vscode.commands.registerCommand(VOICE_POLL_COMMAND, (): { events: SessionEvent[]; active: boolean; level: number } => {
		levelSeen = false;
		return { events: drain(), active: dictation.state === 'listening', level };
	}));
	context.subscriptions.push(vscode.commands.registerCommand(VOICE_FINISH_COMMAND, async (): Promise<{ events: SessionEvent[]; error?: string }> => {
		try {
			await dictation.stop();
			return { events: drain() };
		} catch (err) {
			return { events: drain(), error: err instanceof Error ? err.message : vscode.l10n.t('Dictation failed.') };
		}
	}));
	context.subscriptions.push(vscode.commands.registerCommand(VOICE_REMOVE_COMMAND, async () => {
		if (!(await voice.remove())) {
			void vscode.window.showWarningMessage(vscode.l10n.t('Wait for the download to finish, or cancel it, before removing dictation.'));
		}
	}));
}

function requireProfileUri(): vscode.Uri {
	if (profileUri === undefined) {
		throw new Error('PiCode: the connector has not activated yet, so it does not know where pi\'s profile is.');
	}
	return profileUri;
}

// Dictation's one holder of "downloading now": the status card reads it, the commands drive it.
/** The folder of the person's own dictation model, when they chose to use one; otherwise PiCode's own. */
function customVoiceModel(): { readonly folder: string; readonly language: string } | undefined {
	const settings = vscode.workspace.getConfiguration('picode.voice');
	const folder = (settings.get<string>('customModelFolder') ?? '').trim();
	if (settings.get<string>('model') !== 'custom' || folder === '') {
		return undefined;
	}
	return { folder, language: (settings.get<string>('language') ?? '').trim() };
}

const makeVoice = () => new VoiceController(os.homedir(), voiceManifestFor(process.platform, process.arch, customVoiceModel() !== undefined), { install: installVoice, readState: readVoiceState, remove: removeVoice, downloadSize: voiceDownloadSize });
let voice = makeVoice();
/** The editor's encrypted secret storage, for the cloud services PiCode signs in to itself. */
let nativeSecrets: vscode.SecretStorage | undefined;

/** How each installed app stood when its sign-in was last read. */
let appStates: Readonly<Record<string, string>> = {};
let appStatesAt = 0;
let appStatesAsked = 0;
const APP_STATES_MS = 10 * 60_000;
const APP_STATES_RETRY_MS = 60_000;

/**
 * The apps for the status readings, which come every few seconds. Reading the sign-ins starts a
 * program, so the answer is the last one known and a new look runs behind it, for the next reading.
 */
async function readAppConnectors(): Promise<{ readonly raw: unknown; readonly states: Readonly<Record<string, string>> }> {
	const raw: unknown = await Promise.resolve(vscode.commands.executeCommand(PLUGINS_LIST_COMMAND, true)).catch(() => []);
	const names = (Array.isArray(raw) ? raw : []).map(item => String((item as { name?: unknown } | null)?.name));
	const now = Date.now();
	const stale = now - appStatesAt > APP_STATES_MS || names.some(name => appStates[name] === undefined);
	if (names.length > 0 && stale && now - appStatesAsked > APP_STATES_RETRY_MS) {
		appStatesAsked = now;
		void vscode.commands.executeCommand('picode.plugins.accounts').then(undefined, () => { /* asked again later */ });
	}
	return { raw, states: appStates };
}

/** Undo an unfinished update while nothing is open, saying so: it can take minutes. */
async function settleUpdatesBeforeStart(extensionUri: vscode.Uri, log: (line: string) => void): Promise<void> {
	if (readRuntimeMode() !== 'internal') {
		return;
	}
	let finished!: () => void;
	const done = new Promise<void>(resolve => { finished = resolve; });
	try {
		const restored = await settleUnfinishedUpdates(profileDirectory(extensionUri), piRuntimeRoot(distributionRoot(extensionUri)), () => {
			void vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Undoing an update that did not finish. This can take a few minutes…') }, () => done);
		});
		if (restored.length > 0) {
			log(`update recovery: an unfinished update of ${restored.join(', ')} was undone`);
			void vscode.window.showInformationMessage(vscode.l10n.t('An agent update didn\'t finish, so PiCode went back to the version you had. You can update again whenever you want.'));
		}
	} catch (error) {
		// The first message tries again and says what went wrong.
		log(`update recovery: could not undo the unfinished update (${String(error)})`);
	} finally {
		finished();
	}
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
	// The setup may still be on screen over this window, writing the profile: nothing here reads or
	// writes it until it is done. Without a setup (or without that command) this returns at once.
	await vscode.commands.executeCommand('_picode.setup.whenDone').then(undefined, () => undefined);

	const activationStart = performance.now();
	// The PiCode log, kept with the window's logs: what pi reports and any work that ran slow.
	const picodeLog = vscode.window.createOutputChannel('PiCode', { log: true });
	context.subscriptions.push(picodeLog);
	nativeSecrets = context.secrets;
	// Before any chat: Google sign-ins are opened with this key.
	useVaultKey(vaultKey(context.secrets).catch(error => {
		picodeLog.warn(`no key for Google sign-ins: ${error instanceof Error ? error.message : String(error)}`);
		return undefined;
	}), () => internalProfileDir(distributionRoot(requireProfileUri())));
	// A server that asks before changing something: only the person's click says yes.
	useConfirm(async (message, choices) => {
		const buttons = choices ?? [vscode.l10n.t('Allow')];
		const items = buttons.map((title, at) => ({ title, at }));
		return (await vscode.window.showWarningMessage(vscode.l10n.t('A connected app asks you to confirm'), { modal: true, detail: message }, ...items))?.at;
	});
	// The live output of the commands the agent runs, in its own channel of the Output panel.
	const commandLog = vscode.window.createOutputChannel('PiCode Commands', { log: true });
	context.subscriptions.push(commandLog);
	setCommandOutputSink(commandLog);
	onSlowWork(line => picodeLog.warn(line));
	picodeLog.info(`activating, ${Math.round(process.uptime() * 1000)} ms after the extension host started`);
	queueMicrotask(() => {
		const ms = performance.now() - activationStart;
		recordTiming('activation', ms);
		picodeLog.info(`activated in ${Math.round(ms)} ms`);
	});
	// Everything this window starts — pi in process, npm, the helpers a package may run — inherits
	// the product's fixed environment: nothing is fetched by an install script, nothing reports usage.
	applyProductEnv(process.env, profileDirectory(context.extensionUri));
	// Before anything here opens the agent's packages (see `settleUnfinishedUpdates`).
	await settleUpdatesBeforeStart(context.extensionUri, line => picodeLog.warn(line));
	// Passwords pi's commands ask for (git, ssh, sudo -A) are asked here, masked, and go only to
	// that program (`askpass.ts`). Off in Settings, the commands fail as they did before.
	if (vscode.workspace.getConfiguration().get<boolean>('picode.chat.askForPasswords') !== false) {
		void startAskpassServer(async (prompt, kind) => vscode.window.showInputBox({
			title: vscode.l10n.t('A command PiCode is running is asking'),
			prompt,
			password: kind === 'secret',
			ignoreFocusOut: true,
			placeHolder: kind === 'secret' ? vscode.l10n.t('Only this command receives it. It never reaches the chat.') : undefined,
		})).then(server => {
			Object.assign(process.env, askpassEnv(server, path.join(context.extensionPath, 'askpass'), process.execPath));
			context.subscriptions.push(server);
		}, error => picodeLog.warn(`passwords for commands are not available: ${error instanceof Error ? error.message : String(error)}`));
	}
	const syncGentleReview = () => {
		process.env[GENTLE_REVIEW_ENV] = vscode.workspace.getConfiguration().get<boolean>(GENTLE_REVIEW_SETTING) === true ? '1' : '0';
	};
	syncGentleReview();
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
		if (e.affectsConfiguration(GENTLE_REVIEW_SETTING)) {
			syncGentleReview();
		}
	}));
	// gentle-pi's subagents are child pi processes: they start the pi this editor carries.
	pointChildPiAtThisPi(
		path.join(piRuntimeRoot(distributionRoot(context.extensionUri)), 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'cli.js'),
		candidate => fs.existsSync(candidate),
	);
	// A subagent whose own model is refused carries on with the chat's model.
	Object.assign(process.env, subagentInjectionEnv(
		path.join(profileDirectory(context.extensionUri), 'npm', 'node_modules', 'gentle-pi'),
		path.join(context.extensionUri.fsPath, 'out', 'subagent-model-fallback.js'),
		candidate => fs.existsSync(candidate),
	));
	// What those children do, and when: a line each in the log, so an agent that fails to end can be read.
	traceChildPi(require('node:child_process'), line => logLine('pi', line));
	// Modules that imported `spawn` by name see the wrapped one.
	require('node:module').syncBuiltinESMExports();
	profileUri = context.extensionUri;

	// One switch turns every AI feature off: `chat.disableAIFeatures`. The editor hides the chat with
	// it; here nothing else starts either — no pi, no Gentle AI, no memory engine, no provider — so
	// switching it on is a real shutdown and not a hidden panel over running processes. Changing it
	// while the window is open stops the memory engine at once and offers the reload that finishes it.
	const aiIsOff = (): boolean => vscode.workspace.getConfiguration('chat').get<boolean>('disableAIFeatures') === true;
	const aiWasOff = aiIsOff();
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
		if (!event.affectsConfiguration('chat.disableAIFeatures') || aiIsOff() === aiWasOff) {
			return;
		}
		if (aiIsOff()) {
			stopStartedMemory();
		}
		void vscode.window.showInformationMessage(
			aiIsOff() ? vscode.l10n.t('PiCode AI is off. Reload the window to finish shutting it down.') : vscode.l10n.t('PiCode AI is on. Reload the window to start it.'),
			vscode.l10n.t('Reload Window'),
		).then(choice => {
			if (choice !== undefined) {
				void vscode.commands.executeCommand('workbench.action.reloadWindow');
			}
		});
	}));
	if (aiWasOff) {
		return;
	}
	context.subscriptions.push(onDidChangeModels);
	context.subscriptions.push(vscode.lm.registerLanguageModelChatProvider(VENDOR, provider));

	// The "before" half of the chat's change card: the diff the card opens compares the real
	// file against the snapshot the turn took, which exists nowhere on disk — a content
	// provider on the before-scheme is what serves it. The path a snapshot URI carries is
	// encoded whole, so any absolute path (drives and backslashes included) round-trips.
	context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(PICODE_BEFORE_SCHEME, {
		provideTextDocumentContent(uri: vscode.Uri): string | undefined {
			return beforeContentFor(absolutePathOfBeforeUriPath(uri.path));
		},
	}));

	// The editor owns the packages of its own profile: whatever the settings declare and the disk
	// lacks is installed here, in one hidden npm run, before anything loads pi. Left alone, pi's
	// own loader installs each missing declaration with its own npm process
	// (`package-manager.js`: `resolvePackageSources` → `installNpm`, one spec per spawn, no
	// `windowsHide`), and on Windows every one of those flashed a console window — sixteen
	// declarations, sixteen windows, on every load until the tree was whole. This run is the
	// whole tree; the wizard's steps only navigate and the chat waits for the same guard, so no
	// pi load ever finds a package to install. Failures are one sentence, not silence.
	void ensureProfilePackages({
		profileDir: profileDirectory(context.extensionUri),
		runtimeRoot: piRuntimeRoot(distributionRoot(context.extensionUri)),
		npmCli: locateNpmCli(),
		log: line => logLine('picode', line),
	}).then(outcome => {
		if (outcome.failed > 0) {
			void vscode.window.showInformationMessage(outcome.failed === 1
				? vscode.l10n.t('PiCode: {0} package of your profile could not be installed — {1}.', outcome.failed, outcome.lines[outcome.lines.length - 1] ?? vscode.l10n.t('see the log for the reason'))
				: vscode.l10n.t('PiCode: {0} packages of your profile could not be installed — {1}.', outcome.failed, outcome.lines[outcome.lines.length - 1] ?? vscode.l10n.t('see the log for the reason')));
		}
	});

	// `@pi` in the editor's own chat. This is what makes the chat exist: the editor hides its
	// chat when there is no agent to talk to, and this supplies one — the editor's agent, not a
	// surface of ours. Nothing to configure: it finds pi and its profile by itself.
	// The chat's profile is resolved per request by the agent (see `agent.ts`), so a
	// runtime switch takes effect without a window reload. What PiCode projects for pi
	// keeps going to PiCode's own profile either way.
	// Which model each Gentle agent answers with: the status view's row opens the agent profiles page,
	// the same page the chat's `/gentle:profiles` opens.
	context.subscriptions.push(vscode.commands.registerCommand(AGENT_MODELS_COMMAND, () => vscode.commands.executeCommand('picode.providersModels.open', 'agents')));
	context.subscriptions.push(...registerAgentModelsStateCommands(profileDirectory(context.extensionUri), resetChatSession));
	// Settings › Your agent › Code review: one switch for every project, and the open project's exception.
	// "Everywhere" also turns PiCode's own review setting on or off, so there is one switch, not two.
	{
		const reviewFolder = () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
		const reviewRuntime = () => piRuntimeRoot(distributionRoot(context.extensionUri));
		const readMode = async (): Promise<ReviewModeState> => {
			const state = await readReviewMode(reviewRuntime(), profileDirectory(context.extensionUri), reviewFolder());
			const enabled = vscode.workspace.getConfiguration().get<boolean>(GENTLE_REVIEW_SETTING) === true;
			return { ...state, everywhere: enabled && state.everywhere };
		};
		context.subscriptions.push(
			vscode.commands.registerCommand(REVIEW_MODE_COMMAND, readMode),
			vscode.commands.registerCommand(REVIEW_MODE_SET_COMMAND, async (change: ReviewModeChange): Promise<ReviewModeState> => {
				if (change?.scope === 'everywhere') {
					await vscode.workspace.getConfiguration().update(GENTLE_REVIEW_SETTING, change.on === true, vscode.ConfigurationTarget.Global);
				}
				if (change?.scope === 'everywhere' || change?.scope === 'project') {
					await changeReviewMode(reviewRuntime(), profileDirectory(context.extensionUri), reviewFolder(), { scope: change.scope, on: change.on === true });
				}
				return readMode();
			}),
		);
	}
	// Settings › Your agent › Your instructions: the owner's own instructions, read and saved for the chat's agent.
	context.subscriptions.push(...registerInstructionsCommands(() => chatAgentDir(distributionRoot(context.extensionUri)), resetChatSession));
	// Gentle's agent profiles: the settings page, the chat's chip and each editor profile's own choice.
	context.subscriptions.push(...registerAgentProfilesCommands(profileDirectory(context.extensionUri)));
	context.subscriptions.push(startTimeMachine(context.globalStorageUri.fsPath, line => logLine('pi', line)));
	context.subscriptions.push(startUnreadChanges(context.workspaceState));
	context.subscriptions.push(startShareComments(context.globalState));
	context.subscriptions.push(startCloudCopies(context.globalState, memoryBinary, line => logLine('pi', line)));
	context.subscriptions.push(startPulse(context.globalState, () => path.join(profileInForce(), 'sessions')));
	const piParticipant = registerPiAgent(context, {
		distributionRoot: distributionRoot(context.extensionUri),
		log: line => logLine('pi', line),
		// `/gentle:profiles` (and the older `/gentle:models`) open the editor's agent profiles page,
		// the version of Gentle's terminal screen this editor can draw.
		chooseAgentModels: async () => {
			await vscode.commands.executeCommand('picode.providersModels.open', 'agents');
			return vscode.l10n.t('Opened your agent profiles.');
		},
	});

	// pi's own extension commands (`/omni` and its fellows) in the input's slash list,
	// read from the runtime in force — the external pi's registry when it runs, the live
	// session's own otherwise. A runtime switch re-reads; a session change fires through
	// `onPiSessionChanged`.
	const piCommands = registerPiCommandPromptFiles(context, {
		distributionRoot: distributionRoot(context.extensionUri),
		log: line => logLine('pi', line),
		liveSessionCommands,
		onSessionChanged: onPiSessionChanged,
		isTerminalOnly: isLearnedTerminalOnly,
	});
	piCommandResources = piCommands.list;
	context.subscriptions.push(piCommands);

	// The MCP servers pi runs are written from the settings row, and followed while the editor is
	// open: adding one in the form is what makes it available to pi.
	applyMcpServers(profileDirectory(context.extensionUri));
	// A provider that needs no key (a local router) gets pi's dummy one, or pi refuses its models.
	fillKeylessProviders(profileDirectory(context.extensionUri));
	// NaN entries an older PiCode wrote run tools on the wrong endpoint; refresh them once from
	// the service's own catalogue, in the background.
	void refreshStaleNanProfile(profileDirectory(context.extensionUri)).then(
		row => { if (row !== undefined) { onDidChangeModels.fire(); } },
		error => picodeLog.warn(`models: NaN's catalogue could not be refreshed (${error instanceof Error ? error.message : String(error)})`),
	);
	// Memory: pi's engine, declared to this profile and woken for the editor's own surfaces. It is
	// joined, never restarted, when it already serves this store — the same store another agent on
	// the machine may be using right now. Detached on purpose: it outlives the window, so the next
	// start finds it instead of opening another one over the same base.
	// The block exists only while memory is on: the manifest's `when` reads this key, written
	// here before the views are created and again whenever the switch is flicked.
	void vscode.commands.executeCommand('setContext', MEMORY_ENABLED_CONTEXT, memoryEnabled());
	startMemory(profileDirectory(context.extensionUri), line => logLine('memory', line));
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration('picode.mcp.servers')) {
				applyMcpServers(profileDirectory(context.extensionUri));
			}
			// The switch, and the engine it points at: both are answered by the same call. Off
			// takes the declaration and the protocol away; on puts them back and wakes the
			// engine. The store is never touched, so nothing is lost either way.
			if (event.affectsConfiguration('picode.memory.enabled')) {
				void vscode.commands.executeCommand('setContext', MEMORY_ENABLED_CONTEXT, memoryEnabled());
				startMemory(profileDirectory(context.extensionUri), line => logLine('memory', line));
			}
			// The runtime in force changed, so the command list belongs to another pi's
			// registry: the slash list re-reads.
			if (event.affectsConfiguration(PICODE_RUNTIME_SETTING)) {
				piCommands.refresh();
			}
			// The declared rows changed, so the answers the endpoint cache holds can no longer be
			// trusted: they are dropped and the picker is told to ask again — which serves the
			// profile immediately and refreshes the endpoints in the background.
			if (event.affectsConfiguration('picode.providers') || event.affectsConfiguration('pi.providers')) {
				configuredModelsCache.clear();
				onDidChangeModels.fire();
			}
		}),
	);
	// A folder added or removed changes the working directory a discovery session would
	// read, so the command list is read again.
	context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => piCommands.refresh()));
	context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => piCommands.refresh()));

	// Connecting a provider with a subscription. It is a **list** and not a chain of windows: pi
	// says which of its providers can be logged in with an account the owner already pays for,
	// and the editor's own quick pick is where he chooses. The endpoints with an address and a
	// dialect have their own form in the settings row, and never come through here.
	// pi's own sessions, in the editor's Sessions panel. Nothing in the editor lists the
	// runtime profile's sessions directory; this provider is the bridge, and the import
	// fires it when a tree of transcripts lands.
	// pi's own conversations, in the editor's Sessions panel: the one list. The transcripts pi
	// writes under the profile's `sessions/` folder are listed here, opened as history, and
	// continued in place; the import fires it when a tree of transcripts lands.
	setSessionGitProfile(profileInForce);
	context.subscriptions.push(registerSessionBranchCommands(), registerSessionActions(), registerReviewCommands(), registerPlanMode(context, distributionRoot(context.extensionUri)));
	const piSessions = registerPiSessionsProvider({
		participant: piParticipant,
		deps: { distributionRoot: distributionRoot(context.extensionUri), log: (line: string) => { logLine('pi', line); picodeLog.info(line); } },
		profileDir: profileInForce,
		listingCacheFile: path.join(context.globalStorageUri.fsPath, 'sessions-listing.json'),
		bindTranscript: (resource, transcript) => rememberChatTranscript(context.workspaceState, resource.toString(), transcript),
		busy: busySessions,
	});
	context.subscriptions.push(piSessions, new vscode.Disposable(disposeResumedSessions), onDidChangeBusySessions(() => piSessions.fireChanged()));
	// A chat started or finished from the phone lands in the same transcripts folder: list again.
	context.subscriptions.push(vscode.commands.registerCommand('picode.mobile.refreshSessions', () => piSessions.fireChanged()));

const setupDeps = {
		voice: () => voice.status(),
		distributionRoot: distributionRoot(context.extensionUri),
		apps: readAppConnectors,
		profileDir: profileDirectory(context.extensionUri),
		// The account hand-over is written straight into `<userData>/User/settings.json`, because its
		// keys are hidden from Settings and the configuration service therefore refuses to write them.
		userDataPath: userDataPathOf(context.globalStorageUri.fsPath),
		globalState: context.globalState,
		// The Tasks block lists the background jobs the chat itself launched, from the same tracker the
		// pill above the chat input reads — one holder of the truth, two surfaces.
		runningJobs: runningBackgroundJobs,
		forgetRuntime: forgetPiRuntime,
		// A package install or removal must be visible to the chat immediately.
		resetChat: resetChatSession,
		// An import writes providers, models and packages onto disk: the picker must ask
		// again instead of serving what it cached before the copy.
		refreshModels: () => {
			configuredModelsCache.clear();
			onDidChangeModels.fire();
		},
		// An import also lands a tree of session transcripts: the panel re-lists.
		sessionsChanged: () => piSessions.fireChanged(),
		// npm runs shell-free, over npm's own CLI script (npm-run.ts) — the spaced install
		// folder a side-by-side build carries must not be split by a shell's concatenation.
		npmCli: locateNpmCli(),
	};
	context.subscriptions.push(...registerSetupCommands(setupDeps));
	if (setupDeps.userDataPath !== undefined) {
		context.subscriptions.push(...registerPendingExtensions(setupDeps.userDataPath));
	}
	// The theme step of Set up PiCode lives in the core, so its three questions — list the gallery,
	// read one theme's colours, install it — travel as commands. Without this registration they do
	// not exist, and the gallery answers an empty list as if the search had found nothing.
	context.subscriptions.push(...registerThemeGalleryCommands(context));
	// The status is one command (`picode.setup.status`) and three readers: the Status section of the
	// Agent Customizations page, the servers of Connectors (which takes them out of it) and the
	// providers list in Settings. The command is registered before any of them asks, because a reader
	// that arrives first would answer with an error row.
	context.subscriptions.push(registerStatusDataCommand(setupDeps));
	// The Thinking row of the Host block is the switch: a click flips `picode.pi.reasoning`, and the
	// chat stops (or starts) writing the model's thinking from the next turn on. The setting was
	// always there; what the owner was missing was something to click.
	context.subscriptions.push(vscode.commands.registerCommand(THINKING_TOGGLE_COMMAND, async () => {
		const config = vscode.workspace.getConfiguration('picode');
		const shown = config.get<string>(REASONING_SETTING, 'show') !== 'hide';
		await config.update(REASONING_SETTING, shown ? 'hide' : 'show', vscode.ConfigurationTarget.Global);
		void vscode.window.showInformationMessage(shown
			? 'The model\'s thinking is now hidden in the chat. New turns will not show it.'
			: 'The model\'s thinking is now shown in the chat.');
	}));
	// The way into the providers' page: Chat Settings › Providers & Models, on its Providers tab —
	// where providers are added and signed in, not the raw settings line behind them.
	context.subscriptions.push(vscode.commands.registerCommand(STATUS_PROVIDER_SETTINGS_COMMAND, () =>
		vscode.commands.executeCommand('picode.providersModels.open', 'providers')));
	// The dashboard's actions: the things the status panel used to spell out as text become
	// buttons here. They run through the connector's own flows (reset + reload, update, cache
	// drop, profile reveal) so there is one path to each piece of work.
	context.subscriptions.push(vscode.commands.registerCommand('picode.pi.restart', async () => {
		resetChatSession();
		await vscode.commands.executeCommand('workbench.action.reloadWindow');
	}));
	context.subscriptions.push(vscode.commands.registerCommand('picode.pi.openProfile', async () => {
		const uri = vscode.Uri.file(profileInForce());
		await vscode.commands.executeCommand('revealFileInOS', uri);
	}));
	context.subscriptions.push(vscode.commands.registerCommand('picode.pi.cleanCache', async () => {
		const answer = await vscode.window.showWarningMessage(
			'Clean PiCode\'s model cache? The model list will be rebuilt.',
			{ modal: true },
			'Clean',
		);
		if (answer !== 'Clean') {
			return;
		}
		configuredModelsCache.clear();
		subscriptionModelsCache.clear();
		configuredModelsInFlight.clear();
		subscriptionModelsInFlight.clear();
		if (modelCacheFile !== undefined) {
			try {
				fs.rmSync(modelCacheFile, { force: true });
			} catch {
				// No file yet is the same answer as "cleared".
			}
		}
		forgetPiRuntime();
		onDidChangeModels.fire();
		void vscode.window.showInformationMessage(vscode.l10n.t('PiCode: the model cache was cleared.'));
	}));
	// Memory reads what the engine already answered, so it is a view of its own in the same
	// container: the panel lists what this machine remembers without a second surface to learn.
	// What the startup card reads: where memory, pi and gentle-pi stand. Never rejects.
	context.subscriptions.push(vscode.commands.registerCommand(STARTUP_STATUS_COMMAND, () => startupStatus()));
	// The control panel's process list: what PiCode started on this machine, and stopping one of those.
	context.subscriptions.push(vscode.commands.registerCommand(CONTROL_PANEL_PROCESSES_COMMAND, () => readPanelProcesses()));
	context.subscriptions.push(vscode.commands.registerCommand(CONTROL_PANEL_STOP_COMMAND, (pid: number) => stopPanelProcess(pid)));
	// What is installed, for the control panel's list: the agent's packages and the editor's extensions.
	const extensionBytes = new Map<string, number | undefined>();
	context.subscriptions.push(vscode.commands.registerCommand(CONTROL_PANEL_PARTS_COMMAND, () => ({
		packages: readInstalledPackages(profileInForce()),
		extensions: vscode.extensions.all.map(extension => {
			const json = extension.packageJSON as { displayName?: string; name?: string; version?: string; isBuiltin?: boolean };
			const builtin = json.isBuiltin === true || extension.extensionPath.replace(/\\/g, '/').includes('/resources/app/extensions/');
			if (!builtin && !extensionBytes.has(extension.id)) { extensionBytes.set(extension.id, folderBytes(extension.extensionPath, 5_000)); }
			const label = json.displayName && !json.displayName.startsWith('%') ? json.displayName : (json.name ?? extension.id);
			return { id: extension.id, name: label, version: json.version, active: extension.isActive, builtin, bytes: builtin ? undefined : extensionBytes.get(extension.id) };
		}),
	})));
	context.subscriptions.push(registerMemoryView(async () => readRuntimeMode() === 'external' ? undefined : ({
		profileDir: profileInForce(),
		testedVersions: await fetchTestedVersions(),
		installedVersions: await installedCompatibilityVersions(profileInForce()),
	})));
	// The work the chat has out — its background jobs and the agents gentle-pi runs —
	// as a list that stays put while the owner works elsewhere. Same container, same rule: it reads
	// the tracker the pill reads, so the two surfaces cannot disagree about what is still running.
	context.subscriptions.push(registerTasksView({
		runningJobs: runningBackgroundJobs,
		finishedJobs: finishedBackgroundJobs,
		agents: chat => gentleAgents.current(chat),
		chats: answeringChatRows,
		todos: currentTodos,
		onWorkChange: listener => {
			const subscription = onDidChangeAgentWork(listener);
			return () => subscription.dispose();
		},
		onAgentsChange: listener => gentleAgents.onDidChange(listener),
		explainFailure: id => isTaskId(id) ? explainTaskFailure(profileDirectory(context.extensionUri), id) : undefined,
		openTranscript: id => {
			if (!isTaskId(id)) {
				return;
			}
			showAgentTranscript({
				id,
				// Gentle writes the full record when a task ends; until then what it last published is all there is.
				source: () => {
					const live = transcriptOf(gentleAgents.record(id));
					if (live !== undefined && isRunning(live.status)) {
						return live;
					}
					try {
						return transcriptOfJson(fs.readFileSync(path.join(profileDirectory(context.extensionUri), 'gentle-agents', 'tasks', `${id}.json`), 'utf8')) ?? live;
					} catch {
						return live;
					}
				},
				onChange: listener => gentleAgents.onDidChange(listener),
			});
		},
	}));

	// The chat's management page lists **pi's own** data — agents, skills, MCP servers and packages —
	// so this registers the three providers it reads (and the package commands) before anything the
	// owner opens looks for them. The global state carries the disabled-packages record.
	context.subscriptions.push(...registerCustomizations(context.globalState));

	// pi's sessions, backed up to PiCode Cloud and restored from it. A **backup channel**, not a
	// live sync: every transcript is its own opaque ref on the `piSessionsBackup` resource, and
	// the per-file hash state that makes a run incremental lives in the window's global state.
	const sessionsBackupDeps = {
		globalState: context.globalState,
		sessionsDir: piSessionsDir(profileDirectory(context.extensionUri)),
	};
	context.subscriptions.push(...registerSessionsBackupCommands(sessionsBackupDeps));
	// While the Chats switch (Account window) is on, the same backup also runs by itself.
	context.subscriptions.push(registerAutomaticSessionsBackup(sessionsBackupDeps));

	// The update check: pi and the profile's packages, asked quietly on a schedule,
	// surfaced as a notification and a status-bar item, and run from there.
	registerUpdateChecks(context);
	context.subscriptions.push(registerUsagePanelCommand(distributionRoot(context.extensionUri)));

	// The model caches are read the moment the window exists (the subscription catalogue, the slow one
	// with the external pi, included) and then re-read on a slow rhythm. The picker does not wait for
	// that rhythm: serving it *is* a read, and the refresh fires the change event the list listens to
	// (`onDidChangeModels`). So this is the safety net behind that, not a drumbeat: every five minutes
	// it was two network calls an hour per source, for a window nobody was looking at.
	// What the last window saw is what this one opens with: the picker's list is read back before
	// anyone asks for it, so the warm-up below only has to say whether the list moved.
	modelCacheFile = path.join(context.globalStorageUri.fsPath, 'models-cache.json');
	// A saved list is served at once; re-reading it waits for the first chat (`refreshSubscriptionModels`).
	loadCachedModels();
	warmUpModels();
	context.subscriptions.push(onPiSessionChanged(() => {
		refreshModelsWaitingForChat();
		void vscode.commands.executeCommand('picode.chat.profileChip.refresh').then(undefined, () => undefined);
	}));
	const modelsTimer = setInterval(() => warmUpModels(), 30 * 60_000);
	context.subscriptions.push(new vscode.Disposable(() => clearInterval(modelsTimer)));
	const refreshConnectedModels = () => {
		forgetPiRuntime();
		void refreshLiveCredentials(profileDirectory(context.extensionUri)).then(ok => {
			if (!ok) {
				console.warn('[picode] Could not refresh credentials in every active session.');
			}
			onDidChangeModels.fire();
		});
	};

	// Providers or logins changed on disk behind this window (an import, another window, the
	// setup): the model list is read again. Token refreshes leave the signature as it was.
	{
		const profileDir = profileDirectory(context.extensionUri);
		let signature = profileModelsSignature(profileDir);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const recheck = () => {
			clearTimeout(timer);
			timer = setTimeout(() => {
				const next = profileModelsSignature(profileDir);
				if (next !== signature) {
					signature = next;
					refreshConnectedModels();
				}
			}, 1000);
		};
		noteModelsSignature = dir => {
			if (dir === profileDir) {
				signature = profileModelsSignature(dir);
			}
		};
		for (const name of ['auth.json', 'models.json']) {
			const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(profileDir), name));
			context.subscriptions.push(watcher, watcher.onDidChange(recheck), watcher.onDidCreate(recheck), watcher.onDidDelete(recheck));
		}
		context.subscriptions.push(new vscode.Disposable(() => clearTimeout(timer)));
	}

	// The wizard's provider/model commands (the welcome page's model step).
	context.subscriptions.push(...registerWizardModelCommands({
		distributionRoot: distributionRoot(context.extensionUri),
		profileDir: profileDirectory(context.extensionUri),
		refreshModels: refreshConnectedModels,
	}));

	// The Providers panel's own sign-in: the same login, drawn step by step inside the panel.
	context.subscriptions.push(...registerProviderAuthCommands({
		distributionRoot: distributionRoot(context.extensionUri),
		profileDir: profileDirectory(context.extensionUri),
		refreshModels: refreshConnectedModels,
		// The runtime half of the panel's Refresh: pi's catalogues, NaN's missing models, and the
		// list put in front of the editor without emptying it.
		refreshCatalog: refreshProviderCatalogues,
	}));

	context.subscriptions.push(
		vscode.commands.registerCommand(CONNECT_PROVIDER_COMMAND, () =>
			connectSubscription({
				distributionRoot: distributionRoot(context.extensionUri),
				profileDir: profileDirectory(context.extensionUri),
				refreshModels: refreshConnectedModels,
			}),
		),
	);
}

export function deactivate(): void {
	// The provider is registered as a subscription and released with it.
	// The memory engine this editor started goes with it; one that was already serving stays.
	stopStartedMemory();
}

/** A package whose declaration fixes its version: the update check never offers it (the pin would undo the update). */
function isPinnedSource(source: string): boolean {
	const checkable = updateCheckableSource(source);
	return checkable.kind === 'npm' && checkable.pin !== undefined;
}

/**
 * Moves the product's own packages — gentle-pi, gentle-engram — to newer versions in
 * PiCode's profile, and installs them (ADR-035, addendum 1).
 *
 * The product's pin is a floor: the newer exact version is written into the profile's declaration,
 * which the package installer keeps from then on. If the install fails the declaration is put back,
 * so pi never finds a version declared that is not on disk.
 */
async function updateProductPackages(targets: readonly { readonly name: string; readonly latest: string }[], log: (line: string) => void = report): Promise<{ ok: boolean; message: string }> {
	const tested = await fetchTestedVersions();
	const profileDir = profileDirectory(requireProfileUri());
	const installed = await installedCompatibilityVersions(profileDir);
	if (targets.length > 1 || targets.some(target => !isProductPackage(target.name) || compatibleTestedVersion(tested, target.name, installed) !== target.latest)) {
		log(`Not an update PiCode tested with what is installed: ${targets.map(target => `${target.name} ${installed[target.name] ?? 'unknown'} -> ${target.latest}`).join(', ')}`);
		return { ok: false, message: vscode.l10n.t('PiCode could not update {0}. The previous versions stay in use.', targets.map(target => target.name).join(', ')) };
	}
	const settingsFile = path.join(profileDir, 'settings.json');
	let original: string | undefined;
	try {
		original = fs.readFileSync(settingsFile, 'utf8');
	} catch {
		original = undefined;
	}
	let text = original;
	const moved: string[] = [];
	for (const target of targets) {
		const result = withProductPackageVersion(text, target.name, target.latest);
		if (result.changed && result.text !== undefined) {
			text = result.text;
			moved.push(`${target.name} ${target.latest}`);
		}
	}
	if (moved.length === 0 || text === undefined) {
		return { ok: true, message: '' };
	}
	const recovery = targets
		.map(target => ({ name: target.name, from: installed[target.name], to: target.latest }))
		.filter((item): item is { name: string; from: string; to: string } => typeof item.from === 'string' && item.from.length > 0);
	return updateProductPackagesWithRecovery(profileDir, settingsFile, text, recovery, moved, log);
}

/**
 * One product-package update with a snapshot of the previous profile, restored on failure.
 *
 * The snapshot (`beginNpmRecovery`) keeps the previous npm tree and declarations in PiCode's own
 * profile; it is sealed once npm finished, and rolled back if the install failed. When it succeeds,
 * the sealed snapshot stays until the next chat either confirms it (extensions loaded) or rolls it
 * back (extensions failed to load) — `agent.ts` owns that decision.
 */
async function updateProductPackagesWithRecovery(
	profileDir: string,
	settingsFile: string,
	text: string,
	recovery: readonly { name: string; from: string; to: string }[],
	moved: readonly string[],
	log: (line: string) => void,
): Promise<{ ok: boolean; message: string }> {
	const ok = await runRecoverableNpmUpdate(profileDir, recovery, async () => {
		resetChatSession();
		forgetPiRuntime();
		fs.writeFileSync(settingsFile, text);
		const outcome = await ensureProfilePackages({ profileDir, runtimeRoot: piRuntimeRoot(distributionRoot(requireProfileUri())), npmCli: locateNpmCli(), log, testedInner: await fetchTestedInner() });
		return outcome.failed === 0 && outcome.rejected.length === 0;
	}, log);
	if (!ok) {
		log(`Versions: ${recovery.map(item => `${item.name} ${item.from} -> ${item.to}`).join(', ')}`);
		// An earlier update that no chat has confirmed yet blocks a new one: say so, it fixes itself with a message.
		const waiting = await pendingNpmRecovery(profileDir).catch(() => undefined);
		if (waiting !== undefined && waiting.length > 0) {
			return { ok: false, message: vscode.l10n.t('An earlier update is still waiting for a chat to confirm it. Send a message in any chat, then update again.') };
		}
		return { ok: false, message: vscode.l10n.t('Package {0} could not be updated.', moved.join(', ')) };
	}
	return { ok: true, message: vscode.l10n.t('Updated {0}.', moved.join(', ')) };
}

/** The memory engine in use and the newest one released, for the update check; `undefined` when memory is off or either is unknown. */
async function memoryEngineCandidate(tested: unknown, versions: Readonly<Record<string, string | null | undefined>>): Promise<CandidateTarget | undefined> {
	const binary = process.env['ENGRAM_BIN'];
	if (!memoryEnabled() || binary === undefined || !fs.existsSync(binary)) {
		return undefined;
	}
	const installed = await probeEngineVersionAsync(binary);
	return { kind: 'engine', name: 'memory engine', installed, latest: compatibleTestedVersion(tested, 'engram', versions) };
}
