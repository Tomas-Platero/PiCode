/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What a goal may not do on its own: publish or send something outside this computer, and delete
 * or discard work (docs/GOAL-MODE.md).
 *
 * It reads the command line, not what a program does once it runs: a script of the project that
 * publishes by itself is only recognised by its name (`npm run deploy`, `./release.sh`). When a
 * command cannot be read (an encoded one), it counts as risky.
 *
 * Shared by the chat (`goal-mode.ts`) and the agents it starts (`subagent-model-fallback.ts`).
 * No `vscode` import, so `node --test` runs this file directly.
 */

export type RiskKind = 'publish' | 'delete';

export interface Risk {
	readonly kind: RiskKind;
	/** The part of the call that is risky, on one line, to show in the question. */
	readonly what: string;
}

const SHELL_TOOLS: ReadonlySet<string> = new Set(['bash', 'bash_background', 'background', 'monitor', 'powershell']);
const MAX_SHOWN = 160;
const MAX_DEPTH = 5;

function shown(text: string): string {
	const line = text.replace(/\s+/g, ' ').trim();
	return line.length > MAX_SHOWN ? `${line.slice(0, MAX_SHOWN - 1)}…` : line;
}

/** The risk of a tool call, or `undefined` when it may run without asking. */
export function riskOf(toolName: string, input: unknown): Risk | undefined {
	const record = (input ?? {}) as Record<string, unknown>;
	if (SHELL_TOOLS.has(toolName)) {
		return typeof record.command === 'string' ? commandRisk(record.command) : undefined;
	}
	if (toolName === 'apply_patch') {
		const deleted = Object.values(record).filter(value => typeof value === 'string').join('\n').match(/^\*\*\* Delete File: (.+)$/m);
		return deleted === null ? undefined : { kind: 'delete', what: shown(deleted[1]) };
	}
	return /^mcp_/.test(toolName) ? connectedAppRisk(toolName, record) : undefined;
}

/* ------------------------------------------------------------------ *
 * Connected apps
 * ------------------------------------------------------------------ */

const APP_DELETES = /^(?:delete|remove|destroy|destructive|drop|purge|trash|revoke|unpublish|wipe|clear)$/;
const APP_SENDS = /^(?:send|post|publish|merge|push|deploy|upload|submit|reply|comment|share|invite|buy|purchase|pay|transfer|refund|book|approve)$/;
const APP_CHANGES = /^(?:create|update|edit|add|write|set|close|move|rename|assign|transition|archive|cancel|execute|promote|rollback|restore)$/;
/** Changing a file on this computer is ordinary work. */
const LOCAL_THINGS = /^(?:file|files|directory|folder|tab|tabs|thought|thoughts|memory|mem|entities|relations|observations)$/;

function wordsOf(name: string): string[] {
	return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 0);
}

function connectedAppRisk(toolName: string, input: Record<string, unknown>): Risk | undefined {
	// The server's own name says nothing about the action ("mcp__share_point__read").
	const parts = toolName.split('__');
	const action = parts.length > 2 ? parts.slice(2).join('_') : toolName.replace(/^mcp_/, '');
	// Some servers take the real operation as an argument.
	const operation = ['tool', 'toolName', 'tool_name', 'operation', 'action', 'name'].map(key => input[key]).filter((value): value is string => typeof value === 'string' && /^[\w.-]{1,80}$/.test(value));
	const words = [action, ...operation].flatMap(wordsOf);
	if (words.includes('mem')) {
		return undefined;
	}
	const what = shown(parts.length > 2 ? `${parts[1]}: ${wordsOf([action, ...operation].join(' ')).join(' ')}` : words.join(' '));
	if (words.some(word => APP_DELETES.test(word))) {
		return { kind: 'delete', what };
	}
	if (words.some(word => APP_SENDS.test(word)) || (words.some(word => APP_CHANGES.test(word)) && !words.some(word => LOCAL_THINGS.test(word)))) {
		return { kind: 'publish', what };
	}
	return undefined;
}

/* ------------------------------------------------------------------ *
 * Shell commands
 * ------------------------------------------------------------------ */

interface Heredoc {
	readonly body: string;
}

interface Segment {
	readonly words: readonly string[];
	readonly text: string;
	readonly heredocs: readonly Heredoc[];
}

/** Takes the bodies of heredocs out of the command: they are the input of the line that opens them. */
function takeHeredocs(command: string): { readonly text: string; readonly bodies: readonly string[] } {
	const bodies: string[] = [];
	const text = command.replace(/<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n([\s\S]*?)\n[ \t]*\2(?=[\s)"'`]|$)/g, (_all, _quote: string, _tag: string, rest: string, body: string) => {
		bodies.push(body);
		return `\u0001${bodies.length - 1}\u0001${rest}`;
	});
	return { text, bodies };
}

/** Splits a command line into its commands, quotes respected. `inner` collects the text of `$(…)` and backticks. */
function readShell(command: string): { readonly segments: Segment[]; readonly inner: string[] } {
	const { text, bodies } = takeHeredocs(command);
	const segments: Segment[] = [];
	const inner: string[] = [];
	let words: string[] = [];
	let heredocs: Heredoc[] = [];
	let word: string | undefined;
	let start = 0;
	const endWord = () => {
		if (word !== undefined) {
			words.push(word);
			word = undefined;
		}
	};
	const endSegment = (at: number) => {
		endWord();
		if (words.length > 0) {
			segments.push({ words, text: text.slice(start, at).replace(/\u0001\d+\u0001/g, '').trim(), heredocs });
		}
		words = [];
		heredocs = [];
		start = at + 1;
	};
	/** Reads `$(…)` or a backtick pair from `at`; returns the index of its last character. */
	const substitution = (at: number): number => {
		if (text[at] === '`') {
			const end = text.indexOf('`', at + 1);
			inner.push(text.slice(at + 1, end < 0 ? undefined : end));
			return end < 0 ? text.length : end;
		}
		let depth = 0;
		let quote: string | undefined;
		for (let index = at + 1; index < text.length; index++) {
			const char = text[index];
			if (char === '\\' && quote !== '\'') {
				index++;
			} else if (quote !== undefined) {
				quote = char === quote ? undefined : quote;
			} else if (char === '"' || char === '\'') {
				quote = char;
			} else if (char === '(') {
				depth++;
			} else if (char === ')' && --depth === 0) {
				inner.push(text.slice(at + 2, index).replace(/\u0001(\d+)\u0001/g, ''));
				return index;
			}
		}
		inner.push(text.slice(at + 2));
		return text.length;
	};
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		if (char === '\u0001') {
			const end = text.indexOf('\u0001', index + 1);
			heredocs.push({ body: bodies[Number(text.slice(index + 1, end))] ?? '' });
			index = end;
		} else if (char === '\\' && index + 1 < text.length) {
			const next = text[index + 1];
			if (next === '\n' || next === '\r') {
				index += next === '\r' && text[index + 2] === '\n' ? 2 : 1;
			} else if (/[\s"'\\$`;&|()<>*?#!~{}[\]]/.test(next) || word === undefined) {
				word = (word ?? '') + next;
				index++;
			} else {
				// A Windows path: `.\build\clean.ps1` keeps its separators.
				word += char;
			}
		} else if (char === '\'') {
			const end = text.indexOf('\'', index + 1);
			word = (word ?? '') + text.slice(index + 1, end < 0 ? undefined : end);
			index = end < 0 ? text.length : end;
		} else if (char === '"') {
			word ??= '';
			for (index++; index < text.length && text[index] !== '"'; index++) {
				if (text[index] === '\\' && /["\\$`]/.test(text[index + 1] ?? '')) {
					word += text[++index];
				} else if (text[index] === '`' || (text[index] === '$' && text[index + 1] === '(')) {
					index = substitution(index);
				} else {
					word += text[index];
				}
			}
		} else if (char === '`' || (char === '$' && text[index + 1] === '(')) {
			word ??= '';
			index = substitution(index);
		} else if (char === '#' && word === undefined) {
			const end = text.indexOf('\n', index);
			endSegment(index);
			index = end < 0 ? text.length : end;
			start = index + 1;
		} else if (/[;&|\n(){}]/.test(char) && !(char === '&' && /[<>]/.test(text[index - 1] ?? '')) && !(/[{}]/.test(char) && word !== undefined)) {
			endSegment(index);
		} else if (/\s/.test(char)) {
			endWord();
		} else if (/[<>]/.test(char) && word !== undefined && !/^(?:\d*|[<>&\d]+)$/.test(word)) {
			// `rm<list`: the redirection starts a word of its own.
			endWord();
			word = char;
		} else {
			word = (word ?? '') + char;
		}
	}
	endSegment(text.length);
	return { segments, inner };
}

/** The risk of a shell command line, following what it runs inside other shells, `$(…)` and `xargs`. */
export function commandRisk(command: string, depth = 0): Risk | undefined {
	if (depth > MAX_DEPTH) {
		return { kind: 'delete', what: shown(command) };
	}
	// .NET's own calls from PowerShell are not commands with a name.
	const dotnet = command.match(/\[(?:System\.)?IO\.(?:File|Directory)\]::Delete\([^)]*\)?/i);
	if (dotnet !== null) {
		return { kind: 'delete', what: shown(dotnet[0]) };
	}
	const { segments, inner } = readShell(command);
	for (const segment of segments) {
		const risk = segmentRisk(segment, depth);
		if (risk !== undefined) {
			return risk;
		}
	}
	for (const body of inner) {
		const risk = commandRisk(body, depth + 1);
		if (risk !== undefined) {
			return risk;
		}
	}
	return undefined;
}

const RESERVED: ReadonlySet<string> = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', 'time']);
/** Commands that run the command written after them, with the options that take a value. */
const WRAPPERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
	['sudo', new Set(['-u', '-g', '-h', '-p', '-C', '-D', '--user', '--group', '--host', '--prompt', '--chdir'])],
	['doas', new Set(['-u', '-C'])],
	['env', new Set(['-u', '--unset', '-C', '--chdir'])],
	['command', new Set()], ['exec', new Set(['-a'])], ['nohup', new Set()], ['setsid', new Set()], ['builtin', new Set()],
	['nice', new Set(['-n', '--adjustment'])], ['ionice', new Set(['-c', '-n'])],
	['timeout', new Set(['-s', '--signal', '-k', '--kill-after'])],
	['xargs', new Set(['-n', '-I', '-P', '-L', '-d', '-a', '-s', '--max-args', '--max-procs', '--delimiter'])],
	['winpty', new Set()], ['busybox', new Set()], ['source', new Set()], ['.', new Set()], ['start', new Set()],
	['wsl', new Set(['-d', '--distribution', '-u', '--user', '--cd'])], ['parallel', new Set(['-j', '--jobs'])], ['rtk', new Set()], ['cross-env', new Set()], ['dotenv', new Set(['-e'])],
	['npx', new Set(['-p', '--package'])], ['bunx', new Set()], ['uvx', new Set(['--from', '--with'])], ['pipx', new Set()],
]);
const RUNNER_VERBS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
	['pnpm', new Set(['dlx', 'exec'])], ['yarn', new Set(['dlx', 'exec'])], ['npm', new Set(['exec', 'x'])], ['bun', new Set(['x'])],
	['uv', new Set(['run'])], ['poetry', new Set(['run'])], ['bundle', new Set(['exec'])], ['rtk', new Set(['proxy'])], ['pipx', new Set(['run'])],
]);

function nameOf(word: string): string {
	return (word.split(/[\\/]/).at(-1) ?? word).toLowerCase().replace(/\.(?:exe|cmd|bat|com)$/, '');
}

/** The words from the program that really runs, without `sudo`, `env X=1`, `npx`… */
function programWords(words: readonly string[]): readonly string[] {
	let at = 0;
	while (at < words.length) {
		const word = words[at];
		const name = nameOf(word);
		if (RESERVED.has(word) || /^[A-Za-z_]\w*\+?=/.test(word)) {
			at++;
			continue;
		}
		// `> file command` and `2>&1 command`.
		if (/^\d*[<>]/.test(word)) {
			at += /[<>]$/.test(word) ? 2 : 1;
			continue;
		}
		const verbs = RUNNER_VERBS.get(name);
		const options = WRAPPERS.get(name);
		if (verbs !== undefined && verbs.has(words[at + 1] ?? '')) {
			at += 2;
		} else if (options !== undefined) {
			at++;
		} else {
			break;
		}
		while (at < words.length && words[at].startsWith('-') && words[at] !== '-') {
			const option = words[at++];
			if (option === '--') {
				break;
			}
			if (options?.has(option)) {
				at++;
			}
		}
		if (name === 'timeout') {
			at++;
		}
	}
	return words.slice(at);
}

/** The first words that are not options, skipping the value of the ones that take it. */
function verbsOf(args: readonly string[], valued: ReadonlySet<string> = new Set()): string[] {
	const verbs: string[] = [];
	for (let index = 0; index < args.length; index++) {
		if (args[index].startsWith('-')) {
			if (valued.has(args[index])) {
				index++;
			}
			continue;
		}
		verbs.push(args[index].toLowerCase());
	}
	return verbs;
}

const DELETERS: ReadonlySet<string> = new Set([
	'rm', 'rmdir', 'del', 'erase', 'rd', 'unlink', 'shred', 'srm', 'wipe', 'truncate', 'trash', 'trash-put', 'rimraf', 'del-cli',
	'remove-item', 'ri', 'clear-content', 'clc', 'clear-recyclebin', 'remove-itemproperty',
	'dropdb', 'dropuser', 'mkfs', 'diskpart', 'format', 'fdisk', 'wipefs', 'format-volume', 'clear-disk',
]);
const SENDERS: ReadonlySet<string> = new Set([
	'ssh', 'scp', 'sftp', 'ftp', 'lftp', 'mail', 'mailx', 'sendmail', 'mutt', 'msmtp', 'swaks', 'send-mailmessage', 'invoke-command', 'enter-pssession',
	'surge', 'gh-pages', 'np', 'semantic-release', 'release-it', 'ntfyi', 'capistrano', 'cap',
]);
const SHELLS: ReadonlySet<string> = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish']);
const CODE_FLAGS: ReadonlyMap<string, RegExp> = new Map([
	['node', /^(?:-e|-p|-pe|--eval|--print)$/], ['bun', /^(?:-e|-p|--eval|--print)$/], ['tsx', /^(?:-e|-p|--eval)$/], ['deno', /^eval$/],
	['python', /^-c$/], ['python3', /^-c$/], ['py', /^-c$/], ['ruby', /^-e$/], ['perl', /^-[a-z]*[eE]$/], ['php', /^-r$/],
]);

/** Programs whose risky words are few: `program: [words that publish, words that delete]`, matched against its first two words. */
const TOOL_VERBS: ReadonlyMap<string, readonly [publish: RegExp, remove?: RegExp]> = new Map<string, readonly [RegExp, RegExp?]>([
	['npm', [/^(?:publish|stage publish|deprecate|dist-tag (?:add|rm)|access (?:set|grant|revoke)|owner (?:add|rm)|team (?:add|rm|create|destroy))\b/, /^unpublish\b/]],
	['pnpm', [/^(?:publish|deprecate|dist-tag (?:add|rm)|deploy)\b/, /^unpublish\b/]],
	['yarn', [/^(?:publish|npm publish|tag (?:add|remove)|npm tag)\b/]],
	['bun', [/^publish\b/]],
	['lerna', [/^publish\b/]], ['changeset', [/^publish\b/]], ['nx', [/^(?:release|deploy)\b/]], ['turbo', [/^(?:run )?(?:deploy|publish|release)\b/]],
	['vsce', [/^(?:publish|unpublish)\b/]], ['ovsx', [/^publish\b/]], ['jsr', [/^publish\b/]], ['deno', [/^(?:publish|deploy)\b/]],
	['cargo', [/^(?:publish|yank|owner)\b/]], ['twine', [/^upload\b/]], ['poetry', [/^publish\b/]], ['uv', [/^publish\b/]], ['flit', [/^publish\b/]], ['hatch', [/^publish\b/]],
	['gem', [/^(?:push|yank)\b/]], ['nuget', [/^push\b/, /^delete\b/]], ['dotnet', [/^nuget push\b/, /^nuget delete\b/]],
	['mvn', [/\bdeploy\b/]], ['goreleaser', [/^release\b/]], ['choco', [/^push\b/]], ['winget', [/^submit\b/]],
	['docker', [/^(?:push|image push|stack deploy|manifest push|compose push)\b/, /^(?:rm|rmi|(?:system|volume|image|container|network|builder) (?:rm|remove|prune))\b/]],
	['podman', [/^(?:push|image push)\b/, /^(?:rm|rmi|(?:system|volume|image|container) (?:rm|prune))\b/]],
	['helm', [/^(?:install|upgrade|push|rollback)\b/, /^(?:uninstall|delete)\b/]],
	['terraform', [/^apply\b/, /^(?:destroy|state rm)\b/]], ['tofu', [/^apply\b/, /^(?:destroy|state rm)\b/]], ['pulumi', [/^(?:up|update)\b/, /^(?:destroy|stack rm)\b/]],
	['cdk', [/^deploy\b/, /^destroy\b/]], ['sam', [/^(?:deploy|sync)\b/, /^delete\b/]], ['serverless', [/^deploy\b/, /^remove\b/]], ['sls', [/^deploy\b/, /^remove\b/]],
	['netlify', [/^(?:deploy|api|env:set)\b/, /^(?:sites:delete|env:unset)\b/]], ['firebase', [/^(?:deploy|hosting:channel)\b/, /:delete\b|:disable\b/]],
	['wrangler', [/^(?:deploy|publish|pages deploy|secret put|versions deploy|rollback)\b/, /^(?:delete|\S+ (?:delete|object))\b/]],
	['fly', [/^(?:deploy|launch|secrets set)\b/, /^(?:destroy|apps destroy|volumes destroy)\b/]], ['flyctl', [/^(?:deploy|launch|secrets set)\b/, /^(?:destroy|apps destroy|volumes destroy)\b/]],
	['railway', [/^(?:up|deploy|redeploy)\b/, /^(?:down|delete)\b/]], ['heroku', [/^(?:releases|container:release|config:set|pipelines:promote)\b/, /destroy\b|pg:reset\b/]],
	['eb', [/^deploy\b/, /^terminate\b/]], ['amplify', [/^(?:push|publish)\b/, /^delete\b/]], ['eas', [/^(?:submit|update|deploy)\b/]], ['expo', [/^publish\b/]],
	['fastlane', [/^(?!--?help|lanes|list|init)\S/]], ['supabase', [/^(?:db push|functions deploy|secrets set|migration up)\b/, /^(?:db reset|functions delete|projects delete)\b/]],
	['prisma', [/^(?:migrate deploy)\b/, /^migrate reset\b/]], ['rails', [/^$/, /^db:(?:drop|reset|purge|truncate)/]], ['rake', [/^(?:deploy|release)\b/, /^db:(?:drop|reset|purge)/]],
	['svn', [/^(?:commit|ci|import)\b/, /^(?:delete|rm|remove|revert)\b/]], ['hg', [/^push\b/, /^(?:strip|purge)\b/]], ['jj', [/^git push\b/, /^abandon\b/]],
	['rclone', [/^(?:copy|copyto|sync|move|moveto)\b/, /^(?:delete|deletefile|purge|rmdir|rmdirs|cleanup)\b/]],
	['redis-cli', [/^$/, /\b(?:flushall|flushdb|del|unlink)\b/]], ['ansible-playbook', [/\S/]], ['openclaw', [/\bmessage send\b/]],
]);

/** Programs that talk to a service: whatever does not read is asked. */
const READS_ONLY: ReadonlyMap<string, RegExp> = new Map([
	['gh', /^(?:$|help|version|status|completion|search|browse|config|alias|extension (?:list|search)|auth (?:status|token)|\S+ (?:view|list|ls|status|checks|diff|checkout|clone|watch|download|verify|set-default|develop)\b)/],
	['glab', /^(?:$|help|version|completion|config|auth status|\S+ (?:view|list|ls|status|diff|checkout|clone|trace|get|artifact)\b)/],
	['kubectl', /^(?:$|help|version|get|describe|logs|explain|top|diff|config (?:view|get|current)|cluster-info|api-|auth can-i|port-forward|wait)/],
	['vercel', /^(?:help|ls|list|logs|inspect|whoami|dev|build|link|pull|login|teams ls|projects? (?:ls|inspect)|domains (?:ls|inspect)|env (?:ls|pull)|certs ls)\b/],
	['aws', /^(?:$|help|configure|sts|\S+ (?:describe|list|get|ls|help|wait|tail|filter|presign|batch-get|head|scan|query|login))/],
	['gcloud', /^(?:$|help|version|info|config|auth|topic|(?:\S+ )+(?:list|describe|get\S*|read|print\S*)\b)/],
	['az', /^(?:$|help|version|login|account|(?:\S+ )+(?:list\S*|show\S*|get\S*|check\S*)\b)/],
	['doctl', /^(?:$|help|version|auth|(?:\S+ )+(?:list|get|logs)\b)/],
]);
const SERVICE_VALUED: ReadonlySet<string> = new Set(['-R', '--repo', '-n', '--namespace', '--context', '--region', '--profile', '--project', '--output', '-o', '--scope', '--hostname', '-g', '--resource-group', '--kubeconfig', '--format', '--query', '-w', '--workspace', '--filter', '--prefix', '--cwd']);
const DELETE_VERB = /(?:^|[\s:-])(?:delete|destroy|remove|rm|rb|purge|terminate|drop|prune|undeploy)\b/;
const RISKY_SCRIPT = /(?:^|[:_./\\-])(?:deploy|publish|release|unpublish)(?:$|[:_.-])/i;

function segmentRisk(segment: Segment, depth: number): Risk | undefined {
	const words = programWords(segment.words);
	if (words.length === 0) {
		return undefined;
	}
	const name = nameOf(words[0]);
	const args = words.slice(1);
	const risk = (kind: RiskKind): Risk => ({ kind, what: shown(segment.text) });
	const has = (pattern: RegExp) => args.some(arg => pattern.test(arg));

	// `rm --help` and `git push --dry-run` change nothing.
	if (args.length > 0 && args.every(arg => /^(?:--help|--version)$/.test(arg))) {
		return undefined;
	}
	if (SHELLS.has(name)) {
		const flag = args.findIndex(arg => /^-[a-z]*c$/.test(arg));
		const scripts = flag >= 0 ? [args[flag + 1] ?? ''] : segment.heredocs.map(heredoc => heredoc.body);
		return firstRisk(scripts, script => commandRisk(script, depth + 1)) ?? (flag < 0 && RISKY_SCRIPT.test(args.find(arg => !arg.startsWith('-')) ?? '') ? risk('publish') : undefined);
	}
	if (name === 'powershell' || name === 'pwsh') {
		if (has(/^-e(?:c|nc|ncodedcommand)?$/i)) {
			return risk('delete');
		}
		const flag = args.findIndex(arg => /^-c(?:ommand)?$/i.test(arg));
		const file = args.findIndex(arg => /^-f(?:ile)?$/i.test(arg));
		return file >= 0 ? (RISKY_SCRIPT.test(args[file + 1] ?? '') ? risk('publish') : undefined)
			: commandRisk(args.slice(flag + 1).join(' '), depth + 1);
	}
	if (name === 'cmd') {
		const flag = args.findIndex(arg => /^\/{1,2}[ckr]$/i.test(arg));
		return flag < 0 ? undefined : commandRisk(args.slice(flag + 1).join(' '), depth + 1);
	}
	if (name === 'eval' || name === 'invoke-expression' || name === 'iex') {
		return commandRisk(args.join(' '), depth + 1);
	}
	const codeFlag = CODE_FLAGS.get(name);
	if (codeFlag !== undefined) {
		const flag = args.findIndex(arg => codeFlag.test(arg));
		const kind = codeRisk([...(flag < 0 ? [] : [args[flag + 1] ?? '']), ...segment.heredocs.map(heredoc => heredoc.body)].join('\n'), depth);
		if (kind !== undefined) {
			return risk(kind);
		}
	}
	if (DELETERS.has(name)) {
		return risk('delete');
	}
	if (SENDERS.has(name)) {
		return risk('publish');
	}
	if (name === 'git') {
		const kind = gitRisk(args);
		return kind === undefined ? undefined : risk(kind);
	}
	if (name === 'find' || name === 'fd') {
		if (args.includes('-delete')) {
			return risk('delete');
		}
		const run = args.findIndex(arg => /^(?:-exec|-execdir|-ok|-x|-X|--exec|--exec-batch)$/.test(arg));
		return run < 0 ? undefined : segmentRisk({ words: args.slice(run + 1), text: segment.text, heredocs: [] }, depth + 1);
	}
	if (/^(?:curl|wget|invoke-restmethod|irm|invoke-webrequest|iwr|http|https|xh)$/.test(name)) {
		const kind = webRisk(name, args);
		return kind === undefined ? undefined : risk(kind);
	}
	if (name === 'rsync' || name === 'robocopy') {
		return has(/^--(?:delete|remove-source)|^\/(?:mir|purge|move?)$/i) ? risk('delete') : name === 'rsync' && has(/^(?!-)(?:[^\\/:]{2,}:|rsync:)/) ? risk('publish') : undefined;
	}
	if (/^(?:psql|mysql|mariadb|sqlite3|sqlcmd|mongosh|mongo|duckdb|clickhouse-client|bq|wp|drush)$/.test(name) && databaseDeletes([...args, ...segment.heredocs.map(heredoc => heredoc.body)].join('\n'))) {
		return risk('delete');
	}
	if (name === 'mv' && args.at(-1) === '/dev/null') {
		return risk('delete');
	}
	if (name === 'dd' && has(/^of=\/dev\//)) {
		return risk('delete');
	}

	const verbs = verbsOf(args, SERVICE_VALUED).join(' ').replace(/^workspace \S+ /, '');
	if (has(/^--dry-run(?:$|=(?!none|false))/)) {
		return undefined;
	}
	const reads = READS_ONLY.get(name);
	if (reads !== undefined) {
		if (/^(?:gh|glab)$/.test(name) && verbs.startsWith('api')) {
			const kind = apiRisk(args);
			return kind === undefined ? undefined : risk(kind);
		}
		// Copying from the cloud to this computer only reads.
		if (name === 'aws' && /^s3 (?:cp|sync) s3:\/\//.test(verbs) && !/ s3:\/\/\S+ s3:\/\//.test(verbs)) {
			return has(/^--delete$/) ? risk('delete') : undefined;
		}
		return reads.test(verbs) ? undefined : risk(DELETE_VERB.test(verbs) ? 'delete' : 'publish');
	}
	const known = TOOL_VERBS.get(name);
	if (known !== undefined) {
		const [publish, remove] = known;
		if (remove?.test(verbs)) {
			return risk('delete');
		}
		if (publish.test(verbs) || (/^(?:docker|podman)$/.test(name) && has(/^--push$/))) {
			return risk('publish');
		}
		if (/^docker$|^podman$/.test(name) && /^compose\b.*\bdown\b/.test(verbs) && has(/^(?:-v|--volumes|--rmi)/)) {
			return risk('delete');
		}
		if (name === 'prisma' && has(/^--force-reset$/)) {
			return risk('delete');
		}
	}
	// The project's own scripts are read by their name.
	const script = /^(?:npm|pnpm|yarn|bun)$/.test(name) ? verbs.replace(/^(?:run|run-script)\s+/, '').split(' ')[0]
		: /^(?:make|gmake|just|task|gradle|gradlew|ant|mage|invoke|composer)$/.test(name) ? verbs.split(' ').find(verb => RISKY_SCRIPT.test(verb) || /publish/.test(verb)) ?? ''
			: words[0];
	return RISKY_SCRIPT.test(script) || /^publish/.test(script) ? risk('publish') : undefined;
}

function firstRisk<T>(items: readonly T[], read: (item: T) => Risk | undefined): Risk | undefined {
	for (const item of items) {
		const risk = read(item);
		if (risk !== undefined) {
			return risk;
		}
	}
	return undefined;
}

const GIT_VALUED: ReadonlySet<string> = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);

function gitRisk(args: readonly string[]): RiskKind | undefined {
	let at = 0;
	while (at < args.length && args[at].startsWith('-')) {
		at += GIT_VALUED.has(args[at]) ? 2 : 1;
	}
	const action = args[at]?.toLowerCase();
	const rest = args.slice(at + 1);
	const first = rest.find(arg => !arg.startsWith('-'))?.toLowerCase();
	/** A short flag, alone or grouped (`-fd`), or its long form. */
	const flag = (short: string, long: RegExp) => rest.some(arg => new RegExp(`^-[a-zA-Z]*[${short}]`).test(arg) && !arg.startsWith('--') || long.test(arg));
	switch (action) {
		case 'push':
			return flag('n', /^--dry-run$/) ? undefined : 'publish';
		case 'send-email':
		case 'send-pack':
			return 'publish';
		case 'lfs':
		case 'subtree':
			return first === 'push' ? 'publish' : undefined;
		case 'svn':
			return first === 'dcommit' ? 'publish' : undefined;
		case 'reset':
			return rest.includes('--hard') || rest.includes('--merge') ? 'delete' : undefined;
		case 'clean':
			return flag('n', /^--dry-run$/) ? undefined : 'delete';
		case 'rm':
			return rest.includes('--cached') || flag('n', /^--dry-run$/) ? undefined : 'delete';
		case 'branch':
		case 'tag':
			return flag('dD', /^--delete$/) ? 'delete' : undefined;
		case 'stash':
			return first === 'drop' || first === 'clear' ? 'delete' : undefined;
		case 'worktree':
			return first === 'remove' ? 'delete' : undefined;
		case 'restore':
			return flag('S', /^--staged$/) && !flag('W', /^--worktree$/) ? undefined : 'delete';
		case 'checkout':
			return flag('f', /^--force$/) || rest.includes('--') || rest.includes('.') ? 'delete' : undefined;
		case 'switch':
			return flag('f', /^--(?:force|discard-changes)$/) ? 'delete' : undefined;
		case 'update-ref':
			return flag('d', /^--delete$/) ? 'delete' : undefined;
		case 'reflog':
			return first === 'expire' || first === 'delete' ? 'delete' : undefined;
		case 'filter-branch':
		case 'filter-repo':
			return 'delete';
		default:
			return undefined;
	}
}

const LOCAL_URL = /^(?:https?:\/\/)?(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0|[\w-]+\.(?:localhost|test))(?::\d+)?(?:[/?#]|$)/i;

/** A web request that sends or changes something, unless it stays on this computer. */
function webRisk(name: string, args: readonly string[]): RiskKind | undefined {
	const joined = args.join(' ');
	const method = (joined.match(/(?:^|\s)(?:-X\s*|--request[ =]|--method[ =]|-Method\s+)["']?([A-Za-z]+)/i)?.[1] ?? args.find(arg => /^(?:POST|PUT|PATCH|DELETE)$/i.test(arg)) ?? '').toUpperCase();
	const sends = args.some(arg => /^(?:-d|-F|-T|--data\S*|--form\S*|--upload-file|--json|--post-data\S*|--post-file\S*|--body-\S+|-Body|-InFile|-Form)/.test(arg)) && !/(?:^|\s)(?:-G|--get)(?:\s|$)/.test(joined)
		|| /^(?:http|https|xh)$/.test(name) && args.some(arg => /^[\w-]+:?=/.test(arg));
	if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || (method === '' && !sends)) {
		return undefined;
	}
	const urls = args.filter(arg => /^https?:\/\//i.test(arg) || LOCAL_URL.test(arg));
	if (urls.length > 0 && urls.every(url => LOCAL_URL.test(url))) {
		return undefined;
	}
	return method === 'DELETE' ? 'delete' : 'publish';
}

/** `gh api`: a method or fields make it a change; a GraphQL query only reads. */
function apiRisk(args: readonly string[]): RiskKind | undefined {
	const joined = args.join(' ');
	const method = joined.match(/(?:-X\s*|--method[ =])([A-Za-z]+)/)?.[1]?.toUpperCase();
	if (method === 'GET') {
		return undefined;
	}
	if (args.includes('graphql') && method === undefined) {
		return /\bmutation\b/.test(joined) || /=@/.test(joined) || args.includes('--input') ? 'publish' : undefined;
	}
	return method === 'DELETE' ? 'delete' : method !== undefined || args.some(arg => /^(?:-f|-F|--field|--raw-field|--input)/.test(arg)) ? 'publish' : undefined;
}

function databaseDeletes(text: string): boolean {
	return /\b(?:drop\s+(?:table|database|schema|index|view|column|user|role|collection)|truncate\s+(?:table\s+)?\w+|delete\s+from)\b/i.test(text)
		|| /\.(?:drop|dropDatabase|deleteMany|deleteOne|remove)\s*\(/.test(text) || /(?:^|\s)(?:db (?:drop|reset|clean)|rm)(?:\s|$)/.test(text);
}

/** Code written on the command line: what deletes, what sends, and the commands it runs as text. */
function codeRisk(code: string, depth: number): RiskKind | undefined {
	if (/\b(?:unlink(?:Sync)?|rmSync|rmdir(?:Sync)?|rmtree|removeSync|emptyDirSync|remove_tree|removedirs|rm_rf|rm_r)\b|\bos\.remove\b|\bFile\.delete\b|\bFileUtils\.rm|\.rm\s*\(|\bDeno\.remove/.test(code) || databaseDeletes(code.replace(/\.remove\s*\(/g, '('))) {
		return 'delete';
	}
	const urls = code.match(/https?:\/\/[^\s'"`)]+/g) ?? [];
	const local = urls.length > 0 && urls.every(url => LOCAL_URL.test(url));
	if (!local && (/\b(?:requests|httpx|axios|session|client)\.(?:post|put|patch|delete)\s*\(/.test(code) || /method['"]?\s*[:=]\s*['"`](?:POST|PUT|PATCH|DELETE)/i.test(code) || /\bsmtplib\b|\bnodemailer\b/.test(code))) {
		return 'publish';
	}
	if (/\b(?:child_process|exec\w*|spawn\w*|subprocess|system|popen|shell)\b|`/i.test(code)) {
		const literals = [...code.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map(match => match[2]);
		// `spawn("git", ["push"])` splits the command in pieces: they are also read as one line.
		return firstRisk([...literals, literals.join(' ')], literal => commandRisk(literal, depth + 1))?.kind;
	}
	return undefined;
}
