# Phone remote control inside PiCode (plan)

> Status: implemented; this page is the original design plan, kept for history. Current behavior is in [`MOBILE.md`](MOBILE.md) and [`MOBILE-RELE.md`](MOBILE-RELE.md). Parts of this plan were later replaced: there is no address picker, no Tailscale mention in the UI, and the page is under *Settings › Remote Mobile*. Written from a read of `PiCode-mobile` (`PLAN.md`, `docs/PARITY-AND-DESIGN.md`, `CLAUDE.md`, `bridge/src/*`) and of this repo. Items marked **verify** are assumptions to measure in slice 0.

## 1. Context

PiCode Mobile (Android app + Node bridge) already pairs, streams and syncs, but the user must run the bridge from a terminal (`node src/main.ts --host <ip> --root <dir> --pair`, `devices list|revoke`). Goal: the editor owns all of that. The user turns the feature on in PiCode, picks an address and folders, scans a QR, and never opens a terminal.

Hard constraints (from the brief and `PiCode-mobile/CLAUDE.md`): always WSS + authenticated, no plain-WS or unauthenticated mode, never bind `0.0.0.0` by default, no bypass-permissions mode for the phone, secrets (device tokens, pairing codes) never logged or stored in clear, off by default, no paywall logic.

## 2. What the editor really looks like (findings that change the design)

| Finding | Evidence | Consequence |
|---|---|---|
| The editor does **not** run `pi --mode rpc`. The chat hosts pi **in-process** through the SDK (`createAgentSessionServices` / `createAgentSessionFromServices`) inside the `picode` extension, binding extensions with `mode: 'rpc'` and the chat's own question UI. | `extensions/picode/src/agent.ts` (~l.1536, ~l.1802, ~l.2865) | The bridge cannot "attach" to editor chats as-is. It keeps spawning its own pi children; sharing happens through the **transcript files**. |
| Transcripts live in `<profile>/pi-agent/sessions/<project-slug>/*.jsonl`; the profile is PiCode's own (`internalProfileDir`, `data/pi-agent`, portable-aware). The editor's Sessions list reads them from disk. | `extensions/picode/src/runtime.ts` (l.179-213), `sessions-provider.ts`, `sessions-resume.ts` | If bridge-spawned pi children use the same `PI_CODING_AGENT_DIR`, phone sessions land in the editor's list and editor sessions can be resumed from the phone (`pi --session <file>`). |
| `sessions-provider.ts` uses `readdirSync` with no watcher. | grep | A phone-started session will not show until something refreshes the list: needs a watcher or an explicit refresh message (slice 6). |
| There is already a main-process service pattern for a machine-scoped, **off-by-default** local entry point: setting `picode.agentBridge.enabled` (`ConfigurationScope.MACHINE`), `src/vs/code/electron-main/picodeAgentBridge.ts`, window side in `contrib/picode/electron-browser/picodeAgentBridge.ts`, Settings row in `picodePreferencesPages.ts`. Its design doc even reserves `session.subscribe/send/interrupt`. | `docs/ENTRADA-LOCAL.md` | Reuse the pattern for lifecycle, setting, and window IPC. Do **not** reuse that pipe: it is Windows-only and local-only; the phone needs WSS. |
| The `picode://` URL scheme already belongs to the editor (auth callback: `picodeAuthCallback.ts`). The phone's pairing link is `picode://pair?...`. | `picodeAuthCallback.ts`, `PiCode-mobile/bridge/src/pairing-uri.ts` | If the user clicks the copied link on the PC, the editor's URL handler receives it. It must ignore/refuse host `pair` (slice 7, with a test). |
| `extensions/picode` has no runtime dependencies and compiles with plain `gulp compile-extension:picode`. The repo root already depends on `ws` ^8.23; `qrcode` and `selfsigned` (bridge deps) are not in the tree. | `extensions/picode/package.json`, root `package.json` | Bridge cannot live in the extension without adding a bundling step. `ws` is free; `selfsigned` is one new, pinned, audited dependency; QR drawing is done in the UI with a small vendored encoder (no `qrcode` package). |
| Pi's slash commands travel inside `prompt` text. The bridge's command allowlist cannot see them. | `bridge/src/protocol.ts` (`ALLOWED_PI_COMMANDS`) | A phone could type `/gentle:yolo` (**verify** the exact command) and flip the profile to a no-ask mode. Needs a prompt-level guard (slice 7). Today the editor chat itself runs without confirmations by the owner's choice (`AGENTS.md`, 2026-11-08); phone sessions behave like the editor chat (owner decision 2026-12-18), but the phone can never change the permission mode. |
| Bridge `DeviceStore` deliberately stores no `lastSeen` (it would race a revoke from the CLI). | `bridge/src/auth.ts` | "Last seen" needs a separate store the editor reads (see 3.4). |

## 3. Architecture

```
PiCode window(s)                         electron-main (one per app)                 utility process (one)
 Settings page / dialog / status bar <-IPC-> MobileController  <-- message port -->   Bridge (WSS server, auth,
 (contrib/picode)                       |  settings, state machine,                    SessionManager, DeviceStore)
                                        |  safeStorage for TLS key                          |
                                        +-- folder/interface validation                     +-> pi children (RPC over stdio),
                                                                                               PI_CODING_AGENT_DIR = PiCode profile
Phone (Android app) <== WSS, pinned cert fingerprint, device token ==> Bridge
```

### 3.1 Where the bridge code lives and how it runs

**Decision: import the bridge source into this repo and run it as a child (utility) process owned by electron-main.**

- **Not a separate dependency/package:** it would drift from the pinned pi version and the user would need Node >= 22.18 installed; the editor already ships its own runtime.
- **Not in the extension host:** one extension host per window means several windows would fight for the port and closing a window would kill phone sessions.
- **Not in the main process:** a bridge crash or event-loop stall (many streams, replay buffers) must never take the editor down; pi children and a network server do not belong next to window management.
- **Child process, one per app:** isolates failures, can be killed on "Stop", needs no Node install (Electron's own runtime, e.g. `utilityProcess` or `ELECTRON_RUN_AS_NODE` on the app binary; **verify** which fits the build and packaging), and ships with the editor, so hotfix packages can update it (**verify** against `docs/HOTFIX.md` rules).
- Source of truth after import: this repo (see open question 1). Code goes to `src/vs/code/node/picodeMobile/` (bridge, no electron imports) and `src/vs/code/electron-main/picodeMobile/` (controller); each new folder gets a `README.md` (`build/docs.mjs check`), then `node build/docs.mjs map`. Imports change from `.ts` to `.js` suffix (editor convention).
- The controller talks to the child over a message port with typed messages. **Secrets never travel on argv or env.** Config (host, port, roots, TLS key) is sent in the first message.

### 3.2 Reused from `PiCode-mobile` (unchanged behaviour, tests ported)

`protocol.ts` (allowlist, validation), `auth.ts` (pairing codes 10 chars / 2 min / single use, sha256 tokens, constant-time compare, failure throttle), `server.ts` (WSS, auth deadline, heartbeat, revocation sweep, graceful `server_closing`), `session*.ts`, `pi-process.ts`, `jsonl.ts` (strict LF framing), `tls.ts` (EC P-256 self-signed), `pairing-uri.ts`. The 44 bridge tests move with it (fake pi, recorded streams).

### 3.3 New in the bridge

1. **No CLI.** `main.ts` is replaced by a child entry that takes config over the port; `serve`, `devices` and `--allow-all-interfaces` disappear. `0.0.0.0`, `::` and non-interface addresses are rejected in the child itself (defence in depth: the UI never offers them either).
2. **Events to the controller:** `state` (starting / listening / error + reason), `pairing_code_issued {uri, expiresAt}` (memory only, delivered to the requesting window only), `device_connected/disconnected`, `sessions` (live phone sessions with running / needs-approval).
3. **Commands from the controller:** `issue_pairing_code`, `list_devices`, `revoke_device`, `set_roots`, `stop`.
4. **Last seen:** an in-memory map updated on auth, flushed to a separate `lastseen.json` (never the device store) so a revoke is never clobbered.
5. **Session index** (slice 6): `list_stored_sessions` and `open_session {file}`; the pure transcript parsing is extracted from `sessions-provider.ts` into a vscode-free module used by both the extension and the bridge.
6. **Prompt guard** (slice 7): refuse prompts whose first token is a known permission-mode command, so the phone can never raise the profile's mode (e.g. to a no-ask mode). Phone sessions use the profile's current mode, like the editor chat (**verify** how gentle-pi sets mode).

### 3.4 State and secrets

- Directory: `<user data>/mobile/` (machine-local). **Not** under `data/pi-agent`, which cloud sync uploads as a unit; add a test that the cloud bundle excludes it (`extensions/picode/src/cloud-bundle.ts`).
- `devices.json`: token hashes only (as today), mode 0600 / user-only ACL.
- TLS private key: encrypted with Electron `safeStorage` in the controller and handed to the child at start; fall back to a user-only ACL file only if `safeStorage` is unavailable, with a visible warning. The certificate is regenerated only on explicit "Reset pairing" (revokes every device).
- Pairing codes: memory only, never logged. The log redaction rule: bridge and controller log device ids and counts, never tokens, codes or URIs; a test greps captured logs after a full pairing for the code, token and URI.
- Logging goes to the editor's log service (`ILogService`), never `console` with request bodies.

### 3.5 Network binding

- The UI lists addresses from `os.networkInterfaces()`, labelled: **Tailscale** (100.64.0.0/10 or interface name `Tailscale*`), **Local network** (RFC1918), **This computer only** (loopback). Public/global addresses and "all interfaces" are not offered.
- Default selection when the user first enables the feature: none for non-loopback; the wizard makes them choose. With loopback only, the pairing dialog says the phone cannot reach it and points to Tailscale/LAN.
- A non-loopback choice shows a persistent warning ("Anyone on this network can reach this port. They still need a one-time code and a paired device, but only use networks you trust."). Tailscale gets a softer note.
- The bridge binds the exact IP. If that IP disappears (DHCP, VPN down), state becomes "Address changed" with a one-click re-pick; it never falls back to another interface silently.
- First bind on a LAN address triggers the Windows Firewall prompt: document it in the first-use text.
- Port: setting with a fixed default (8787). If busy: error with the reason, no random fallback (the QR must stay valid).

### 3.6 Folder allowlist

- Chosen from the folders open in any PiCode window (main knows them through `IWindowsMainService`) plus "Add folder…". Stored as an explicit list in a machine-scope setting; **no wildcards, no globs**.
- Rejected on save: drive roots, the user profile folder, `C:\Windows`, anything not an existing directory. The bridge still resolves symlinks and checks containment on every `create_session` (existing code).
- Empty list means the phone can start nothing; the UI says so.

### 3.7 Editor <-> phone sessions

- **Phone-started session in the editor:** the child spawns pi with the PiCode profile dir, so the transcript appears under the right project slug. The bridge writes a `custom` entry (`customType: "picode.mobile"`, device name) so the Sessions list can show a phone badge and the name `Phone · <first line>` (same technique as the `picode.task` marker in `ENTRADA-LOCAL.md`). Live phone sessions also show in Status/Tasks via the `sessions` event (reuse `tasks-rows.ts`).
- **Editor session resumed from the phone:** the phone lists stored sessions for allowed folders; `open_session` starts pi with `--session <file>`.
- **Single writer:** two writers on one transcript corrupt it. The extension reports which transcripts an open editor chat holds; the bridge refuses to open those directly and offers `fork` (already allowlisted) instead; a transcript driven by the phone is reported to the editor so the editor chat is read-only / warns. With live mirroring (3.8) an open editor chat is driven through its own in-process session, so the phone never opens a second writer on it. Transcript resume applies only to chats that are not open.
- **Live mirroring of an open editor chat is in v1** (owner decision, 2026-12-18): see 3.8. Transcript resume (above) stays as the path for chats that are not open.
- **Approvals:** the child pi uses `extension_ui_request`; the phone answers. A pending approval with no phone connected waits (no auto-approve); the editor shows a "needs you" row and may answer too (first answer wins; the bridge already broadcasts `approval_resolved`).

### 3.8 Live mirroring of an open editor chat (in v1)

The phone can attach to a chat that is open in a PiCode window, watch it stream and send prompts, steer, abort and answer approvals **in that same in-process session**. No second pi process, no second writer.

- **Channel:** the phone talks to the bridge; the bridge talks to the window that owns the chat. Route (**verify** in slice 0, default): bridge child <-> controller (electron-main) <-> window (`ipcRenderer`, same pattern as `vscode:picodeAgentStart`) <-> `picode` extension (command). Each extension host registers its open chats (key, cwd, name, transcript path, running, pending approval). Alternative if the hop is too slow: each extension host connects directly to the bridge over a loopback-only authenticated socket.
- **Surface:** a thin adapter in the extension around the live `PiSession` exposing `subscribe(events since seq)`, `prompt`, `steer`, `abort`, `respondUi` (the verbs `ENTRADA-LOCAL.md` reserves as `session.subscribe/send/interrupt`). Events are the SDK's own session events, mapped to the bridge's existing envelope (`seq`, replay buffer) so the Android app needs no new message kinds beyond `list_live_chats` and `attach_chat`.
- **Approvals:** the chat's question carousel is the source. A question raised in the editor is shown on the phone and in the editor; the first answer wins and the other side dismisses it (the bridge's `approval_resolved` behaviour).
- **Same security rules:** same allowlist of commands, same prompt guard (slice 7), same folder allowlist (only chats whose folder is allowed are listed), still no way to change the permission mode from the phone.
- **Concurrency:** the editor user and the phone both type into one chat. Prompts are queued by pi's own `steer` / `follow_up` semantics; the editor shows "Sent from your phone" on those messages.
- **Window lifecycle:** closing the window drops its chats from the phone list (`session_closed`); the phone can still resume the transcript from the stored list.
- **Not covered:** chats of a window on another computer, and driving a chat from two phones at once beyond what the bridge already does for attached devices.

## 4. UI (all texts per `docs/ESCRIBIR.md`; read it before writing any string)

Naming: user-facing section "**Remote Mobile**", app "PiCode Mobile" (decided, question 3). Texts are functional, say "PiCode" never "pi", come with 13-language l10n (`build/l10n.mjs`, new editor strings via the `source.json` merge from the project notes).

| Surface | Contents | Pattern to follow |
|---|---|---|
| Settings category **Remote Mobile** (Preferences group, `picodePreferencesPages.ts`) | Master switch (off), state line (Off / Starting / Running · N phones · address / Error + one action), address picker + warning, folder checklist, devices list, "Pair a phone", "Reset pairing" | `picode.agentBridge.enabled` row; Settings window categories (`docs/AJUSTES.md`) |
| **Pairing dialog** (centered modal, like Search / What's New) | QR (SVG, vendored encoder), copyable link, one-time code with 2:00 countdown that blanks the QR on expiry + "New code", short certificate fingerprint (full on expand), "Waiting for your phone…" → "Paired: <device>" | `picodeWhatsNewWindow.ts`, `picodeAgentSearch.ts` |
| **Devices list** | name, paired date, last seen (relative), live "connected" dot, Revoke with confirm; revoke closes the socket within the sweep interval (existing 15 s, tighten to immediate by a controller command) | Settings rows |
| **Status bar item** | Hidden while the feature is off. Phone icon + count when running; warning colour on error; click opens the Remote Mobile page. Priority next to the update item | `picodeUsageStatus.ts` / `registerUpdateChecks` |
| **Commands** | `PiCode: Remote Mobile — Start`, `Stop`, `Pair a Phone…`, `Manage Phones…` | `commands.ts` in the extension, or workbench actions |
| **Pi the mascot** | Add a `phone` pose to `picodeMascot.ts` (head, waving arm, small phone). Moods driven by state: sleeping (stopped), waving (waiting to pair), happy hop (paired), "needs you" (approval pending). Reuse geometry and keyframes from `resources/onboarding/onboarding.js` (`ROBOT_SVG`) and `onboarding.css`; honour *Reduce motion* and *Playful animations* | `picodeMascot.ts`, `picodeMascot.css`, `picodePlayfulMotion.ts` |
| **First-use explainer** | Shown the first time the switch is flipped: 3 short pages (what it does, what the phone can/cannot do, where it can be reached from). The switch only turns on after "Turn on". Later, a *What's New* page when released | `picodeWhatsNew*.ts` |
| **Look** | PiCode theme variables only; skeletons while the bridge starts (`picodeSkeleton.ts`) | `docs/DISENO.md` rules |

## 5. Slices (each: reviewable ~400 lines, tests + docs with the code, Conventional Commit, branch `feat/phone-remote`)

| # | Slice | Delivers | Tests / proof |
|---|---|---|---|
| 0 | **Spike, no product code** | Answers every **verify**: child process runs on the app binary (and in the portable pack); `ws` resolves; `selfsigned` bundles; pi CLI/RPC entry inside `resources/pi-runtime`; pi child with the PiCode profile writes transcripts the Sessions list shows; pi file locking; gentle-pi permission-mode command; cloud bundle exclusion; hotfix rules for new node deps. Results appended to this doc and to the notes folder | Scripts + measurements; nothing merged except the doc |
| 1 | **Import bridge as a vscode-free node module** | `src/vs/code/node/picodeMobile/*`, ESM imports fixed, `ws`/`selfsigned` added and pinned, `README.md` per folder, `docs.mjs map` | Ported 44 tests green under the editor's test runner; `npm audit` clean for the new deps; bridge entry loads as a utility process in a smoke script |
| 2 | **Controller (electron-main)** | `picode.mobile.enabled` machine setting default **false**, state machine (off/starting/running/error), start/stop, child supervision with bounded restart, one bridge per app, last window close stops it, window IPC | Controller unit tests with a fake child (crash, restart limit, stop, setting toggled); test that default config starts nothing and opens no port |
| 3 | **Binding + folders** | Interface enumeration and labelling, validation (reject wildcard/root/profile/non-dir/public), settings for host/port/folders, child-side rejection of `0.0.0.0`/`::` | Pure-function tests including hostile inputs; port-busy and address-gone paths |
| 4 | **Pairing dialog, QR, devices** | Dialog, vendored QR encoder, countdown/expiry, fingerprint, devices list with last seen and revoke (`lastseen.json`), mascot `phone` pose | Unit tests (expiry, regenerate, revoke closes socket); CDP-driven screenshot of the dialog on the local portable build; log-redaction test |
| 5 | **Settings page, status bar, commands, first-use explainer** | Remote Mobile category, status bar item, 4 commands, explainer, l10n in 13 languages, `ESCRIBIR.md` pass | `node build/l10n.mjs check`; UI check via CDP in both Agent and Editor layouts; feature-off check shows no status item and no open port |
| 6 | **Sessions** | Shared profile dir, vscode-free session index, `list_stored_sessions` / `open_session`, phone badge via `picode.mobile` entry, Sessions list refresh, Status/Tasks rows, single-writer guard | Fixture transcripts; two-writer test; real pi child writes a transcript the editor lists (spike script promoted to an integration test) |
| 6b | **Live mirroring** | Extension adapter over the live `PiSession`, route window<->main<->bridge, `list_live_chats` / `attach_chat`, approval first-answer-wins, "Sent from your phone" mark, closing a window drops its chats | Adapter tests with a fake `PiSession`; end-to-end with a real chat open in the local portable build: phone sees the stream, sends a prompt, aborts, answers an approval raised in the editor; no second transcript writer appears |
| 7 | **Hardening** | Prompt guard for permission-mode slash commands; phone cannot change the permission mode; `picode://pair` ignored by the editor's URL handler; cloud-sync exclusion test; Windows Firewall note; revocation immediate | Negative tests per constraint (see 6); threat-model section appended |
| 8 | **Release plumbing** | ADR-058 in `docs/DECISIONS.md`, `docs/MOBILE.md` user doc, README/wiki, What's New page, hotfix classification, `AGENTS.md` entry only if the owner dictates it | `node build/docs.mjs check`; local portable build (`npm run build`, no installer) end to end |

End-to-end gate after slice 5 and again after 7: local portable build + Android emulator through `adb reverse` (loopback) and, for the real path, the phone over Tailscale: pair by QR, stream a prompt, revoke from the editor and watch the phone drop, stop the bridge and watch the phone show "PC bridge stopped".

## 6. Constraint checklist and where each is enforced

| Constraint | Enforced by | Proven by |
|---|---|---|
| Always WSS + authenticated | Bridge has no HTTP/WS mode and no unauthenticated message path (existing `PRE_AUTH_MESSAGE_TYPES`) | Ported server tests + a test that a plain `ws://` and an unauthenticated `list_sessions` fail |
| Never `0.0.0.0` by default | UI never offers it; controller and child both reject it; default is feature off | Slice 3 tests |
| No bypass mode for the phone | `ALLOWED_PI_COMMANDS` (no `bash`), prompt guard (mode is the profile's, never changeable from the phone) | Slice 7 negative tests |
| Secrets not logged or stored in clear | Hash-only tokens, memory-only codes, `safeStorage` key, redaction test | Slice 4/7 tests |
| Off by default | Setting default `false`, machine scope, not synced; no status item, no port | Slice 2/5 tests |
| No paywall | No entitlement checks anywhere in the new code | Review grep in slice 8 |
| Writes only to PiCode's profile, never `~/.pi` | Child launched with the PiCode profile dir | Slice 0/6 test that `~/.pi` is untouched (`AGENTS.md` §4) |

## 7. Risks

- **Utility process vs packaging** (portable pack, hotfix zip, `asar`): slice 0 decides, fallback is spawning the app binary with `ELECTRON_RUN_AS_NODE`.
- **pi RPC drift** between releases: the daily agent bumps pi; add the bridge's fake-pi tests to the pin smoke so a pi update that breaks RPC framing blocks the pin (`docs/PINS.md`).
- **Two writers on a transcript**: mitigated by the single-writer rule and by mirroring open chats through their own session; if pi has no locking, the editor side must be defensive.
- **Live mirroring touches the chat core** (`agent.ts`, per-window extension host): keep the adapter read/write-narrow, behind the same off-by-default switch, and cover it with the chat's existing tests before and after.
- **Approvals depend on extensions** that call `ctx.ui.confirm` (`PLAN.md` risk): measure with the PiCode profile in slice 0; ship a gating extension only if none gates tools.
- **Sleep:** PC asleep drops the phone; integrate with `picodeKeepAwakeData.ts` ("stay awake while a phone is connected"), opt-in.
- **Windows Firewall prompt** on first LAN bind: documented, cannot be bypassed.
- **Supply chain:** `selfsigned` (pulls `node-forge`) is the one new runtime dependency; pinned, audited, and the alternative (hand-built X.509 with `node:crypto`) is rejected as riskier.

## 8. Open questions for the owner

1. ~~Source of truth for the bridge~~ **Decided (owner, 2026-12-18): move it into this repo.** `PiCode-mobile` keeps the Android app and the protocol spec; slice 1 imports the bridge and this repo owns it from then on.
2. ~~Phone approvals policy~~ **Decided (owner, 2026-12-18): phone sessions behave like the editor chat** (no forced ask). The phone still cannot change the mode; approvals that gentle-pi raises are answered on the phone.
3. ~~Name on screen~~ **Decided (owner, 2026-12-18): section "Remote Mobile", app "PiCode Mobile" (changed from "Phone" on the owner's request).**
4. ~~Live mirroring~~ **Decided (owner, 2026-12-18): included in v1** (section 3.8, slice 6b).
5. ~~Platforms first~~ **Decided (owner, 2026-12-18): Windows only for v1.** The bridge code stays portable (no Windows-only APIs), but macOS/Linux are neither built nor tested nor offered in the UI until a later decision.
6. **Release line:** deferred by the owner (2026-12-18). No version is assumed; the switch stays off by default whichever line ships it.
7. ~~Docs language~~ **Decided (owner, 2026-12-18): English** for this plan and for `docs/MOBILE.md`, an exception to the Spanish rule for `docs/` in `AGENTS.md`.

## 9. Verification of this plan's own claims

Done: read the bridge sources and docs listed above; confirmed in-process pi hosting (`agent.ts`), profile and transcript layout (`runtime.ts`, `ENTRADA-LOCAL.md`), the off-by-default setting pattern (`picodeConfiguration.ts`), status bar pattern (`extension.ts` `registerUpdateChecks`), mascot module (`picodeMascot.ts`), onboarding assets (`resources/onboarding/`), `ws` as a root dependency, absence of `qrcode`/`selfsigned`. Not verified (slice 0): everything marked **verify**.


## 10. Slice 0 results (measured 2026-12-18, installed PiCode 4.x on Windows, Electron 42.11.18 / Node 24.19.0)

Method: scratch scripts outside the repo, run with the installed `PiCode.exe`; no product code, no model calls, `~/.pi` untouched (its mtime was compared before and after).

| Question | Result | Effect on the plan |
|---|---|---|
| Can the editor's own binary run the bridge as a child with no Node installed? | **Yes.** `ELECTRON_RUN_AS_NODE=1 PiCode.exe script.cjs` runs Node 24.19. | Fallback confirmed. `utilityProcess` still to be chosen in slice 1 (needs an entry registered in the build); `ELECTRON_RUN_AS_NODE` is proven and sufficient. Bridge needs Node >= 22.18 for type stripping today, but it will ship compiled, so irrelevant. |
| Does `ws` resolve in a shipped build? | **Yes**, from `resources/app/node_modules.asar/ws` (`require(path.join(res,'app','node_modules.asar','ws'))` gives `WebSocketServer`). It does **not** resolve by bare name from outside the app tree. | The child must be started from inside `resources/app` (or require by explicit path). `ws` is free. |
| Are `selfsigned` / `qrcode` shipped? | **No** (neither is in the asar's 143 top-level modules). | `selfsigned` must be added as a dependency. Node's `crypto.X509Certificate` exists but only parses. QR stays vendored in the UI. |
| Is there a pi CLI in the runtime? | **Yes**: `resources/pi-runtime/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js` (pi 1.10.0; package `bin` is `pi`). | The bridge launches `PiCode.exe` with `ELECTRON_RUN_AS_NODE=1` and that file; no `pi.cmd` shim, no shell, no DEP0190 warning. |
| Does `--mode rpc` work with PiCode's own profile? | **Yes.** `get_state` answered `success:true` with `PI_CODING_AGENT_DIR=<temp profile>`; pi created `auth.json` and `models-store.json` only in that folder. `~/.pi` unchanged. | Confirms the profile-dir approach and the "never touch `~/.pi`" rule. Live prompt and transcript write were **not** run (would need a provider and tokens, and would write into a real profile). |
| Does pi lock session files? | **No.** `core/session-manager.js` only appends (`appendFileSync` / `writeFileSync` on its own fd), no lock. | Two writers on one transcript would interleave and diverge. The single-writer rule and in-process mirroring (3.8) are required, not optional. |
| How is permission mode set in gentle-pi? | Profile-wide file `<profile>/gentle-ai/permission-mode.json` (`{"mode":"normal\|auto\|yolo\|super-yolo"}`, this profile currently has `super-yolo`); per-session via `/gentle:mode ...` and `/gentle:yolo ...` (and the Customize screen). Children keep delegation rules, not the parent's mode. The README says the menu and controls need an "interactive primary TUI", otherwise they only report status. | Phone sessions inherit the profile mode (owner decision). Prompt guard (slice 7) blocks any prompt starting with `/gentle:mode`, `/gentle:yolo`, `/gentle:customize`; whether these commands act at all in RPC mode is still to be measured, the guard stays regardless. Note `permission-mode.json` **is synced to the cloud** (`piProfileSync.ts`), so the default mode follows the account. |
| Do approvals work in the profile under RPC? | **Not measured.** Needs a provider. | Stays in slice 6/6b integration tests with the project's test model. |
| Does cloud sync pick up `<user data>/mobile/`? | **No.** The profile sync is an allowlist (`PI_PROFILE_SYNCED_FOLDERS` + named root files in `data/pi-agent`), `sessions` and `auth.json` are skipped, and `mobile/` lives outside the profile. Machine-scope settings are not synced. | Plan stands; add the exclusion test anyway (slice 7). |
| Can a new Node dependency ride a hotfix? | **No.** `docs/HOTFIX.md`: dependencies in `node_modules.asar` and native modules never go in a hotfix. | Adding `selfsigned` makes the first release a full one. Bridge code itself (compiled into `out/` or the extension) may ride later hotfixes. |
| Does the `picode://pair` link reach the editor? | **Not measured.** `product.json` has `urlProtocol: picode`; the auth callback matches on path and `state`, but unknown hosts are routed by VS Code core. | Slice 7 test stays; measure on a build. |

Consequences folded into the plan: slice 1 gains "start the child from inside `resources/app` and load `ws` from the asar"; slice 1 notes the first release is a full release (new dependency); slice 7 lists the three mode commands to block; 3.8 gains a hard reason (no file locking).

Still open after slice 0: live prompt through a bridge-spawned pi with the PiCode profile (transcript write, approvals), `utilityProcess` registration in the build, `picode://pair` routing.

## 11. Slice 1 results (2026-12-18)

The bridge now lives in `src/vs/code/node/picodeMobile/` as plain Node code with no editor imports. It starts nothing by itself; the controller arrives in slice 2.

- **Ported as is:** `protocol`, `auth`, `pairingUri`, `tls`, `server`, `session`, `sessionManager`, `piProcess`, `jsonl`, `history`, and the 51 tests that cover them, plus 3 new tests for `launch.ts`. `node build/checks.mjs test-mobile-bridge` runs all of them (79 after slice 2) and is part of `verify`.
- **Changed on purpose:**
  - `launch.ts` is rewritten. It starts the editor's own executable with `ELECTRON_RUN_AS_NODE=1`, runs the pi CLI that ships in `resources/pi-runtime`, and sets `PI_CODING_AGENT_DIR` to PiCode's profile. The old launcher looked in `~/.pi` and fell back to `pi` on the PATH through a shell; both are gone.
  - `SessionManager` no longer has a default sessions folder, so nothing can read `~/.pi/agent/sessions` by accident. Three server tests that used the default now pass an empty temporary folder.
  - `PiLaunchSpec.shell` is replaced by `env`; the child is never started through a shell.
- **Dependency:** `selfsigned` 5.5.0 is added to the root `package.json` and `package-lock.json` (it brings `@peculiar/*`, `pkijs`, `tsyringe` and a few small helpers; `ws` was already there). This makes the first release that carries it a full release, not a hotfix (`docs/HOTFIX.md`). `npm audit` has not been run on the new tree yet.
- **Not done in this slice:** no entry registered in the build for the child, no `utilityProcess` test, no controller. The portable pack check of the bundled dependencies waits for slice 2.
- **Porting note:** the tests assume `src/vs/base` is not imported, same rule as the other pure tests.

## 12. Slice 2 results (2026-12-18)

The editor can now start and stop the bridge. With the feature off, which is the default, nothing starts and no port opens.

- **Settings** (all machine scope, never synced): `picode.mobile.enabled` (false), `picode.mobile.host` (`127.0.0.1`), `picode.mobile.port` (8787), `picode.mobile.folders` (empty). Turning the feature on with no folders reports a problem and starts nothing. The Settings page, address picker and folder picker are slices 3 to 5.
- **Process:** `electron-main/picodeMobile/picodeMobileController.ts` forks the editor's standard `bootstrap-fork` with `ELECTRON_RUN_AS_NODE`, so the bundled `ws` and `selfsigned` resolve the way they do for the editor's other helpers. The entry is `vs/code/node/picodeMobile/childMain`, registered in `build/buildfile.ts` and `build/next/index.ts`. A test forks the real `childMain` over IPC. Not yet run from a packaged build.
- **Supervision** (`supervisor.ts`): off, starting, running, error. A problem the bridge reports (port busy, address gone) is an error and is not retried. A crash restarts up to 3 times a minute, then reports. A process that never says it is listening is killed after 15 s. Stopping asks politely, then kills after 5 s. The bridge also exits by itself if the editor goes away.
- **Windows:** a window can ask for the state on `vscode:picodeMobileGetState` and receives changes on `vscode:picodeMobileState`. The log gets states and port numbers only.
- **Defence in depth:** the setting, the controller and the child each refuse `0.0.0.0` and `::`.
- **Bug found and fixed in the imported server:** `ws` re-emits the HTTP server's errors, so a busy port crashed the process with an unhandled error instead of being reported. The server now swallows that event; the caller still hears about it through the rejected start. A test pins it.
- **Not done here:** the last-window-close rule from 3.1 is moot on Windows (closing the last window quits the app, which stops the bridge). Translations of the four setting descriptions to the 13 languages wait for slice 5, which rewrites them; until then `node build/l10n.mjs check` reports them as unknown.

## 13. Slice 3 results (2026-12-18)

The bridge only listens where the person chose, and only shares folders that are safe to share. Both checks run in the controller before a process is started; the host check also stays in the child.

- **Addresses** (`network.ts`): offered are this computer (`127.0.0.1`), Tailscale (`100.64.0.0/10`, or an interface named Tailscale) and the local network (`10/8`, `172.16/12`, `192.168/16`). Never offered: public addresses, link-local, wildcards, hostnames and IPv6 (the pairing link and the phone app handle IPv4 hosts only; IPv6 is a later decision). The list comes back safest first and flags which choices expose the port to a network (`exposed`), so the picker can show the warning from 3.5.
- **No silent switch:** if the chosen address is no longer on this computer, the start stops with "not available any more" and asks for another one. A running bridge is re-checked every 30 s; if its address is gone it is stopped and the problem shown.
- **Folders** (`folders.ts`): a list, never a pattern. Refused: wildcards, relative paths, network shares, a whole drive, the user's profile folder or any folder above it, system folders (`WINDIR`, Program Files, ProgramData) and anything inside or above them, PiCode's user data and pi profile and `~/.pi` (and any folder that holds them), and anything that is not an existing folder. Duplicates drop; trailing slashes and case are tidied.
- **One bad folder stops the start** and names the folder, instead of being dropped quietly. The result type keeps accepted and rejected apart so the folder picker in slice 5 can show each reason.
- **Controller:** `vscode:picodeMobileGetAddresses` returns the offered addresses for the window.
- **Supervisor:** starting again with the identical configuration changes nothing (the periodic check relies on it).
- **Tests:** 93 in total, 14 new for addresses, folders and the settings gate. The editor's whole-project type check is clean.
- **Not done here:** the picker UI and warning texts (slice 5); the folder list from open windows (needs the window side). Folder checks resolve the path as typed: symlinks and junctions are resolved by the bridge when a session starts (`resolveCwd`), not here.

## 14. Slice 4 results (2026-12-18)

A phone can be paired, listed and revoked, and the window that shows the QR exists. The window has not been looked at on a running build yet.

- **Bridge process:** three new requests from the controller (`pair`, `devices`, `revoke`) with matching replies, plus a `devices_changed` notice. The one-time code and link exist only in the reply to the window that asked, never in a log and never pushed to other windows. A real-process test pairs a phone over WSS, checks the code works once, lists the device as connected, revokes it and sees the socket close with 4403 within the test's few seconds (the sweep alone would take 15 s), then confirms that nothing the process printed and nothing at rest (`devices.json`, `lastseen.json`) contains the code, the token or the link.
- **Last seen:** `deviceActivity.ts` keeps it in `lastseen.json` next to the device store, never inside it, so a sign-in cannot overwrite a revoke. It holds timestamps only, is flushed every 30 s and on stop, and a damaged file only loses dates.
- **Main process:** `vscode:picodeMobilePair`, `vscode:picodeMobileGetDevices`, `vscode:picodeMobileRevoke` (answer only the caller) and `vscode:picodeMobileDevicesChanged` (pushed to windows, no data).
- **QR code:** `src/vs/base/common/picodeQr.ts` is a 230-line encoder (byte mode, level M, versions 1 to 10, 213 bytes) with no dependency. It matches the `qrcode` package module for module on 81 combinations (9 texts, every mask and the automatic one, versions 1 to 10, accented text), and six of those are kept as fingerprints in the tests. The longest possible pairing link (a 15-character address, 5-digit port, 64-hex fingerprint) fits.
- **Window:** `PiCode: Pair a Phone…` opens a centred window over the dimmed workbench: QR, link with Copy, the code to type, a countdown (2:00), "Waiting for your phone…", a warning when the address is this computer only, and the certificate fingerprint (short, whole when opened). At 0:00 the picture and link are removed, not just dimmed, and "Get a new code" asks for another. When a device that was not in the list at the start appears, it says "{name} is paired". When the feature is off, starting or in error it says so and offers Open Settings. Esc, the close button and a click outside close it and drop everything.
- **Mascot:** a `phone` pose (waves the phone while waiting, hops when paired, still under Reduce motion).
- **Verified:** 104 bridge tests (79 before this slice) and 18 workbench tests (9 for the QR encoder, 9 for the window helpers), the whole-project type check, `docs.mjs check`.
- **Not verified:** the window drawn on a real build (needs `npm run build` and a look through the debug port) and the bridge process started from the packaged `bootstrap-fork`. Both are the first thing to do on the next local build.
- **Left for slice 5:** the devices list with Revoke (it belongs in the Settings page, next to the folder and address pickers), the 13-language translations of every string above, and moving the `picode.mobile.*` settings into that page.

## 15. Slice 5 results (2026-12-18)

The feature now has a place in the editor: a Settings page, a status bar item, commands and a first-use window. None of it has been looked at on a running build yet.

- **Settings › Preferences › Remote Mobile** (`electron-browser/picodeMobilePage.ts`): the on/off switch, a status line (Off, Starting…, On · port, Needs attention with the reason underneath), the network address picker, the port, the folder list and the paired phones.
  - The address picker lists only what the bridge offers (this computer only, local network, Tailscale). The address that is set stays in the list when this computer loses it, with "Not available now" and a note, so the page never shows a different address than the one in use. Local-network addresses carry the "anyone on this network can reach it" warning; Tailscale a softer one; loopback says only this computer can connect.
  - Folders come from the folders open in this window (one click each) or a folder dialog. Nothing is a pattern; the checks that refuse roots, the profile folder, system folders and PiCode's own data stay in the main process, and a refused folder shows up as the page's "Needs attention" line.
  - The phone list shows name, "Connected now" or when it was last seen, and Revoke with a confirmation. It refreshes on bridge events and every 30 seconds.
- **Switching on goes through one function** (`setMobileEnabled`), used by the page and the commands: the first time it shows the explainer (what the phone can do, what it cannot reach, where it listens, the Windows firewall prompt) and only turns on after "Turn on". If no folder is chosen yet it starts with the folders this window has open. "Not now" leaves everything off.
- **Status bar:** hidden while the feature is off; a phone icon with the number of connected phones when running, a spinner while starting, a warning colour with the reason when something needs attention. A click opens the page.
- **Commands:** `Turn On Remote Mobile`, `Turn Off Remote Mobile`, `Pair a Phone…` (slice 4), `Manage Remote Mobile…`.
- **Texts:** 87 new strings, written with `docs/ESCRIBIR.md` and translated into the 13 languages. "Remote Mobile" and "PiCode Mobile" stay untranslated as names. `node build/l10n.mjs check` passes again (it had been failing on the four setting descriptions since slice 2).
- **Honest wording:** the first-use window does not yet promise that the phone can never run commands or change PiCode's settings. That is slice 7's guard; the text will say it once the guard exists.
- **Verified:** whole-project type check, `l10n.mjs check`, 22 workbench tests (4 new for the status look, last-seen wording, folder list editing and the address list), 104 bridge tests.
- **Not verified:** the page, the first-use window and the status item drawn on a real build, in both layouts (Agent and Editor); the switch end to end (explainer, then the bridge starting from the packaged `bootstrap-fork`). The Windows firewall prompt on a real LAN bind. Same first job for the next local build as in section 14.
- **Left for later:** the 3-page explainer became one window with three points (shorter, same content); a drawn animated icon for the page; a *What's New* page (slice 8).

## 16. Slice 6 results, part 1: projects, artifacts and a home screen (2026-12-18)

Asked for mid-slice: "more design with a menu, seeing the projects and artifacts and a cover for asking PiCode, not just the sessions". The bridge now serves what that needs; the screens themselves belong to the Android app in `PiCode-mobile`, which this work does not edit. Section 17 is the design to hand over.

### Bridge: four new requests (all need an authenticated device)

| Request | Reply | What it holds |
|---|---|---|
| `get_home` | `home` | `projects`, the 5 latest conversations (`recent`), the 6 latest `artifacts`, and `running` (live phone sessions). One scan serves all three. |
| `list_projects` | `projects` | Every allowed folder: `path`, `name`, `sessions`, `artifacts`, `lastActive`, newest first. Folders with no conversation yet are listed too. |
| `list_artifacts {project?}` | `artifacts` | `id`, `name`, `kind` (image, page, document, pdf, sheet, slides, video, audio), `size`, `createdAt`, `sessionTitle`, `project`. Newest first; one project when `project` is given. |
| `get_artifact {id}` | `artifact` | `name`, `mime`, `size`, `data` (base64), at most 4 MB. |

- **How artifacts are found:** the same rule as the editor's Library (the `write` tool's file, plus files other tools name that changed after the call; PiCode's own working notes in `odd/`, `openspec/` and hidden folders are left out), over the same transcripts as the history list.
- **What keeps it safe:** a file is listed only if it lies inside an allowed folder; the phone refers to it by a 24-character id, never a path; the id is looked up again on every read, the path is resolved through symlinks and checked against the allowed folders once more, and a file over 4 MB is listed but refused with a clear message. No transcript path ever leaves the bridge (tested). A phone that has not authenticated is disconnected before any of this runs (tested).
- **Known limit:** images PiCode generates are saved in the PiCode profile, outside the allowed folders, so they do not show up on the phone yet. Offering them needs a decision about exposing that folder (open question below).
- **Tests:** 8 new in `test/workspace.test.ts` (ownership by folder, notes left out, outside file never listed, relative paths, counts, home view, id lookup with hostile ids and the size cap, symlink escape) and 2 in `test/server.test.ts`. 114 bridge tests in total.

## 17. Design for the phone app (to hand to a `PiCode-mobile` session)

Goal: the app opens on something to *ask PiCode*, and everything PiCode has done is one tap away, not just a list of conversations.

**Structure.** A bottom bar with four places and a menu button for the rest:

| Place | What it is | Data |
|---|---|---|
| **Home** (the cover) | Pi the mascot greeting, a large "Ask PiCode…" box with a project chip under it (last used project; tap to change), then three shelves: *Continue* (recent conversations, a running one first with its state), *Projects* (cards, horizontal), *Made for you* (latest artifacts as thumbnails). A small banner when a permission is waiting ("PiCode is asking for permission"). | `get_home` |
| **Chats** | All stored conversations grouped by project, search box, running ones pinned. | `list_history`, `list_sessions` |
| **Projects** | One card per allowed folder: name, how many chats and files, last activity. A project page has *Ask in this project*, its chats and its files. | `list_projects`, `list_history`, `list_artifacts {project}` |
| **Files** (artifacts) | Grid with a type filter (images, documents, pages, sheets…) and a project filter; tap opens the viewer. | `list_artifacts`, `get_artifact` |
| **Menu** (☰) | This computer (name, address, connected or not), paired phones are managed on the computer, About, Disconnect. | `hello`, the connection state |

**Asking.** The box on Home sends `create_session {cwd: project, name?}` and then the first `prompt`; the chat opens already streaming. With no project chosen yet the chip says "Choose a project" and the box is disabled, because the phone can start nothing outside the allowed folders.

**Viewers (`get_artifact`).** Images in an image viewer with pinch zoom; Markdown and text as formatted text; PDF with the system viewer; CSV as a table; audio and video with the system player. HTML pages and SVGs are shown in a sandboxed web view with scripts and network off; `docx`, `xlsx` and `pptx` offer "Open on the computer" because they cannot be shown faithfully (an `open_on_computer` request is a possible later addition). Anything over 4 MB shows its size and says to open it on the computer.

**States to design.** Empty home (no project: "Add a folder in PiCode on your computer"), bridge stopped ("PC bridge stopped", with a retry), approval waiting, loading skeletons for each shelf, offline cache of the last home screen (read only, labelled "Last seen 5 min ago").

**Look.** PiCode palette and Pi the mascot as in the editor; same words as the editor wherever a thing has a name there (Chats, Projects, Files shown as *Library* on the computer; pick one and use it in both, see open question).

**Open questions for the owner.**
1. Files or Artifacts as the name on the phone? The editor says Library since 2027-01-01.
2. Show PiCode's generated images? It means exposing a PiCode folder to the phone.
3. Should the phone be able to ask the computer to open a file there?

## 18. Slice 6 results, part 2: one writer per conversation, phone badge, list refresh (2026-12-18)

- **One writer per conversation (phone side).** pi appends to a transcript without locking it, so two writers would tangle the file. The bridge now refuses to resume a conversation that
  - is open in a chat in PiCode: "That conversation is open in PiCode on your computer. Close it there, or start a new chat."; or
  - is already running on a phone: "That conversation is already running. Open it from your running chats."
  Closing the running one makes it resumable again. Held conversations are compared by file, whatever the case or slashes of the path (tested).
- **How the bridge learns what the editor holds.** The connector answers `picode.agent.heldTranscripts` with the transcript of every chat alive in the window. A workbench piece (`picodeMobileSync.ts`) asks every 5 seconds while the bridge runs and sends the list only when it changed; the main process keeps one list per window (dropped when the window closes), joins them, and passes the result to the bridge process, which also gets it again if it restarts. Input is validated at each hop (at most 500 file names of at most 1000 characters at the child, 200 at the window).
- **Phone badge.** A chat the phone starts from nothing is named after its first message, with a phone in front ("📱 Write the brief"), before the message goes through; the name is a normal session name, so the Sessions list in the editor shows it with no change on its side. A chat that resumes an older conversation, or that already has a name, keeps its own. If naming fails, the message still goes through.
- **List refresh.** A phone chat starting, changing or ending sends a notice (grouped to one per second) to the windows, which run `picode.mobile.refreshSessions`, and the Sessions list looks again.
- **Verified:** 119 bridge tests (5 new: resume refused when held, when running, and again after closing; the phone name; the held-list validation; supervisor re-sends and the sessions notice), 23 workbench tests, whole-project type check and the connector's type check.
- **Limits, stated plainly:**
  - A chat opened in PiCode within 5 seconds after a phone resumed the same conversation is not stopped: the editor side does not warn yet. Closing that gap needs a check in the connector when a chat opens a conversation, which belongs with live mirroring (6b).
  - Only chats the phone starts get the badge; a resumed conversation keeps its name.
  - "Status/Tasks rows" for live phone sessions are not done; they need a decision on where phone chats appear in *Tasks* and are left for 6b.

## 19. Slice 7 results: hardening and threat model (2026-12-18)

### What changed

| Constraint | Now enforced by | Proof |
|---|---|---|
| The phone cannot change how much PiCode asks | `promptGuardProblem` (`protocol.ts`) reads the text of `prompt`, `steer` and `follow_up` before the bridge forwards it. It refuses `/gentle:mode`, `/gentle:yolo`, `/gentle:super-yolo`, `/gentle:customize` and `/gentle:permissions`, in the `:` spelling and the space spelling the editor's menu writes. The text is first normalised (NFKC, so a full-width slash counts) and stripped of invisible characters, then compared in lower case. | 15 hostile spellings × 3 command types refused; ordinary text (including *talking about* a command, or `/gentle:modes`) passes; over the wire the error comes back and pi starts no turn. |
| `picode://pair` never reaches the editor | `handleProtocolUrl` (`app.ts`) swallows a pairing link before logging or forwarding it. `electronUrlListener.ts` also writes pairing links to its trace log without their query. | `isPairingLink` tests (case, other hosts, other schemes). **Not seen on a real build**: clicking such a link on the computer. |
| Nothing a phone signs in with is synced to the cloud | The phone's state lives in `<user data>/mobile/`, outside the pi profile; the sync is an allowlist and has no entry for it. The one exception is the list of phones in the account (below): names and pairing dates. | Test of the path, and of the allowlist source; `pairedPhones.test.ts` checks that no id or token hash leaves. |
| No secret in a log | The bridge has no logging at all; its only output is the controller's state messages (ids and counts). | Test that no bridge source uses `console`. |
| Revocation is immediate | Already in slice 4: `revalidate()` drops a revoked phone at once. | Slice 4 tests. |
| Windows Firewall note | Already in the first-use text: "Windows may ask you to allow it the first time." | n/a |

Bridge tests: 125 pass.

### Decisions kept

- **Phone sessions are not forced to ask.** The owner decided (2026-12-18) that phone chats behave like the editor chat. So this slice does not add a forced-ask mode; it only stops the phone from *changing* the mode.
- The first-use text still says only what is enforced. It does not promise more than the list above.

### Threat model (short)

| Who | Can | Cannot (and why) |
|---|---|---|
| Someone on the same network, not paired | See that the port is open; try the 10-character code | Use it more than once or after 2 minutes; guess it (failure throttle); talk to the bridge without the pinned certificate's key and a device token (auth deadline closes the socket); read anything before authenticating |
| A web page the owner visits | Open `picode://pair?…` | Make the editor do anything with it: it is ignored and not logged |
| A paired phone | Start and continue chats in allowed folders, answer approvals, read artifacts inside allowed folders (≤ 4 MB, by id) | Open a folder that is not on the list (re-checked after resolving links); read a path (only ids); run commands outside pi's allowlist; change the permission mode through a prompt; resume a conversation open in PiCode |
| A stolen phone | Everything a paired phone can, until revoked | Survive a revoke: the connection drops at once and the token hash is gone |
| Anyone with the phone's prompt text | Ask the agent to do things in the allowed folders | Be stopped by the editor's own settings: the agent still follows PiCode's mode, so with a no-ask mode the phone's chats also run without asking. This is the owner's accepted trade-off. |

### Known gaps

- A model asked in plain words to edit the mode file (`permission-mode.json`) could do it with its own file tools; the guard reads slash commands, not intent. Closing that needs pi or gentle-pi to protect its own file, which is outside this feature.
- The guard list is a fixed set of names. A future Gentle command that changes the mode under another name would pass until it is added.
- Not run on a real build: pairing by clicking a `picode://pair` link, the bridge from the packaged `bootstrap-fork`, the Windows firewall prompt, `npm audit` for `selfsigned`.

## Names, forks and usage (2026-12-31)

- **A name given on the phone stays.** Every device hears it, and the first message no longer names the chat over it.
- **Forks are followed.** After `fork`, `clone` or `new_session`, pi writes to another transcript under the same process. The bridge asks pi which one before it answers the phone, so PiCode protects the new file and lets go of the old one.
- **Chats open in PiCode can be renamed and show their usage on the phone.** The bridge still never writes their transcript: it sends `editor_chat` to the windows, and the chat that holds it renames itself (as `/name` does) or answers with its numbers. A title given in *Sessions* changes with the rename. A chat with no live session yet has no usage to show, and the phone is told so.
- **Not run on a real build** with a real phone.

## Paired phones in the account

With cloud sync on, the account page on the website lists the phones paired with each computer and can unpair them.

- **What leaves the computer:** each phone's name and pairing date, encrypted like everything synced. They travel as `phones` in this computer's entry of the synced `machines` list, so the server needed no change.
- **Unpairing from the website:** the page adds the phone's `pairedAt` to `unpair` in that entry. At its next sync, PiCode takes the phone out of `devices.json` and crosses the request off. A running bridge drops the phone within 15 seconds (its revocation sweep). If the computer is off, it happens when PiCode opens again.
- **Unlinking the computer** on the page also asks to unpair its phones. Pending requests are carried out before it leaves the list.
- **The website can only take phones away.** Nothing in the synced list can pair one.
- **Code:** `syncDeviceStore` (`vs/platform/userDataSync/node/pairedPhones.ts`), called at the end of every sync. If it fails, the sync still succeeds and the next one tries again.
- **Not run on a real build** with a real phone.
