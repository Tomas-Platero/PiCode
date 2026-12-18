# picodeMobile

The phone bridge: a WSS server that lets the PiCode Mobile app pair with this computer, list allowed folders and stored conversations, and drive a `pi --mode rpc` child. Plain Node code with no editor imports, so it can run as its own process. Nothing here starts on its own: the main-process controller (a later slice) owns the lifecycle, and the whole feature is off by default.

- `protocol.ts` — message shapes, the pi command allowlist and validation.
- `auth.ts`, `pairingUri.ts`, `tls.ts` — one-time pairing codes, hashed device tokens, the pinned self-signed certificate.
- `server.ts` — the WSS server (auth deadline, heartbeat, revocation sweep).
- `session.ts`, `sessionManager.ts`, `piProcess.ts`, `jsonl.ts` — one pi child per session with a replayable event log.
- `history.ts` — stored conversations of allowed folders, read from PiCode's own profile.
- `launch.ts` — how pi is started: the editor's own executable as Node, PiCode's profile, never `~/.pi`.
- `test/` — `node:test` suites, run with `node build/checks.mjs test-mobile-bridge`.
