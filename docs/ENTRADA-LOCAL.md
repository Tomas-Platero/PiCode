# Local entry for other apps

> *"quiero poder pulsar Arrancar en su ficha y que Pi se ponga a trabajar en el repositorio correspondiente"* — 2026-11-26 (OmPm)

Another app on the same machine, running under your Windows account, can ask PiCode to open a project, start a pi chat with a task and give back that session's identifier. Decision: ADR-047 in [`DECISIONS.md`](DECISIONS.md).

## How it's used

1. In PiCode: **Settings › Chat and agent › Let other apps start chats**. It comes off and it's per machine: cloud sync doesn't turn it on elsewhere.
2. From the other app, or with the example [`examples/start-pi-session.ps1`](examples/start-pi-session.ps1):

```powershell
.\docs\examples\start-pi-session.ps1 -UserData "$env:APPDATA\PiCode" -Folder D:\proyectos\tienda -TaskId OMPM-42 -Prompt "Arregla el login"
```

In the portable build, `-UserData` is `<portable folder>\data\user-data`.

If PiCode is closed, the example opens it with your account in that folder and waits for the entry to be ready.

## What happens

- PiCode focuses the window that already has **that** folder, or opens a new one. It never opens it on top of the project you have in another window.
- If the folder isn't trusted, it asks. If it's rejected, nothing is sent.
- It creates **its own** chat, doesn't use the one you have in view, and sends it the task.
- It answers as soon as pi is known to have the task in that session's history.
- The session shows in *Sessions* for that project with the name `OMPM-42 · <first line of the task>`, and uses that project's memory, like any other chat.

## The protocol

One JSON line per message, in both directions, over a *named pipe*. The pipe path and the token are in `<user data>\agent-bridge.json`:

```json
{ "version": 1, "pipe": "\\\\.\\pipe\\picode-agent-…", "token": "…", "exe": "C:\\…\\PiCode.exe", "pid": 1234 }
```

- The token is renewed on every PiCode start.
- When PiCode closes, only `exe` is left, so it can be started.
- When the setting is turned off, the file is deleted.

Request:

```json
{ "token": "…", "id": "1", "method": "session.start",
  "params": { "folder": "D:\\proyectos\\tienda", "taskId": "OMPM-42", "prompt": "Arregla el login", "resendUncertain": false } }
```

Response:

```json
{ "id": "1", "result": { "sessionId": "019…", "taskId": "OMPM-42", "reused": false } }
{ "id": "1", "error": { "code": "outcome_uncertain", "message": "…" } }
```

| Code | What it means | What to do |
|---|---|---|
| `unauthorized` | The token is missing or isn't the current one. | Reread `agent-bridge.json`. |
| `invalid_request` / `unknown_method` | The request is malformed: a field is missing, the folder isn't a local path (network folders aren't accepted) or the task starts with `/` or `@` (the chat would read it as a command or as another participant, and it wouldn't reach pi as a task). | Fix it. |
| `folder_not_found` | The folder doesn't exist. | — |
| `folder_not_trusted` | Trust in the folder was rejected. Nothing was sent. | Can be repeated. |
| `not_sent` | Failed before delivering the task. Nothing was sent. | Can be repeated. |
| `task_conflict` | That `taskId` was already used with another folder or another task. | Use another `taskId`. |
| `outcome_uncertain` | It can't be confirmed whether pi received the task, or it hasn't finished starting yet (the response takes more than 3 minutes, for example while waiting to grant trust to the folder). **It wasn't resent.** | Repeat with the same `taskId`: if it's still going, wait for that same start. To resend on purpose, `"resendUncertain": true`. |
| `internal_error` | Something failed inside PiCode, or it can't read its task list (`agent-bridge-tasks.json` damaged: none starts until it's fixed or deleted by hand). | Look at PiCode's log. |

## One task, only once

PiCode saves in `<user data>\agent-bridge-tasks.json` every `taskId`, with the folder, a SHA-256 fingerprint of the task and its status. The status goes through two points:

- `pending` is written **before** delivering the task to the window.
- `started` is written **when pi is known to have received the task**, that is, when the message is in the session history. The session id alone doesn't prove it: it exists as soon as the session exists.

What a repeated request receives:

| Situation | Response |
|---|---|
| Same `taskId`, another folder or another task | `task_conflict` |
| Task `started` | the same session, `reused: true`, without sending anything |
| Task `pending` with the first request still under way | the result of that request |
| Task `pending` with nobody working on it (PiCode closed, the window didn't answer) | the session is looked for on disk: with **mark and task in the history**, it's returned; if not, `outcome_uncertain` |

**The task mark.** It's an entry of its own in pi's history (`type: "custom"`, `customType: "picode.task"`, with `taskId` and the fingerprint), written when the session is created. It isn't the title: renaming the session doesn't touch it.

pi only writes the session file when the first user message arrives, and writes it whole. That's why on disk the mark never appears without the task behind it; a test against the real pi checks it (`extensions/picode/test/agent-bridge-task.test.ts`).

Even so, the mark alone **isn't** taken as proof that pi received the task: the user message after it is needed.

**While the window doesn't answer, the task stays "under way".** If the caller stops waiting, it receives `outcome_uncertain`; a retry joins that same start, never begins another behind. It only stops being under way when the window answers or closes.

**A resend that doesn't go out doesn't erase the previous doubt.** If a `resendUncertain` ends in `folder_not_trusted`, the task stays uncertain: the next request without `resendUncertain` receives `outcome_uncertain` again.

**Test point.** To test the crash between the mark and the send, PiCode started with the variable `PICODE_AGENT_BRIDGE_TEST_HALT_TASK=<taskId>` stops right after saving that task's mark and before delivering the task. It only exists for that test.

## This machine and your account only

The pipe is created by a small helper in Windows PowerShell, not Node.

**Why not Node.** Measured on 2026-11-26: a Node pipe accepts clients through `\\localhost\pipe\…` and `\\<machine>\pipe\…`, which is the network path. A permissions rule denying *NETWORK* wasn't enough either, because in the local loop Windows reuses your own session.

**How the helper creates it:**

- `PIPE_REJECT_REMOTE_CLIENTS`: Windows rejects every client that arrives over the network. Measured: `\\localhost` and `\\<machine>` are left out and `.` works.
- Protected permissions: your account only, and *NETWORK* denied.
- `FILE_FLAG_FIRST_PIPE_INSTANCE`, with a name that carries a random part on every start: nobody can have got ahead with that name.
- There's always a pipe instance waiting, also while it serves another: the name is never free for another account to create with its own rules.
- A response only goes back over the connection the request came in on: if the pipe restarts (turning the setting off and on), whatever was pending from the previous one isn't delivered to another app.
- A message over 1 MB is rejected whole, without reading its tail as another request.
- It closes only when PiCode closes.

On top of all this there's the token: it's an added protection, not a replacement for the previous ones.

**Pending manual check** (to close it):

- [ ] From **another machine** on the network, with your credentials: it must be rejected.
- [ ] From **another account** of this Windows (`runas /user:otra powershell`): it must be rejected.

## Tests

**Automatic** (run with the rest):

- `src/vs/code/electron-main/test/picodeAgentBridgeLedger.test.ts`: one task once, conflicts, recovery, damaged list, request format.
- `src/vs/code/electron-main/test/picodeAgentBridgePipe.test.ts` (Windows only): local UTF-8 connection, several at once, rejection for `\localhost` and `\<machine>`, name already taken and message too long.
- `extensions/picode/test/agent-bridge-task.test.ts`: the mark, "received" versus "only marked", and the premise against the real pi (the mark doesn't reach the disk without the task).

**End to end, with the portable build** (2026-11-26, 27 cases):

- startup, repetition with `reused: true`, the two conflicts and two requests at once with a single session;
- a new task in the same window has its own session, and `/` is rejected;
- the title in *Sessions* and its own window, without touching the one already open;
- PiCode force-closed with the task half done: `outcome_uncertain` and nothing repeated;
- stopped between the mark and the send (test point): the session doesn't reach the disk, the retry gives `outcome_uncertain` and the explicit resend starts it once;
- untrusted folder rejected in the window: `folder_not_trusted` and nothing recorded;
- turning the setting off and on;
- cold start from the example.

A note from that test: if PiCode closes **by force**, the connection file keeps the old token. The client can't connect with it and starts PiCode just as if it were closed (that's the cold-start case). A normal close leaves only `exe`.

**Not checked yet:**

- rejection from another machine and from another Windows account (above);
- that pi uses the project's memory in those sessions: it's a normal chat in the folder, but the test didn't measure it.

## What it doesn't cover yet

- **OmPm as a *Local System* service.** That service mustn't open PiCode or read your profile, and the pipe doesn't let it in (it isn't your account). Likely direction: a small helper that runs with your account at sign-in and is the only one that talks to PiCode.
- **Seeing the response live, sending another message and interrupting.** The protocol already allows more methods over the same connection (`session.subscribe`, `session.send`, `session.interrupt`).
- **Windows only.** On other systems the setting does nothing.

## Where the code is

| Part | File |
|---|---|
| Connection, token and connection file | `src/vs/code/electron-main/picodeAgentBridge.ts` |
| Local-only pipe (helper) | `src/vs/code/electron-main/picodeAgentBridgePipe.ts` |
| Task record | `src/vs/code/electron-main/picodeAgentBridgeLedger.ts` |
| Request format | `src/vs/code/electron-main/picodeAgentBridgeProtocol.ts` |
| Window: own chat, send and wait | `src/vs/workbench/contrib/picode/electron-browser/picodeAgentBridge.ts` |
| Connector: mark, "received" and search | `extensions/picode/src/agent-bridge-task.ts`, commands `picode.agent.*` in `agent.ts` |
