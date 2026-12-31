# picodeMobile

The phone bridge: a WSS server that lets the PiCode Mobile app pair with this computer, list allowed folders and stored conversations, and drive a `pi --mode rpc` child. Plain Node code with no editor imports, so it can run as its own process. Nothing here starts on its own: the main-process controller (a later slice) owns the lifecycle, and the whole feature is off by default.

- `protocol.ts` — message shapes, the pi command allowlist and validation.
- `auth.ts`, `pairingUri.ts`, `tls.ts` — one-time pairing codes, hashed device tokens, the pinned self-signed certificate.
- `server.ts` — the WSS server (auth deadline, heartbeat, revocation sweep).
- `session.ts`, `sessionManager.ts`, `piProcess.ts`, `jsonl.ts` - one pi child per session with a replayable event log; `mirrorSession.ts` is a read-only stand-in for a transcript a PiCode chat owns (it tails the `.jsonl` and hands phone prompts to the editor), and `sessionManager.ts` tracks which transcripts the phone's own sessions write (`owner: 'phone' | 'editor'`), their plan mode and their scheduled messages.
- `editorChat.ts` - what the bridge asks the PiCode chat that owns a conversation: a rename, or its usage (numbers only, never paths).
- `attachments.ts`, `enhance.ts`, `planModeExtension.ts` - prompt images/files validation and uploads, draft enhancement on a throwaway tool-free pi process, and the plan-mode extension loaded into phone pi sessions (`--extension` plus a per-session flag file).
- `history.ts` - stored conversations of the current workspace's allowed folders (or every allowed folder when no workspace is known), read from PiCode's own profile.
- `workspaces.ts` - the workspace/project PiCode has open right now and the scope it gives the phone's sessions list.
- `tasks.ts` - the tasks and agents PiCode is running, normalized from what the window reports, one board per conversation matched by transcript, plus the live detail a phone opens from a task row.
- `connectors.ts` - PiCode's connectors and the GitHub and Jira issues a phone may attach, rebuilt field by field from what a window answers.
- `bridgeTasks.ts` - the tasks of the conversations the phone runs on its own: gentle-pi background jobs and subagents read from pi's RPC events.
- `launch.ts` — how pi is started: the editor's own executable as Node, PiCode's profile, never `~/.pi`.
- `childMain.ts`, `child.ts`, `childProtocol.ts` — the bridge as its own process: it waits for one start message with everything it needs, refuses wildcard addresses, and shuts down when told to or when the editor goes away.
- `supervisor.ts` — keeps one such process alive, restarts a crash a few times, reports a configuration problem without retrying.
- `workspace.ts` — what the phone's home screen, project list and artifact list are made of, and the one place a file is read for the phone, always by id and always inside an allowed folder.
- `deviceActivity.ts` — when each phone was last connected and whether it is now, kept in its own file so a sign-in can never overwrite a revoke.
- `network.ts`, `folders.ts` — which addresses of this computer may be offered (this computer, local network, Tailscale; never public ones or wildcards) and which folders may be shared (never a drive, the user folder, system folders or PiCode's own data).
- `settings.ts` - turns the user's settings into the start message (or says why it cannot start).
- `tunnel.ts` - opens the away-from-home tunnel with OpenTunnel and reports its state; the phone reaches the plain loopback listener through it.
- `test/` — `node:test` suites, run with `node build/checks.mjs test-mobile-bridge`.
