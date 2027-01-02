# Decisions

Architecture Decision Records for PiCode. Each entry records a decision that
constrains the shape of the distribution or the agent layer, the context that
forced it, and the consequences we accept.

Format: `## ADR-00N — Title`, followed by `Status`, `Context`, `Decision` and
`Consequences`. A `Rejected alternatives` subsection is included where the
alternatives were seriously considered.

## Status at a glance

| ADR | Title | Status |
| --- | --- | --- |
| 001 | Distribution layered on VS Code/VSCodium instead of a full fork | accepted |
| 002 | Use VSCodium as the upstream base | accepted |
| 003 | Integrate pi over `pi --mode rpc` | **superseded by ADR-014** |
| 004 | Windows first, for the MVP | accepted |
| 005 | Strict LF-only framing in the RPC client | **superseded by ADR-014** |
| 006 | RPC payloads forwarded without re-validation | **superseded by ADR-014** |
| 007 | `set_model` needs `provider` + `modelId` | accepted |
| 008 | Layer on VSCodium without compiling a fork | **superseded by ADR-011 and ADR-013** |
| 009 | The pi panel is opt-in, never auto-opened | **superseded** — the panel was retired; the principle lives on |
| 010 | Pin and ship pi rather than using the user's PATH | accepted (details updated) |
| 011 | Own the editor tree and remove product keys | accepted; mechanics **superseded by ADR-013** |
| 012 | The product's own copy is English | accepted |
| 013 | Own and compile the editor source in-repository | accepted |
| 014 | Integrate pi through its in-process SDK | accepted |
| 015 | Three release channels, one branch each | accepted |
| 016 | The declared product version may lead the tree's base | accepted |
| 017 | Cloud sync is a Pro feature; the free plan is an account, not storage | accepted |
| 018 | Durable is the chat; Local retires from the pickers (the harness reads "PiCode") | superseded by 020, 030 |
| 019 | The editor's context travels with every chat turn, durable included | accepted |
| 020 | The chat is pi; durable is the backend it reaches through tools | superseded by 030 |
| 021 | One orchestrator (pi), one list, sessions always durable | superseded by 030 |
| 030 | Durable leaves the product; pi's own transcripts are the conversations | accepted |
| 031 | gentle-pi and gentle-engram enter as pinned packages of the product | accepted |
| 032 | The Tasks block draws gentle-pi's subagents from the push it already makes | accepted |

## ADR-001 — Distribution layered on VS Code/VSCodium instead of a full fork

**Status:** accepted.

**Context:** The product goal is a lightweight, rebranded VS Code, not a new
editor. A full fork of `microsoft/vscode` requires the upstream build chain
(yarn, native modules, Electron), produces a multi-GB tree, and has a slow build
cycle. It would also be a permanent merge burden against upstream, because every
upstream change would have to be reconciled with our own copy of the core.

**Decision:** PiCode is built as a layered distribution on top of
VS Code/VSCodium. We add branding, configuration and an agent extension, and we
do not carry a fork of the editor core.

**Consequences:** The editor core stays upstream, so upgrades are pulls from
VSCodium rather than a merge of two diverging code bases, and the build is fast
enough to iterate on. The trade-off accepted: we cannot change editor-core
behaviour that upstream does not expose. A requirement that genuinely needs a
core change has to be handled as a patch, and each patch is a permanent
maintenance tax.

**Rejected alternatives:**

- A full `microsoft/vscode` fork — multi-GB tree, slow build cycle, permanent
  upstream reconciliation burden.
- A pure extension pack with no editor branding — no editor-level product
  identity, which is part of the goal.
- Building a new editor on Monaco or CodeMirror — that stops being VS Code and
  is a far larger effort.

## ADR-002 — Use VSCodium as the upstream base

**Status:** accepted.

**Context:** A rebranded distribution has to come from source or from a
source-derived build. The official Microsoft binaries may not be redistributed
with a modified brand, so they cannot be the base for PiCode.

VSCodium is the MIT-licensed community build of the VS Code source. It carries
no Microsoft branding and no telemetry, and it is redistributable under our own
PiCode brand.

**Decision:** VSCodium is the upstream base. PiCode is a rebranded distribution
built on it.

**Consequences:** We inherit a legally clean base that we are allowed to
redistribute under the PiCode brand, with branding and telemetry decisions
already resolved upstream. The trade-off accepted: we depend on VSCodium's
release cadence and build configuration, and we inherit its choices about what
is included in the build.

## ADR-003 — Integrate pi as a child process over `pi --mode rpc`, not via the in-process SDK

**Status:** accepted; **superseded by ADR-014** — the connector now drives pi through its
in-process SDK. Kept because it is the record of why the boundary moved.

**Context:** pi can be driven two ways from the agent layer: in process through
the SDK (`createAgentSession`), or out of process through `pi --mode rpc`. The
SDK is the right choice for a Node application that owns pi's lifecycle. An
editor extension is a different constraint set: it runs inside an extension host
it does not control, and the agent it drives already owns cwd, file writes and
shell access.

**Decision:** The extension integrates pi as a child process over
`pi --mode rpc`.

Rationale in favour of the child process:

- **Process isolation**: an agent crash cannot take down the extension host.
- **Version independence**: the extension talks to whatever `pi` is on `PATH`
  or configured, not a version frozen at release.
- **Clean process boundary** for an agent that already owns cwd, file writes and
  shell access.
- **Protocol parity**: the same surface serves the CLI and future automation.

**Consequences:** The extension owns process spawn, framing, request/response
correlation and shutdown instead of calling an in-process API. It also needs a
usable `pi` binary at runtime rather than shipping one. The trade-off accepted:
more plumbing in the extension in exchange for isolation, version independence
and a stable boundary.

The in-process SDK remains a valid option for a future embedded mode and is
**not** ruled out permanently.

**Rejected alternatives:**

- In-process SDK — rejected for the current extension because it couples the
  agent's lifecycle and crash domain to the extension host, and freezes the pi
  version at release. See pi documentation `docs/sdk.md`.

## ADR-004 — Windows first, for the MVP

**Status:** accepted.

**Context:** The MVP has to be validated quickly, and the development machine is
Windows.

**Decision:** The MVP targets Windows first. Multi-OS support is a later
concern.

**Consequences:** The development loop can be validated locally before the cost
of multi-OS CI is taken on. The trade-off accepted: path handling, process
spawn behaviour and packaging are validated on one platform only, and macOS and
Linux remain unverified until they are added.

## ADR-005 — Strict LF-only framing in the RPC client (reject `readline`)

**Status:** accepted; **superseded by ADR-014** — there is no RPC client any more.

**Context:** The pi RPC protocol uses LF (`\n`) as the only record delimiter.
`U+2028` and `U+2029` are legal inside JSON strings. Node's `readline` also
splits on those code points, so it is not protocol compliant. See pi
documentation `docs/rpc.md`.

**Decision:** The RPC client does not use `readline`. It splits the buffer on
`\n` itself and strips a single trailing `\r`.

**Consequences:** A small amount of hand-written framing code in exchange for
correctness. The trade-off accepted: we own framing, buffering across chunks and
the split of partial records, instead of delegating them to a standard library
module that is wrong for this protocol.

## ADR-006 — The RPC client forwards protocol payloads without re-validating field types

**Status:** accepted; **superseded by ADR-014** — there is no RPC client any more.

**Context:** The authoritative schema for RPC payloads lives in pi. After the
discriminant (`type`) is checked, the payload is already declared to be of that
shape. Duplicating field-level validation in the extension would drift from pi
as the protocol evolves.

**Decision:** After checking the discriminant (`type`), the client treats the
payload as the declared protocol shape and forwards it without re-validating
field types.

**Consequences:** Less code, and no second schema to keep in sync with pi. The
trade-off accepted: the payload is untrusted JSON, so a malformed payload could
reach the UI. That risk is bounded at the rendering boundary: the webview
renders with `textContent` only and never uses `innerHTML` with untrusted
strings.

## ADR-007 — pi requires the model as two separate fields (`provider` + `modelId`), not a single `model` field

**Status:** accepted; **recorded as a corrected assumption**.

**Context:** The initial design assumed `{"type":"set_model","model":"<id>"}`.
The verified pi `0.86.1` schema is `{"provider":"...","modelId":"..."}`. See pi
documentation `docs/rpc.md`.

**Decision:** The client sends the model as the two-field form. It accepts a
convenience `provider/model-id` reference and splits it at the **first** slash,
or takes an explicit provider.

**Consequences:** Callers can pass either an explicit provider or a single
`provider/model-id` string. The trade-off accepted: a literal reading of
`provider/model-id` is unambiguous for every provider id observed, but splitting
is inherently ambiguous if a provider id itself contained a slash. Passing the
provider explicitly always avoids this.

This decision is important because it is a concrete case of a plan being
corrected by evidence rather than by assumption.

## ADR-008 — Layer on VSCodium without compiling a fork

**Status:** accepted; **partially superseded by ADR-011** (the prohibition on
touching VSCodium's files no longer holds now that PiCode owns the tree).

**Context:** VSCodium's user-product patch makes product-level rebranding
possible without a build: it loads a user-level `product.json` and deep-merges it
into the product configuration at startup. The alternative, a fork build, was
costed and measured. VSCodium trails upstream — the newest release tag was
`1.135.06055` against VS Code `1.138.0`, three minor versions behind — and it
rebases a patch series against upstream for every release. The build
toolchain is also absent on this machine: Python 3.11 is missing (only 3.14.7 is
present), `rustup` and `jq` are missing, the local Node is `24.19.0` against
VSCodium's pinned `24.18.0`, and the MSVC build tools are effectively absent
despite empty installer directories. A fork build also needs tens of gigabytes
and a 30-90 minute cycle per iteration, which contradicts the lightweight
objective.

**Decision:** PiCode layers branding, configuration, the agent runtime and the
editor extension on top of a stock VSCodium install. It does not compile a fork
and it does not carry a copy of the editor core.

The fork path is **deferred, not rejected**. It becomes worth revisiting when any
of these trigger conditions holds:

- a required product key is read before the overlay merge, or otherwise lies
  outside `product.json`'s runtime reach;
- the product must ship with PiCode OS-level identity (installer, Start Menu,
  protocol handler, file associations);
- VSCodium drops or regresses the user-product patch the strategy depends on;
- the version lag against upstream becomes product-blocking.

**Consequences:** Iteration stays fast and needs no build toolchain, and upgrades
arrive as VSCodium releases instead of a merge of two diverging trees. The
trade-offs accepted: the binary and OS-level identity remain VSCodium's, so
PiCode is a configuration and integration brand rather than a binary brand; and
the strategy depends on a patch that exists in VSCodium but not in stock VS Code.
If that patch disappears, the branding layer disappears with it, and the fork
path stops being an escape hatch and becomes the only option.

## ADR-009 — The pi panel is opt-in, never auto-opened

**Status:** accepted; **superseded** — the panel was retired on 2026-09-24 and the surface is
the native chat. The principle it recorded (nothing PiCode adds opens itself on startup) still
holds for whatever surface replaces it.

**Context:** PiCode is agent-first, but it is still an editor, and an editor's
primary surface is the file being edited. A panel that opens itself on startup
steals focus, consumes layout, and makes the first interaction of every session
something the user did not ask for. It also makes launch behaviour unpredictable:
the editor would look different depending on whether the agent was reachable.

The extension already satisfies this. Its manifest declares
`activationEvents: []` and contributes commands, so nothing activates the
extension at startup; the panel is created only when the user runs an explicit
command, such as **PiCode: Open pi Chat**. This is a verified property of the
shipped manifest, not a plan.

**Decision:** The pi panel is opt-in. It opens only in response to an explicit
user command and is never auto-opened on startup.

**Consequences:** Startup is predictable and non-intrusive, and the agent cannot
hijack the editor's first moments. The trade-off accepted: the panel is less
discoverable, and a user who does not know the command exists may not find the
feature. A first-run invitation — a one-time, dismissible prompt that points at
the command without opening the panel — is recorded as future work; it is not
part of this decision and is not implemented.

## ADR-010 — Pin and ship pi rather than using the user's PATH

**Status:** accepted.

**Context:** If PiCode ran whatever `pi` it found on `PATH`, every user would run
a different agent version, with a different RPC surface, a different model
catalog and different tool behaviour. That is not reproducible, and it makes
support and verification impossible: a bug report would describe PiCode plus an
unknown agent version. The project has already seen the RPC surface change
between pi releases (ADR-007 records a corrected assumption that came directly
from the agent's own schema). Reusing the user's installation also means PiCode
silently inherits whatever extensions and settings that user has accumulated.

PiCode therefore pins the runtime it is verified against. The pin lives in one place,
`build/distribution/runtime.json` — pi `1.4.0` today — and `build/pi-runtime.sh` installs it into the
pack during the build, so a freshly built editor is born working.

**Decision:** PiCode pins and ships its own pi inside the build, instead of resolving it from
the user's `PATH`.

The pin is not a lock-in: the `picode.pi.runtime` setting (and its executable-path variant)
lets a user point PiCode at a different pi.

**Consequences:** Every PiCode install behaves the same way, verification is
meaningful because the agent version is known, and PiCode's extension and pi
cannot drift apart silently. The trade-off accepted: PiCode now owns pi's release
tracking. A new pi release can break the integration, so PiCode must test and
bump the pin deliberately rather than inheriting updates. On the other side, a
user who wants a newer pi is not blocked, because the executable path is a
setting.

## ADR-011 — Own the editor tree and remove product keys instead of overriding them

**Status:** accepted. Supersedes ADR-008 in part; its *mechanics* are **superseded by
ADR-013** — the tree is now the versioned source and is compiled, not a build artefact branded
after extraction. What still stands from this ADR: PiCode owns the tree, and product keys are
**deleted**, not merely overridden.

**Context:** ADR-008 chose the no-compile path: brand a separately installed
VSCodium through a user-level `%APPDATA%\VSCodium\product.json` overlay. That
path has a ceiling, and the foundation's own `DISTRIBUTION.md` documented it: the
overlay is merged as `merge(product, userProduct)`, which can overwrite a key but
never delete one. Copilot was therefore inextirpable by that route; it could only
be restated. The same document recorded the limitation in one line — "An overlay
also cannot *delete* a built-in key: it can only override it. There is no \"unset\"
operation in this merge."

The VSCodium archive is now extracted at the repository root, so PiCode owns the
tree: `resources/app/product.json` is editable, `resources/app/extensions` is the
built-in extension scan path, and a `data/` folder beside the executable switches
the build to portable mode.

**Decision:** PiCode owns its editor tree. The product is modified in place
through a data delta (`product.json`) applied by a Node
program, and the agent panel ships as a built-in extension. The distribution
remains uncompiled: no fork, no yarn and Electron build, no patch rebasing
against upstream.

**Consequences:**

- Keys can be deleted, not merely overridden, which is what makes the Copilot
  removal real rather than cosmetic.
- The tree was a build artefact and was not versioned; what was versioned was the
delta, the applier, the defaults and the extension, and `.gitignore` fenced the
700 MB payload. **Superseded by ADR-013**: the tree is now the repository root, versioned.
- Upgrading was "extract a new archive, re-run the apply script" rather than
  an in-place update, and `updateUrl` was emptied for that reason. **Superseded by
  ADR-013/ADR-015**: the build compiles the tree, and the updater reads the channel's own
  static feed (see ADR-015 and `updates/README.md`).
- The edit surface is product configuration and the shipped file set. Anything
  compiled into the bundle stays untouchable.

**Two limits are now explicit rather than assumed:**

1. **A residual Copilot default survives in minified core.** The bundle carries a
   hardcoded base product (the `code-oss` defaults) that still declares
   `defaultChatAgent: { extensionId: "GitHub.copilot", chatExtensionId:
   "GitHub.copilot-chat" }`. Deleting the product key removes the fourteen
   configured `api.github.com` and `aka.ms` endpoints, but not that fallback.
   `chat.disableAIFeatures` is the effective switch for the surface.
2. **Key shape is part of the contract.** `builtInExtensionsEnabledWithAutoUpdates`
   is iterated without a guard by the extension service, so it must be an empty
   array rather than absent. This was not visible in review: the delta was valid
   JSON, and only running the built tree produced
   `t.builtInExtensionsEnabledWithAutoUpdates is not iterable`.

**Rejected alternatives:**

- Replacing `defaultChatAgent` with a PiCode-shaped object — the entitlement,
  quota and provider machinery assumes Copilot's flow, so a substituted object
  would be invented wiring that never connects to anything.
- Patching the minified bundle to remove the chat contribution entirely — this is
  the fork path's cost arriving through the back door, and the foundation already
  costed it (missing Python 3.11, rustup and `jq`, plus an MSVC toolchain that is
  effectively absent).

**Reversal trigger:** this decision stops paying for itself if VSCodium's archive
layout moves the product file or the built-in extension scan path, or if a
required change falls inside minified core. At that point ADR-008's deferred fork
build becomes the only route, and its toolchain blockers must be revisited.

## ADR-012 — The product's own copy is English; other languages are language packs

**Status:** accepted.

**Context:** The product was written with all of its user-facing copy in Spanish — dialog
prompts, notifications, command titles, settings descriptions, and the labels the chat shows
for pi's tools. That made every piece of PiCode's own surface Spanish while the editor it
lives in stayed English, so a single dialog could come out half in each: the prompt in
Spanish with VS Code's own `(Press 'Enter' to confirm or 'Escape' to cancel)` appended by the
platform, untranslatable from the extension because it is not our string.

The owner's correction (2026-09-25): *"todo ha de estar en inglés, tú me hablas en español,
ya construiremos paquetes de lenguajes para todos los demás idiomas. Pero a priori en
inglés."*

**Decision:** Every string the product shows is English. Spanish stays where it is the
conversation rather than the product: what is said to the owner, and the records that are
his (`AGENTS.md` and the internal papers in `docs/`). Other languages are reached later by **language packs**,
which is the editor's own mechanism: a separate layer keyed by localize key over the English
source text, added without editing the sources.

**Consequences:** The product reads as one language, and a language pack can be added,
removed or turned off without touching a single source string. The cost accepted: the
existing Spanish copy had to be translated in the connector, in the settings contribution and
in the core patches that replace the editor's Copilot wording, and a language pack is now the
only supported way to get a different language on screen.

**Rejected alternatives:**

- **Shipping the Spanish language pack and setting `locale: es` by default** — measured
  working (the pack translates 22 052 of this editor's 24 625 messages, including the quick
  input suffix), and rejected: it makes the whole editor Spanish, which is not a decision
  this product gets to make for whoever uses it. The pack belongs in a later, opt-in step.
- **Leaving the copy in Spanish and accepting the mixed dialog** — the mix is not a cosmetic
  difference: the platform appends its own text to our prompts and no extension can translate
  or suppress it.

**Reversal trigger:** this decision stops paying for itself if a language pack cannot be
built or loaded for the platforms PiCode targets — at that point the sources would have to
carry translations again.

## ADR-013 — PiCode owns and compiles its editor source in-repository

**Status:** accepted. Supersedes ADR-008 in full and ADR-011 in its distribution mechanics.

**Context:** ADR-008 and ADR-011 kept the distribution **uncompiled**: a stock VSCodium archive
was extracted, branded after the fact with a data delta, and fenced out of git as a build
artefact. On 2026-09-27 the owner reversed the frame: *"lo que si OLVIDATE de una extensión,
todo ha de vivir en el núcleo"* and the prepared tree stopped being an artefact. It is now
PiCode's source.

**Decision:** the tree is PiCode's own, versioned source tree — the VSCodium changes,
PiCode's work and the product identity already baked in. Nothing is fetched or patched per
build; `build/build.sh` compiles it in five phases, and the product delta is applied to
`product.json` **before** packing.

**Consequences:** A core behaviour change is TypeScript in the tree, compiled, with the
checksums computed over the finished product — the `checksums` map that made the minified
bundle untouchable (ADR-011) no longer bounds us. A newer VS Code becomes a **merge against
the tree** instead of an archive swap. The trade-off accepted: the repository carries
Microsoft's MIT-licensed source and must keep its attribution, and the tree is large, so the
first build installs its dependencies once.

**Rejected alternatives:** keeping the delta-only path — it could not delete product keys from
minified core, which is exactly what the Copilot removal needs.

**Reversal trigger:** it stops paying if maintaining the merged tree against upstream costs
more than the layer-only path did and a genuine fork is unavoidable.

## ADR-014 — pi is integrated through its in-process SDK, not `pi --mode rpc`

**Status:** accepted. Supersedes ADR-003, ADR-005 and ADR-006.

**Context:** ADR-003 chose a child process over `pi --mode rpc` for process isolation and
version independence; ADR-005 and ADR-006 governed that RPC client's framing and payload
handling. The connector now loads pi's SDK at runtime (`piSdk.ts`) and opens the session with
`createAgentSessionServices` / `createAgentSessionFromServices` inside the extension host. There
is no RPC client, no hand-rolled framing and no payload forwarding left to govern.

**Decision:** The session runs through pi's in-process SDK. The runtime is still the pinned,
in-tree one (`build/distribution/runtime.json`), and the CLI is used only for what the SDK does not
expose (package management).

**Consequences:** Events arrive as typed SDK objects instead of JSONL, so ADR-005's framing
rule and ADR-006's forwarding rule no longer apply. The isolation and version-independence
benefits ADR-003 wanted are given up: a pi failure now runs in the extension host, and the pi
version is the one the build ships. That is accepted because the runtime is pinned and shipped
(ADR-010), so there is no unknown-version drift left to defend against.

**Rejected alternative:** keeping the RPC child process — rejected because the chat had to
carry typed model, thinking and queue operations that only the SDK exposes cleanly, and the
pinned runtime removes the version-independence argument.

## ADR-015 — Three release channels, one branch each, feed beside the channel

**Status:** superseded by ADR-048 (2026-11-29): one channel, stable.

**Context:** The owner asked for three channels — stable, beta and experimental — each
installable beside the others, with no channel able to receive another's release.

**Decision:** `master` is **stable**, `beta` and **experimental** are the other two. Each
channel's update feed lives on **its own branch**, under
`updates/<channel>/win32/x64/<target>/`, and `build/build.sh` seals the channel into
`product.json` (`quality`) and rewrites the `updateUrl` branch from `/HEAD/` to the channel's
branch (`PICODE_CHANNEL=stable|beta|experimental`).

**Consequences:** A beta install cannot be handed a stable release even if a pipeline errs,
because it reads a different branch. Side-by-side installs use separate folders, profiles and
AppIds. The cost accepted: three branches to keep aligned, and a feed that must never be
copied across channels — a stray copy is exactly what a later merge would land in the wrong
place.

**Reversal trigger:** if keeping three branches aligned costs more than the separation is
worth, or if the updater stops being able to read a branch-scoped feed.

## ADR-016 — The declared product version may lead the tree's upstream base

**Status:** accepted; **recorded as a corrected assumption** — the first plan was a real rebase.

**Context:** A VS Code-derived extension validates against `engines.vscode`, which the editor
compares against its **product version**. A tree descending from VS Code 1.135.0 could not
install extensions that ask for `^1.141.0`, and the plan was to rebase the tree onto 1.141.0.
The owner refused: *"NO estamos trabajando en un fork ya, es nuestro código"* and *"QUIERO QUE
NUESTRO PRODUCTO NO CAMBIE SOLO QUERIA CAMBIAR UN NUMERO"*.

**Decision:** Keep the tree as it is and raise only `product.json`'s
`version` (1.135.0 → 1.141.1). The pin `upstream/stable.json` keeps telling the truth about
where the tree descends from; the declared number is free to lead it.

**Consequences:** Extensions install, and not a line of PiCode's product changes. The measured
risk — an extension calling a function added between 1.136 and 1.141 — is negligible: against a
clone, the stable API surface (`vscode.d.ts`) changed only in comments, and the new proposed
APIs are unreachable unless `product.json` enables them. The price is upstream behaviour and
fixes we do not inherit, not surface, and that price is knowingly accepted.

**Reversal trigger:** a required extension that genuinely needs 1.141 behaviour, or an upstream
security fix that only lands in the code, turns this back into a real merge.

**Addendum (2026-11-02) — declared 1.144.0.** VS Code 1.144.0 was out, so the declared number
moved from 1.142.x to 1.144.0 (the owner: *"sube hasta ahí"*). Measured first, as this ADR asks: the
stable extension API (`src/vscode-dts/vscode.d.ts`) is byte for byte the same in 1.142.0, 1.143.0 and
1.144.0 (same MD5), so no extension sees a difference. The release notes of 1.143 and 1.144 were
read for what PiCode could inherit: nearly all of it is Copilot or the Agents window, which PiCode
does not use. Worth taking by hand, none of it in the tree yet: the multi-file diff editor's file
list (1.143, experimental, `multiDiffEditor.experimental.fileList`), diagnostics highlighted up to
5,000 per file instead of 500 (1.143), and Windows terminal dialogs opening in front of the editor
(1.144, `terminal.integrated.windowsReparentConsoleWindow`). Nothing was deprecated in either release.

**Addendum (2026-11-11) — declared 1.146.0, with code this time.** VS Code 1.145.0 (4 Nov) and
1.146.0 (11 Nov) were out. Unlike the previous jumps, the stable API did change: 1.145 finalized the
Timeline API (`workspace.registerTimelineProvider`, `registerWorkspaceTimelineProvider`), so raising
only the number would let an extension that asks for `^1.145.0` call a function this tree did not
expose. The owner asked to raise the number and bring the useful pieces by hand (*"Sí, hazlo"*,
*"Esto también"*). Ported from upstream, adapted to this tree (still descending from 1.135, see
`host/upstream/stable.json`):
- the Timeline API finalization (upstream f5fbc323ca, 6054195231, a379766474, 9e9e76c4d3), with the
  local history and git timelines it reshapes; the pane keeps its own rename box and hover;
- `!` exceptions in `files.exclude` and `search.exclude` (f85fab91bc);
- the multi-file diff editor's file list behind `multiDiffEditor.experimental.fileList`
  (1b3cae0f72, a2e3784b9b, 96f78e2ebe);
- 5,000 highlighted errors and warnings per file instead of 500 (`MAX_MARKER_DECORATIONS_LIMIT`);
  the language-status warning that upstream added with it (17d26bbf8d) is not ported;
- the ConPTY console window owned by the editor window (04e0594891, ad5187db8d,
  `terminal.integrated.windowsReparentConsoleWindow`), which needs node-pty 1.2.0-beta.18.
The rest of both releases is Copilot, the Agents window or enterprise policy, which PiCode does not
use. The security fixes of 1.145.3 were not reviewed one by one and stay outside the tree.

**Addendum (2026-11-28) — declared 1.148.0.** VS Code 1.147.0 (18 Nov) and 1.148.0 (25 Nov) were out
(*"revisa actualizaciones de vscode que podamos añadir"*, *"haz todo"*). The stable extension API
(`src/vscode-dts/vscode.d.ts`) is byte for byte the same in 1.146.0, 1.147.0 and 1.148.0 (same MD5),
so only the number moves. The pieces of both releases that PiCode brings, its own way or ported, and
the Copilot ideas taken for pi's chat, are tracked one by one in [`VSCODE-1148.md`](VSCODE-1148.md).
The WebAssembly diff algorithm of 1.148 (`advanced-wasm`, `@vscode/diff`) is already in the tree. The
Markdown editor's table and `<details>` editing (1.147) is not brought: the tree has no Markdown editor.
Nothing was deprecated that PiCode uses (1.147 drops macOS Ventura/Sonoma and 32-bit ARM Linux builds,
which PiCode does not ship, and the AI usage statistics in the Status Bar).

**Addendum (2026-12-08) — declared 1.149.0, with two pieces of 1.149.** VS Code 1.149.0 was out
(*"Revisa también ya de paso las últimas actualizaciones de vscode a ver si hay algo que podemos
integrar"*). The stable extension API (`src/vscode-dts/vscode.d.ts`) is byte for byte the same in
1.148.0 and 1.149.0 (same MD5), so no extension can tell the number apart. Brought from it:
- the PDF preview as a built-in extension (`extensions/pdf-preview`, PDF.js 6.4.299): opens a PDF
  read-only, with search, page and outline navigation, zoom, text selection and side-by-side diffs;
- **Duplicate Tab** in the integrated browser (upstream 16818a0678, adapted): duplicates the tab
  whose menu you opened and puts the copy next to it, also when that tab is not the active one;
- the dependency bumps 1.149 makes: `@vscode/codicons` ^0.0.46-53, `vscode-textmate` ^9.4.0 and the
  `@xterm/*` betas it pins.
Not brought: the WebAssembly TextMate tokenizer and the GPU renderer of 1.149 need packages this
tree does not carry (and are opt-in experiments upstream); the Wayland keymap only affects Linux,
which PiCode does not ship; model routers, secret detection and the Dev Containers agent features
are Copilot or the Agents window. The security fixes of 1.149.1 were not reviewed one by one, the
same standing decision as 1.145.3.

The dependencies were audited as asked (*"revisa las dependencias para actualizarlas de forma
segura"*). Only in-range patches and the versions 1.149 names were taken, and **Electron moves from
the 42.8.1 the build was actually shipping to 42.11.18**: `package.json` already declared 42.11.15
for its typings while `.npmrc` still downloaded 42.8.1, every 42.11.15 and older carries the eMudhra
certificate advisory, and 42.11 is the same Electron major. `build/checksums/electron.txt` was
regenerated from Electron's own `SHASUMS256.txt`, name by name. Gulp 4 stays: jumping to 5 is a
major change to the build system, and its advisories are development-only.

**Addendum (2026-12-18) — declared 1.151.0, with the pieces of 1.150 and 1.151 that fit this tree.**
VS Code 1.150.0 and 1.151.0 were out (*"revisa VSCODE y dame una lista"*, *"si y añade todo lo nuevo"*).
The stable extension API (`src/vscode-dts/vscode.d.ts`) only gains `workspace.isAgentManaged` (a boolean)
between 1.149.0 and 1.151.0, so the number moves and the property is added; PiCode never manages a
workspace for agent sessions, so it is always `false`. Brought, upstream commit in brackets:
- the Rust/WebAssembly diff algorithm as the default for the diff and merge editors (11c2e28037);
- the **Modern Color** file icon theme (a8c318e554, a5e8a11e8a, 4a947cd3fc): icons with their own colors
  next to the monochrome ones, rendered through `IconLabel`'s new `.monaco-file-icon` element; the explorer
  rename box, the chat file pill and the Getting Started page were adapted to it;
- the JavaScript debugger as 1.151.0 (fcd57bb762) and four debugger fixes: remove a breakpoint condition
  quickly (6ca2c60260), no duplicated entries in the Edit Breakpoint submenus (f9d0e95673), *Run to Cursor*
  and *Add to Watch* hidden in editors without breakpoints, and the session name shown when only one
  session is active (4cd2c76cac, 487f412a18), and *Stop* as the default for sessions in a stop-all
  compound (f3e4640e9f; its unit test is not ported).
Not brought, with the reason: the multi diff editor **cards** variant and structural changes (the tree has
only the 1.146 file list, not the variant they build on); the Git fixes of 1.151 (SHA-256 object IDs, literal
names when discarding untracked files, checkout recovery, autostash labels: `extensions/git` is far enough
behind that the patches interlock, and applying part of them broke the extension); the icon picker's
search by meaning, the rounded cursor option, links opened to the side or in a modal, the Markdown editor
gutter and Mermaid editing, and the empty-editor actions list; the GPU renderer of 1.150 is experimental and
needs packages this tree does not carry; the rest is Copilot, the Agents window or the cloud.

## ADR-017 — Cloud sync is a Pro feature; the free plan is an account, not storage

**Status:** accepted.

**Context:** The first design gave every plan a storage quota and agreed it with the website:
`free` ≈ 1 MB, `pro` ≈ 50 MB, enforced in `host/cloud/sync-api` (`DEFAULT_PLAN_QUOTAS`). The editor
then became stricter than that: `picodeAccountProvider.createSession` refused to mint a sync
session for an account whose plan is not `pro`, and every API route called `requirePro`
(`402 PaymentRequired`) — so a Free owner could not even sign in for an account. Three layers
were saying three different things — the pricing card promised *«Cloud sync for your settings
(1 MB)»* on the free plan, the editor refused the sign-in, and the API refused the request.

**Decision (owner, 2026-10-09):** *«El free no sincroniza, no hay sync gratis. Puedes tener tu
cuenta, y vincularla, pero para usar la sync has de ser pro.»* The **account is free and the
sync is not**, and the two are separated on purpose:

- **Anyone can sign in and stay linked.** `picodeAccountProvider.createSession` no longer looks
  at the plan, so a Free owner keeps a real account in the editor.
- **The service is the gate.** Every sync route answers `402 PaymentRequired` to a plan that is
  not Pro — the authority is the server, not a plan snapshot stored on the client (which would go
  stale the moment someone subscribed after signing in).
- **The editor says it out loud.** The `402` is mapped to its own `UserDataSyncErrorCode`, and
  turning sync on answers with *«PiCode Sync requires a Pro account»* plus a **See plans** button
  (the URL comes from `product.picode.webOrigin`, not a second hardcoded string). Auto-sync turns
  itself off softly on that same code, so an account that loses the plan stops retrying instead of
  hammering the API.
- **Free's quota is 0** — a promise, not a small allowance — and `PICODE_QUOTA_FREE_BYTES` is
  ignored so no leftover variable can hand out storage the product does not sell. The website
  stops advertising a free tier for sync (web, pricing card, terms).

**Consequences:** One story across web, editor and API. The 1 MB free quota — dead code while the
gate existed, and broken anyway (the quota counts the 20 retained revisions per resource, so a
real PiCode profile at ~262 KB stored per revision would have allowed exactly three uploads before
a permanent `413`) — is gone rather than fixed. `PICODE_QUOTA_PRO_BYTES` is the only remaining
quota knob. The Welcome card no longer claims *«Everything is in sync»*: whether sync is even on
is not knowable from the service the card holds, and a Free account never turns it on. The
accepted cost: a free user who wants sync has to subscribe, and the `1 MB` the pricing page used
to advertise can never be turned back on without deciding, again, that free gets storage.

**Reversal trigger:** a product decision to give the free plan real (working) sync. If that
happens, the retention cap must become plan-aware first: the byte ceiling is compared against all
retained revisions, so a 1 MB free tier with a 20-revision retention cannot hold even one real
profile beyond the third upload.

## ADR-018 — Durable is the chat; Local retires from the pickers (the harness reads "PiCode")

**Status:** superseded by ADR-020, and ADR-020 by ADR-030.

**Context:** A chat could run in the editor's Local harness or in the durable agent's daemon.
The owner had already made durable the preferred default, but Local was still offered as a
destination and a window without a folder on disk fell straight back to it — so "always
durable" was not literal. And the durable harness presented itself as *"Durable"*, a name that
belongs to the feature, not to the product the owner sees in the chat. Owner, 2026-10-11:
*«En el chat no quiero usar el harness de local más, quiero usar el de durable como default,
siempre será durable. … Aunque no pongas durable ni nada así en el harness porque
estéticamente será PiCode.»*

**Decision:**

- **Durable is the chat, not the preferred default.** While its contribution is registered,
  every new-chat door resolves to it — `getComputedDefaultSessionType`,
  `getDefaultNewChatSessionType` and `resolveDefaultNewChatSessionType` — and a **virtual
  window** keeps durable too (its tools resolve the directory themselves: the first existing
  workspace folder, the home one otherwise). `isVisibleEditorChatSessionType(local)` retires
  Local from the pickers, and a remembered Local pick stops being usable. Local survives only
  as the fallback for a window where no non-local type exists, because something must answer.
- **The harness reads "PiCode".** The `chatSessions` contribution's `displayName` and
  `welcomeTitle` are `PiCode`; the internal `type`/`name` stay `durable`, because they are the
  registration key and the `@` participant.
- **The Sessions panel keeps its filters.** `durable`, `pi` and `local` remain as history,
  next to the conversations that already exist. Retiring the filter would erase the past, not
  change the future.
- **The feature is still the "Durable agent".** Settings and the Status page keep that name;
  what changed is the harness's presentation inside the chat, not the piece.

**Consequences:** One chat, durable, from the button and from every door. The fallback keeps an
editor with no connector working. The accepted cost: an owner who genuinely wants a local chat
in a window where durable is registered can no longer pick one.

**Reversal trigger:** durable stops being the product's chat — the connector is removed from
the shipped build, or the product decides again that Local is an offered destination.

## ADR-019 — The editor's context travels with every chat turn, durable included

**Status:** accepted.

**Context:** ADR-018 made durable the chat. Durable runs as a separate process in a working
directory, and its turn only carried `request.prompt` to the daemon — not the file the owner
had open, not the selection, not the Problems panel, not the references attached to the
message. The in-process chat did send that block (`context.ts`), so making durable the chat
silently removed a capability the owner had: asking "can you see the file I have open?" got a
folder-blind answer. Owner, 2026-10-11: *«¿no sería mejor que fuera pi el que gestione el
chat?»* — the question behind it was not *which engine* (pi answers in both cases: durable runs
`@earendil-works/pi-durable`), but that the chat no longer saw the editor.

**Decision:**

- **The editor's context is part of every prompt, whoever runs the turn.** `editor-context.ts`
  reads the folder (or the area), the open file, the selection, the file's errors and warnings,
  and the request's own references; `context.ts` writes them into the frame `withContext`
  prepends. Both the durable turn (`durable-sessions-register.ts`) and the in-process chat
  (`agent.ts`) go through it.
- **The frame is stripped on replay.** The daemon stores the framed prompt as the user entry,
  so `durable-sessions.ts` shows the owner's own words in the transcript and the session label
  (`ownerTextOf`), exactly as `sessions-provider.ts` already did for pi's transcripts.
- **The gate stays the owner's:** `picode.context.attach` (off means none of it travels).

**Consequences:** The durable agent answers about the screen the owner is looking at. The cost
is paid every turn: the context block is prepended again, capped on purpose (selection in lines
and characters, problems in count). Attachments whose editor gives no text still travel by name.

**Reversal trigger:** a context block that costs more than it explains — an owner turning
`picode.context.attach` off for good, or a model measurably worse with it than without.

## ADR-020 — The chat is pi; durable is the backend it reaches through tools

**Status:** superseded by ADR-030. Supersedes ADR-018.

**Context:** ADR-018 made durable the chat by declaring it the default `chatSessions` type and
retiring Local. In a real run, sending "Hola" answered **`No activated agent with id "durable"`**.
The cause is structural, not a missing handler: the CHAT panel executes **agents**
(`chatAgentService.invokeAgent(agent.id)`), and a `chatSessions` contribution is a session
**provider** — it registers agent *data* (`_registerAgent`) with no *implementation*, because
the implementation of a session type is expected to be an agent-host or a chat participant.
Durable has neither: its content provider exposes a `requestHandler`, and nothing in the CHAT
panel's send path turns a session content provider into an agent implementation. Selecting the
durable harness therefore prefixes the request with `@durable`, `invokeAgent('durable')` finds
no impl, and the turn dies. Owner, 2026-10-11: *«El chat habla con pi y pi lanza lo que
necesite de durable (tasks, sesiones, memoria, etc)»*.

**Decision:**

- **The chat's agent is pi, in process.** `agent.ts`'s `@pi` participant owns the model, the
  agent profile and the tools, and streams into the panel. Local is its session; the durable
  default and the Local retirement of ADR-018 are reverted in the core
  (`getComputedDefaultSessionType`, `getDefaultNewChatSessionType`,
  `resolveDefaultNewChatSessionType`, `isNewChatSessionTypeUsable`,
  `isVisibleEditorChatSessionType`, and the empty-Local switch in `chatViewPane.ts`).
- **durable is the backend, reached by pi's tools.** The `durable_send` / `durable_list` /
  `durable_read` bridge (`durable/bridge`) is loaded into the chat's pi session,
  and MCP stays pi's. A prompt pi delegates runs in the daemon and survives pi dying; memory
  and MCP are pi's own tools.
- **The durable `chatSessions` contribution stays declared but disabled** (`"when": "false"`,
  `canDelegate: false`): it is not a chat harness, and leaving it selectable is what produced
  the error. Re-enabling it requires giving the session type a real agent implementation, which
  is the separate work (below), not a flag.

**Consequences:** The chat answers again, about the file the owner has open (ADR-019), and the
panel harness is pi's. The accepted cost: a durable conversation is no longer a chat one can
open and continue in the panel — durable conversations are pi's to list and read through the
bridge tools, and appear in the panel only through pi's own transcript listing.

**Known follow-up (not this ADR):** if durable conversations must be *opened and continued*
in the panel, the session type needs an agent implementation that runs pi and writes into
durable; that is a project, and ADR-018's mechanism alone never provided it.

**Reversal trigger:** the CHAT panel gains a supported path that runs a `chatSessions` content
provider's `requestHandler` as the turn (then durable can be a harness again), or the product
decides conversations must live in durable and pays for the agent implementation.

## ADR-021 — One orchestrator (pi), one list, sessions always durable

**Status:** superseded by ADR-030. Refines ADR-020 and reverts the durable-as-chat-destination re-shipping
in 0.2.3-experimental.

**Context:** The 0.2.3 build shipped three coexisting engines (the in-window harness "Local",
the durable chat destination, the `pi` transcript reader) and a sessions panel that filtered
between them with a one-at-a-time toggle. The owner, 2026-10-13: *«Quiero que elijas al que sea
el mejor orquestador del chat, en este caso creo que es Pi. Siempre. Ni local, ni durable. Luego
que las sesiones las lleve siempre durable ¿No?, y que dejemos de filtrar por durable, pi o
local.»* — the shape his own pi lives by: one orchestrator, conversations that survive, one list.

**Decision:**

- **The chat's engine is pi, always.** The core blocks that made `durable` the default session
  type (`DURABLE_CHAT_SESSION_TYPE` in `constants.ts` and its readers) are removed; ADR-020's
  shape stands with nothing to re-ship. durable is the backend pi reaches through tools.
- **The sessions panel shows one list: pi's durable transcripts.** The provider filter menu
  loses its provider toggles (they remain as an opt-in for a consumer with genuinely several
  providers). `Local` — the editor's duplicate record — and `durable` — no longer an engine —
  are excluded unconditionally, normalized against any stored filter state
  (`normalizedExcludes`). The local harness's provider name reads **"Pi"**, not "Local": it
  names the engine, not the plumbing.
- **A listed conversation continues.** Opening a pi transcript binds it to an in-process pi
  session (`sessions-resume.ts`, `SessionManager.open`): the next prompt appends to the same
  file, with its own permission gate, editor MCP tools and turn queue per resumed session. This
  is ADR-020's known follow-up resolved for pi's own transcripts — the property durable had,
  without a second engine.

**Consequences:** New chats run pi; old chats are reachable, continuable and durable in one
list; the "engine question" disappears from both the chat and the panel. Old durable
conversations remain in the daemon's storage with no UI path — recovering them, if ever asked,
is a migration, never a filter.

### Correction to ADR-021 (2026-10-13, evening): the session lives in durable, not in a file

The owner revisited the split the same afternoon: *«las sesiones no deberían llevarla siempre durable?
O sea el chat habla con pi y pi crea una sesión durable»* — and that is the exact shape of the pi
he uses himself. The accepted state is:

- **pi thinks, durable remembers, the editor is the room.** Each turn is run by pi in the window
  (model, permissions, screen) and when it ends **it records the round in durable** (`record`): the
  conversation lives in the daemon's store, survives everything and continues from any
  window. The panel's list is **durable**, not the JSONL transcripts.
- **File transcripts stay as a reference record** for what arrives from
  outside (imports, CLI) — and **an import converts them to durable on entry**
  (`sessions-import.ts`), so what is imported appears and continues like any other conversation.
- **Continuing = pi, never the daemon.** Opening a conversation from the panel seeds an in-process
  pi session with its history and records back into the same conversation (`sessions-resume.ts`,
  `piDurableResumeHandler`). The old "send the turn to the daemon" path was removed.
- **Delegating on time**: `durable_send` carries the DELEGATE ON TIME rule — long work goes to durable
  before it starts — and the panel marks a conversation cut short as "Input Needed"
  (`lastModelEntryIsUser`).

Parts of the first version of ADR-021 that were **replaced**: continuing from a
file (`sessions-resume` over JSONL as the main list) became the reader for external history,
and the durable→file conversion was dropped before it was built.

### Imported history that must not "owe" (2026-10-14): the transcript tail travels with the import

The owner pointed it out with the screen in front of him: *«Siguen al cargar las sesiones importadas algunas
como "input needed"?»*. About 80 stretches of history reached the panel as if they were waiting for an answer.

**The cause** was not the state but the loss: a session that closed while the agent was working
keeps its last assistant turn as tool calls **with no text**. The turn parser
(visible text only) discarded it, and the imported copy ended on the owner's question — the exact
signature of «te toca». The import turned half-done work into a debt.

**The new rule** (three parts):

1. **The tail travels.** The import reads the transcript tail (`sessionTail`,
   `sessions-provider.ts`): the last `user`/`assistant` entry even when it has no text, and
   records it as it is (tool calls included). The copy ends where the session ended.
2. **The daemon accepts the interrupted turn.** `record` (`durable/lib/daemon.js`) accepts an
   assistant message with no parts — the real shape pi writes when a turn is cut off. An empty
   user message is still rejected.
3. **The repair completes, it does not duplicate.** A re-import no longer matches by first
   question alone: it picks the copy whose turns are an **exact prefix** of the file
   (`sessions-import-plan.ts`, pure and tested) and records only what it is missing, counted
   by model entries (`pi.user` + `pi.assistant`), which is the only counter that sees the
   textless turn. A copy that moved on after being imported gets nothing: its history
   is ahead of the file, never behind it.

So "Input Needed" stays reserved for what really waits for the owner: a live conversation
cut off before an answer. The ~80 historical rows heal themselves on the next import
pass (no migration: the repair adds, it does not rewrite). Verified with an isolated daemon
and the real transcript of «Este pi tiene pi durable?»: before `owes=true`, after
`owes=false`.

## ADR-022 — Engram is the product's memory; durable stays the record

**Status:** accepted (2026-10-20), except its durable half, which ADR-030 retires. Adds a layer to ADR-021; does not replace it.

**Context:** Durable answers *what happened*: every turn, verbatim, per conversation, and the
long work that outlives the window. It never answers *what we know*. A new conversation starts
empty, and nothing a previous one learned survives it — the gap the owner named when he asked
for memory as a separate thing: *«Pi es el agente | Durable las sesiones y el registro | Engram
la memoria»*.

Engram is a candidate that already exists, is local (Go binary, SQLite+FTS5), curated rather
than a transcript sink, and — decisively for this product — shared: other agents on the same
machine can read the same store. It is **not** gentle-ai: gentle-ai was the framework removed in
`2ac4e68d`, and `left-behind-packages.ts` keeps its packages out of an import. Engram is a
standalone engine that framework happened to use.

**Decision:**

- **Engram ships inside PiCode**, like durable: one pinned binary in the product's resources,
  not something the user installs. *«Yo quiero a engram en el producto… si un usuario escribe
  engram tiene que funcionar»* — including the integrated terminal.
- **One declaration serves both engines.** The profile's `mcp.json` already feeds the in-process
  chat (pi's built-in MCP) and durable (`lib/mcp.js`, deferred behind `mcp_tools`). No second
  integration path is written.
- **The `gentle-engram` pi package does not enter.** *(Superseded by ADR-031: it enters, pinned.)*
  Its hooks, status bar and session-identity machinery are the coupling that was removed with
  gentle-ai; the memory protocol is written here, in our words, in both system prompts.
- **The store is the user's, not the profile's:** `~/.engram`. It is reused **as it is** when it
  exists, created when it does not, and never moved, migrated or overwritten. If an engram
  server is already serving, PiCode **joins it**; it does not open a second one on the same
  store.
- **The split is one-directional:** pi writes to durable (the turn) and to engram (what is worth
  keeping). Durable never reads memory; engram never reads transcripts; both are called by
  whoever is running the turn.
- **The editor carries what engram's TUI shows** — list, search, detail, history, origin,
  relations, review, pin, delete, doctor — in **surfaces that already exist** (the container's
  view, an editor tab, Settings). Its TUI, keys and theme are not ported. Its registry
  "sessions" are never rendered as sessions: those are durable's.

**Consequences:** Memory survives sessions, windows and compactions, and crosses engines. The
accepted cost, recorded rather than hidden: **memory does not travel with the profile**, so the
cloud story (profile as one syncable unit) excludes it until its own work exists. A second
runtime joins durable in the distribution and the update surface. A memory failure never blocks
a turn: pi answers without it. This narrows DISENO's rule 2 — what lives outside the profile is
the *user's memory*, never the product's configuration.

**Reversal trigger:** the store outside the profile makes the cloud profile incoherent when it
ships; or, a week measured with the protocol injected, the agent still does not search before
repeating — then the layer is decoration and it comes out rather than stay as a drawer nobody
opens.

## ADR-023 — The setup is a window of its own, before the workbench exists

**Status:** accepted (2026-10-23)

**Context:** The first-run setup lived on the Welcome page, as cards inside a column. It competes
with everything the editor puts on screen before anybody has configured anything — a sidebar
inviting a folder, a chat inviting a word, a status bar reporting things nobody asked for — and
the step that matters most (which model answers) was the poorest one. *«Compite con el ruido del
editor… el paso Provider & model es el más importante y el más pobre»*. The tree is PiCode's own
source (ADR-011 / ADR-013), so there is no patch to write: the change is code in the tree.

**Decision:**

- **The setup runs before the editor.** The main process reads a flag, shows a dedicated
  `BrowserWindow` when it is missing, and opens the workbench only when the setup answers or is
  skipped. No window of the editor exists behind it, so nothing competes.
- **One page, three situations.** `first-run`, `update` and `PiCode: Setup` from the palette all
  load the same `resources/onboarding/index.html`; `mode` tells the page which it is and the
  state it is given is preselect, so nothing configured is asked again and nothing is overwritten
  without a click.
- **The window has no privilege.** It loads a local page with `contextIsolation`, no node, and a
  preload that exposes five named operations. Everything that touches disk happens in a child
  process (`resources/onboarding/host.cjs`) which loads the **connector's own**
  `onboarding-host` — the profile copy, the provider projection and the model list are the
  modules the editor already uses, not a second implementation.
- **The flag is per installation**, in `data/onboarding.json` next to the portable profile (or
  the user data directory outside a portable install), holding
  `{ completed, onboardingVersion, productVersion }`. It is re-read, never consulted live: a
  later start does nothing at all.
- **The editor always opens.** A closed window, a dead renderer, a page that failed to load and a
  backend that never answers are all "skip": the flag is recorded and the workbench opens. The
  setup can never cost somebody their editor.
- **It never leaves the editor at zero windows.** The setup window is hidden when the answer
  arrives and destroyed only once another window exists. Closing it first is not a detail of
  taste: VS Code quits on `window-all-closed`, so the setup — the only window there is at that
  moment — took the application down and the editor being opened right after died with
  *"Trying to add a disposable to a DisposableStore that has already been disposed of"*. Found on
  the packed build, on **Skip** and on the **X**, and fixed by not being, even for a millisecond,
  the last window.
- **Nothing of the machine's pi is written.** The external profile is read by the scan and by the
  import's source side and by nothing else; choosing the external pi writes one editor setting.

**Consequences:** The first thing a new install shows is the product's question, not the editor's
chrome. The welcome page's wizard was **removed** once the window was verified in a real run
(2026-10-23: the window appeared, its page reached the backend, and closing it recorded the flag
and opened the editor): `picodeSetup.ts` is gone, and the column now says what the setup covers
and offers the one button that reopens it. The connector's own commands for the old wizard
(`picode.setup.getState`, `…importFromExternal`, `…providerAddManual` and the rest) still exist
and are now unused by the core — they are the extension's API and keep working for anything that
speaks to them, but they are dead weight to remove deliberately, not in a hurry. A second language lives with
the page itself (English and Spanish in one table) until a language-pack layer exists. The
accepted cost: a `BrowserWindow` whose page is not part of the workbench bundle, so
`build/stage-distribution.sh` copies the folder into the pack and a missing copy degrades to
"open the editor" rather than to a crash.

**Rejected alternatives:** a webview panel inside the workbench (it cannot show before the
workbench, which is the whole point, and would need a second backend); cards on the Welcome page
(the noise this ADR removes); blocking the editor until the setup finishes (a setup that fails
would leave somebody with no editor).

## ADR-024 — The Activity Bar draws outline icons, not the editor's glyph font

**Status:** accepted (2026-10-24)

**Context:** Every item in the Activity Bar was a Codicon — the same drawings, at the same
weight, as any VS Code. The bar is the first thing the eye lands on and it read as "another
VS Code", which is precisely what the product is not. A request came to give it its own
language: clean outline strokes, a thinner weight, more air between items.

**Decision:**

- **The five built-in containers and Manage use drawings from the Tabler set (MIT).**
  Explorer `folders`, Search `search`, Source Control `git-branch`, Run and Debug `bug`,
  Extensions `puzzle`, Manage `settings`. They live in
  `src/vs/workbench/contrib/picode/browser/media/tabler/`, together with the licence and the
  geometry note. The PiCode mark stays as it is: it is the brand, not a borrowed icon.
- **They are URI icons, not theme icons.** The bar already paints URI icons as CSS masks, so
  the shape comes from the SVG and the colour from the theme. One asset serves every state and
  every theme; hover, selection and high contrast keep working with no second drawing.
- **Stroke weight is normalised at the bar's 24 px icon size.** Tabler's `stroke-width="2"` on a
  24 viewBox lands at exactly 2 px, and the PiCode mark was re-stroked (84 → 66 on its 788
  viewBox, the handle 60 → 48) so that its silhouette lands on the same 2 px instead of the
  2.56 px it used to draw. The mark used by the status view keeps its own weight: it is drawn
  larger there, so keeping the old value is what preserves the drawing.
- **The bar is airier, not tighter**: an 8 px gap between items at the default size (0 at the
  compact size, where a gap would eat the 28 px cell), published to CSS as
  `--activity-bar-action-gap` so the stylesheet and the overflow computation cannot drift. The
  item box stays 48 × 48 — with a 24 px icon that is 12 px of padding above and below, and the
  crowding came from the missing gap, not from the box — so nothing outside the bar has to be
  re-measured.
- **The default dark theme lifts the icons**: `activityBar.foreground` `#bfbfbf` → `#e2e8f0`,
  `activityBar.inactiveForeground` `#8C8C8C` → `#94a3b8`. Light themes are untouched: their
  icons must stay ink, and a hard-coded pale grey would vanish on them.
- **Hover and selection are transitions, not jumps** (120 ms on colour and background), so the
  brighter icon and the existing modern-UI pill arrive without a flash.
- **The bar is two flex blocks, not one stack.** The containers above take the free height and
  scroll inside themselves if they ever need more; Accounts and Manage sit in their own block
  pinned to the bottom. With every item content-sized, a taller bar (bigger icons, the gap, a
  larger activity bar font) pushed the bottom block past the window edge and the Settings gear
  was clipped — the taller the bar grew, the more certain the clip.

**Consequences:** The Activity Bar no longer matches upstream's silhouette, so a future upstream
redesign of the bar has to be reconciled by hand in six places plus the CSS metrics. Icons are
monochrome by construction: the blue accent inside the PiCode mark is not visible in the bar
(the mask paints the whole silhouette in the theme colour) — already true before this ADR, and
the reason the mark reads as one shape. The default-mode gap stops being 0, and that stride is
pinned by the activity bar unit tests, which is where a regression will show up first.

**Rejected alternatives:** a product icon theme (SVG is not supported there — it is a glyph
font swap, which is exactly the medium we wanted to leave); a custom icon font (new binary
asset, new licence surface, and strokes cannot be tuned per size); recolouring Codicons
(the shape is the problem, not the colour).

## ADR-025 — Installing from Open VSX never asks "do you trust this publisher?"

**Status:** accepted (2026-10-24)

**Context:** Before installing an extension from the gallery, the editor asked whether the user
trusts its publisher, once per publisher, and refused to install unless the answer was yes. That
prompt was built for the Microsoft Marketplace, where publishers can verify ownership of a domain
and the check has something to say. PiCode installs from **Open VSX**, which has no such
programme: nearly every publisher is "not verified" there, so the dialog fired on the first
install from each of them and turned a one-click install into a security quiz. *«Queremos eliminar
completamente este paso de confirmación»*.

**Decision:**

- **The prompt is gone.** `checkForTrustedPublishers` — the dialog, its publisher lookup and the
  "will also install extensions by…" walk over pack members — was deleted from
  `extensionManagementService.ts`, together with the three call sites that ran before an install
  (gallery batch, single gallery install, profile restore). `requestPublisherTrust` stays on the
  interface as a no-op because a profile restore asks for it; it never prompts.
- **Installing is the consent.** The Install button is the decision; the extension's own workspace
  trust declaration is still honoured (`checkForWorkspaceTrust` is untouched), so an extension that
  needs a trusted workspace still asks for one.
- **The "not verified" badge stays** on the extension page. It is information, not a gate, and
  removing the dialog does not mean pretending verification exists.
- **The badge-provider allow-list and the workspace-trust keys were not touched.** The brief
  suggested emptying `extensionAllowedBadgeProviders` and adding an
  `extensionUntrustedWorkspaceSupport` default: the first would strip README badges from every
  extension page, and the second is not a key the product reads (`ProductConfiguration` has no
  such field, and workspace trust support is declared per extension in its manifest). Neither has
  anything to do with this dialog, so neither was cargo-culted in.

**Consequences:** Any publisher can be installed without a prompt, including a copy-cat name —
that is the trade the brief asks for, taken because the alternative was a prompt with no signal.
The trust bookkeeping still exists (`trustPublishers`, the "Manage Trusted Extension Publishers"
command) and is now only ever fed by the post-install auto-trust, so the list stays a record of
what was installed rather than a gate.

**Rejected alternatives:** keeping the prompt behind a setting (the default would still be the
quiz); trusting every publisher up front by writing to storage (a hidden write the user cannot see
or undo); keeping the dialog only for extensions that *are* verified on Open VSX (none are, so it
would be dead code).

## ADR-026 — A PiCode colour family, and PiCode Dark as the default

**Status:** accepted (2026-10-24)

**Context:** The editor's default theme was *Dark 2026*, an upstream-flavoured palette with blue
accents that belong to no brand in particular. The brief named a palette taken from the PiCode
mark and asked for it to be the default, plus two companion themes and a light pair, with Abyss
no longer being what a new install lands on. *«sustituyendo Abyss»*. A second pass then pinned the
default's colours to the **landing page**: near-black surfaces (`#030712` … `#080C17`), the
`#111827` grid lines and the "Download for Windows" button blues (`#2563EB` / `#3B82F6`). A third
added a sixth theme for the retro crowd (*«PiCode Synthwave»*).

**Decision:**

- **Six themes ship in `extensions/theme-defaults`**, next to the upstream ones:
  **PiCode Dark**, **PiCode Light**, **PiCode Neon Minimal** (OLED black), **PiCode Slate**
  (neutral greys), **PiCode Sepia** (warm reading light) and **PiCode Synthwave** (magenta neon on
  violet-black, with its own syntax tokens so the code sample is 80s too). The three beyond the
  named pair are the "ecosistema visual" the brief describes — OLED, neutral, warm — because the
  brief asked for three extra themes and specified only the first.
- **Each file inherits `2026-dark.json` / `2026-light.json` and repaints the chrome.** The base
  brings a complete palette (syntax tokens, git decorations, chat and widget surfaces); the theme
  brings the brand surfaces — editor, side bar, activity and title bar, status bar, tabs, panels,
  widgets, lists, inputs, menus, terminal — plus the accents. One map generated all five, so they
  cannot drift apart in the keys they forget.
- **`activityBar.foreground` is the brand accent and `inactiveForeground` is muted slate**, so the
  outline icons carry colour only where they matter (the selected item and hover). In the default
  that accent is the web's `#3B82F6`; in Neon it is the cyan, and in Synthwave the magenta — each
  theme keeps its own signal colour, because a single hue for all of them would make the family
  pointless.
- **The default is PiCode Dark** (`ThemeSettingDefaults.COLOR_THEME_DARK`), and PiCode Light for the
  light preference, so a profile that never chose a theme — and the automatic dark/light switch —
  lands on the family. *Dark 2026* and *Light 2026* are still installed and still selectable; a
  user who already chose one keeps it.
- **The first-run setup offers the PiCode themes as its featured cards**, PiCode Dark first, and
  demotes Abyss to "see all themes". The cards' preview palettes were measured from the theme
  files, so the tint the setup window takes on hover is the theme it will apply.
- **A first run writes the default down.** When the setup finds no theme set, it stores
  `workbench.colorTheme: "PiCode Dark"` instead of leaving the setting empty: the card shows as
  chosen, the welcome step can name the theme, and the editor opens on the brand palette whatever
  the OS colour scheme is. A profile that already chose a theme is never touched.

**Consequences:** The product now has a colour identity of its own, and a future palette change is
one file per theme (or one palette entry in the generator, kept in the tree's history). Because the
themes inherit 2026, a change to that base moves all six — which is the intent, but it also means
they cannot diverge from the editor's component colours without an explicit override. Writing the
default during setup removes the OS-driven first impression for a fresh profile: a user whose
system is light still lands on PiCode Dark until they pick otherwise, which is what *«pon pi-dark
como default»* asks for and the reason the Light card sits right next to it.

**Rejected alternatives:** writing five complete themes from scratch (thousands of lines of
untouched widget colours, five times over); a product icon/theme extension of their own (a separate
extension for what `theme-defaults` already contributes); putting the palette in `settings.json`
(themes belong in a theme).

## ADR-027 — The command palette has no Copilot surfaces

**Status:** accepted (2026-10-24)

**Context:** The palette still carried *Extensions: Show Extensions using Copilot*
(`workbench.action.chat.showExtensionsUsingCopilot`), an upstream action that opens an extension
search filtered by an extension contribution point only Copilot uses. PiCode ships no Copilot
(ADR-001, and `docs/DISENO.md` says so plainly), so the entry was a dead end that named a product
this editor does not have.

**Decision:** The action is deleted, with the three imports that fed it (`IExtensionsWorkbenchService`,
`EXTENSIONS_CATEGORY`, `CopilotUsageExtensionFeatureId`). Nothing else in the chat or extensions
palette was touched: this is one command, not a sweep.

**Consequences:** The search it opened is still reachable by asking for `@contribute:…` by hand,
which is fine — this removes a misleading label, not a capability. Other Copilot-named strings
that remain (for example the quota error) belong to the chat service and are out of scope here.

## ADR-028 — The agent-host settings are findable in Settings

**Status:** accepted (2026-10-24)

**Context:** Searching the Settings UI for `agentHost` returned *No Settings Found*, and the chat
debug panel's own "open settings" link landed on the same empty page. The settings existed all
along, registered in code (`chat.shared.contribution.ts`) — not in a `package.json`, which is what
the brief assumed. The real cause was a tag: the editor hides settings tagged `advanced` unless the
query contains the setting's **full key** (`settingsEditor2.canShowAdvancedSettings`), so a
human search for "agentHost" or "agent debug" matched nothing. All four `chat.agentHost.*` settings
carried `experimental` **and** `advanced`.

**Decision:** Drop the `advanced` tag from the four agent-host settings (`agentDebugLog.enabled`,
`agentDebugLog.maxEventsInMemory`, `ahpJsonlLogging`, `allowSignedOutWhenUsable`). They keep
`experimental`, which is honest and does not hide anything, and they keep the `experiment`
metadata. The settings stay in the **Chat** group where they belong; no separate node was invented
for four entries whose siblings live there.

**Not done, deliberately:** the root `package.json` of the editor is not an extension manifest (it
has `name`, `version` and `main`), so a `contributes.configuration` block there is never read —
adding it would have looked like a fix and changed nothing. The brief's
`chat.agentHost.maxEventsInMemory` was not created as a second name for
`chat.agentHost.agentDebugLog.maxEventsInMemory`: two ids for one buffer is a bug, not an alias.
Its default stays at 10000; 100 would cut the debug buffer a hundredfold for a panel that already
drops older events.

**Consequences:** Typing `agentHost`, `agentDebugLog` or `debug` in Settings now lists them, and the
link from the chat debug panel works. A future agent-host setting must not be tagged `advanced`
unless it is genuinely meant to be found only by its exact id.

## ADR-029 — The profile's copy of pi's own family is pinned to the runtime, not removed

**Status:** accepted. Extends ADR-010 to the second copy of the family.

**Context:** The profile holds its own `@earendil-works/*` tree, and nothing in PiCode asks for it:
about a dozen ecosystem packages (subagents, image input, memory, intercom, btw, nan-provider,
deepseek-cache, codegraph-fix, specpi…) declare the family as a **non-optional** peer, and npm
installs every peer it must satisfy inside the profile — `data/pi-agent/npm/node_modules` — which
is nowhere near `resources/pi-runtime`. Removing it is not an option: npm puts it back on the next
install, and a profile whose packages cannot be resolved does not start.

That second copy is **not** the one that runs. pi's extension loader aliases every
`@earendil-works/*` specifier (and `typebox`) to the pi doing the loading
(`pi-coding-agent/dist/core/extensions/loader.js`, `getAliases`), which is always the runtime — so
what an extension imports is the runtime's code, at the runtime's version. What npm keeps in the
profile is therefore a *declaration*, not a second live instance.

Left alone it is still a hazard, because the version it lands on is the newest published one, not
the pinned one: `pi-durable` is declared without a version, so its exact family dependencies (and
the peers of everything else) float to `latest`. The moment npm publishes ahead of PiCode's pin,
the profile carries code the runtime does not have, and an extension compiled against it asks the
older runtime for an export that never existed. The build pin moving to 1.4.0 (and the profile
following it only by luck, because `latest` happened to be 1.4.0) is exactly the state this ADR
closes.

**Decision:** The profile keeps its copy of the family, and that copy is **declared at the exact
versions the runtime carries**. `packages-install.ts` derives both the package set and the versions
from `resources/pi-runtime` on disk (`runtimeFamilyPins` → `scanRuntimeFamily`) — never from a list
written by hand and never from `build/distribution/runtime.json` a second time — writes them into
`<profile>/npm/package.json` as exact dependencies, and runs one hidden `npm install --save-exact`
only when an installed version differs. A profile already on the runtime's versions costs no
process and no rewrite.

Rejected: **unifying resolution** so the profile reads the runtime's tree (symlinks, a shared
`node_modules`, a resolver hook). It would remove 42 MB of duplicated files and it is the only way
to get one single instance instead of one instance plus one declaration, but the price is that
every install in the profile has to be made to leave those links alone: npm prunes and reifies
`node_modules` on its own schedule, links need a privilege Windows does not always grant, and a
rebuilt distribution (`pi update`, a new build) would silently leave the profile pointing at
nothing. It would also fight the peer resolution npm performs for every declared package, which is
the mechanism that put the tree there. The alias in pi's loader already gives the *behaviour* of a
single instance; pinning gives the *version*; a filesystem trick would mainly save disk.

**Consequences:** The two trees can no longer disagree on a version: bumping the runtime moves the
profile with it on the next load, and a package that publishes a newer pi than the runtime is
inherited only when PiCode chooses to bump. The duplication (and npm's own nested `typebox` copies)
stays, and is now harmless rather than dangerous. The derivation lives in one place and reads the
truth on disk, so a dev tree that never ran the runtime step simply does no family work.

## ADR-030 — Durable leaves the product; pi's own transcripts are the conversations

**Status:** accepted. Supersedes ADR-018, ADR-020 and ADR-021, and the durable half of ADR-022.

**Context:** The owner decided that PiCode is **pi plus Gentle AI** (gentle-pi and gentle-engram):
"quiero quitar todo durable, ya que impacta con Gentle en ciertas cosas". The durable agent was a
second runtime beside pi — its own daemon, storage, subagent runner and memory protocol — and the
two overlap with what gentle-pi brings: its subagents already run as pi processes and its memory
protocol is its own. Keeping both meant two sources of subagents and two sources of memory rules.

**Decision:** The durable agent is removed from the product: `host/durable`, its chat bridge, the
connector files that spoke to it, its commands, its `picode.durable.*` settings, the first-run
"long jobs" switch, the Status card, the session type and the build step that packed it.

- The panel's **one list is pi's own transcripts** (`sessions-register.ts`, over the files pi writes
  under the profile's `sessions/` folder). Opening one continues it in place (`sessions-resume.ts`).
- The **Tasks** block shows the chat's background jobs. gentle-pi's subagents join it when gentle-pi
  enters the profile.
- Memory is Engram, served to pi by gentle-engram once it enters; the protocol file written for
  durable is gone.

**Consequences:** Work no longer outlives the window. Conversations that durable alone held
(`data/durable`) are not migrated and stop being listed; pi's transcripts, which the chat has always
written, are the record from here on. The pi-durable package leaves the product's dependencies.
ADR-022's rule that Engram is the product's memory stands; its "durable stays the record" half does not.

## ADR-031 — gentle-pi and gentle-engram enter as pinned packages of the product

**Status:** accepted. Supersedes the "gentle-engram does not enter" half of ADR-022 and the
left-behind list that enforced it.

**Context:** With durable gone (ADR-030) the product is pi plus Gentle AI. gentle-pi brings the
method, ten roles and the review tools; gentle-engram brings pi its memory tools. Both were
blocked: `left-behind-packages.ts` named them, and an import refused to copy them.

**Decision:**

- The block is lifted: `LEFT_BEHIND_PACKAGE_NAMES` is empty (the mechanism stays for a future
  refusal).
- `product-packages.ts` pins **gentle-pi 4.3.0** and **gentle-engram 0.4.2** at exact versions.
  Every run of the package installer declares them in the profile's `settings.json` as pinned, in
  place of whatever an import, an old profile or a hand edit left — ranged, unpinned or filtered
  differently.
- gentle-pi is **narrowed** through pi's own package filter: its terminal experience (banner,
  sounds, pretty printer, prompt history, Herdr, statistics, shell, usage metrics, resume hint) is
  excluded. Method, roles, tools and review stay.
- `product-env.ts` fixes the environment of pi and of every npm run: `GENTLE_PI_SKIP_GENTLE_AI_INSTALL=1`
  (a package's install script fetches nothing; on Windows it would compile a helper with Go, so
  the review operations that need that helper stay off in this delivery), and `DO_NOT_TRACK=1` plus
  `GENTLE_AI_TELEMETRY=0` (gentle-pi reports usage by default; PiCode sends nothing).
- Memory is gentle-engram's. The `engram` MCP declaration this product wrote is removed (a
  second set of tools would offer the model the same memory twice), the `<memory>` prompt section
  and `memory-protocol.ts` are gone, and `ENGRAM_BIN` is set before pi loads to the engine the
  installation carries, so the chat and the Memory panel read the same store (`~/.engram`).

**Consequences:** The helper binary and its review operations are not part of this delivery; a
later decision may carry a pinned build in `resources/`. gentle-pi's subagents still run as pi
child processes and are not yet in the Tasks block; routing them there is the next step. The
engine stays at 3.5.1 (gentle-engram 0.4.2 accepts any stable core from 3.0.0).

## ADR-032 — The Tasks block draws gentle-pi's subagents from the push it already makes

**Status:** accepted. Completes ADR-030 (the Tasks block lost durable's work) and ADR-031.

**Context:** gentle-pi runs its subagents as child pi processes and publishes their live state to
an interactive host through pi's one structured push, `setWidget("gentle-agents", [json])`, shaped
`gentle-agents.activity/v1`. It does so only when pi runs with `GENTLE_SHELL_INTERACTIVE_HOST=1` in a
mode with a UI. The chat's bridge answered every `setWidget` with nothing.

**Decision:** The signal is set on this process (`product-env.ts`, `HOST_ENV`) and the bridge's
`setWidget` hands the push to `gentle-agents-store.ts`, which keeps only a whitelisted summary per
task — role, label, state, times, last step, turns, tool calls, error — and never the prompt, the
thread or a tool's output. The Tasks block shows the agents still going under *Running*, after the
background jobs, and the last five that ended under *Finished*; each opens to its facts. The store
is cleared whenever the session that published it is rebuilt or disposed. Nothing else reads the
push: any other widget is still the terminal's, and the chat owns that surface.

**Consequences:** The block shows what gentle-pi says and no more: nothing here starts, stops or
answers an agent. The signal also tells gentle-pi it has dialogs, so its questions arrive as chat
questions; the chat never asked before, and gentle-pi's own permission modes are now the ones in
play. Unverified in a running editor.

**Addendum (2026-10-25, found running pi with the two packages).**

- gentle-pi keeps its own files (settings, scratch folders, notes) in `~/.pi/gentle-ai` unless
  `GENTLE_PI_CONFIG_HOME` says otherwise — the machine's own pi. The product sets it to
  `<profile>/gentle-ai` (`product-env.ts`, `configHomeEnv`), so nothing of gentle-pi's lands outside
  PiCode's profile.
- `@earendil-works/pi-durable`, the durable agent's own package, is now the left-behind list
  (`left-behind-packages.ts`): an import does not bring it, nothing installs it, and the update check
  no longer offers to update it. The update notice that named it came from a stored snapshot of a
  profile that declared it.

**Addendum 2 (2026-10-25, found when the Tasks block stayed empty after an agent ran).**

- A profile imported from another pi can carry other subagents and another memory next to gentle's:
  `@tintinweb/pi-subagents` (an `Agent` tool), `pi-interactive-subagents` and `pi-memory`. The model
  picks whichever tool it likes, so work run by the other one never reached the Tasks block, which
  draws gentle-pi's agents. PiCode is pi plus Gentle AI, so there is **one** of each: gentle-pi's
  `subagent_run` and gentle-engram.
- Those three join the left-behind list (an import does not bring them, nothing installs them, the
  update check does not offer them) and, in a profile that already declares them as plain entries,
  are **switched off** by the package installer (`product-packages.ts`, `DISPLACED_PACKAGE_NAMES`):
  still declared, `extensions`/`skills`/`prompts`/`themes` empty, so nothing of theirs loads. An
  entry already written as an object is the owner's own choice of what to load and is left as it
  is, which is also how it is switched back on.

**Addendum 3 (2026-10-25, found when the first gentle-pi agent failed with `spawn pi ENOENT`).**

- gentle-pi starts each subagent as a child pi process. It reuses the pi entry the current process was
  launched with (`process.argv[1]`, when it is a `cli.js`) and otherwise runs `pi` from the PATH — which
  an editor does not have, so every agent failed at once and the Tasks block showed it: *failed · could not
  start pi*. The environment variable it offers for this (`GENTLE_PI_AGENTS_PI`) is split on spaces, so a
  path like `C:\Program Files\…` or `PiCode Experimental.exe` cannot go through it.
- `pointChildPiAtThisPi` (`product-env.ts`) sets `process.argv[1]` to the runtime's `cli.js` and
  `ELECTRON_RUN_AS_NODE=1`, so the editor's binary is started as Node over pi's script. It touches nothing
  when there is no runtime at that path (an external pi).
- gentle-pi's `review-*` agents are not general-purpose: they run only inside its native review, which
  needs the helper program the product does not install (addendum 1). Tasks is verified with
  `gentle-ai-explore`.

### Addendum 4 (2026-10-25) · gentle's agent models are chosen from the editor

> *"gentle-ai hay que configurar modelos… quiero que pueda usar /gentle models para configurarlo,
> como en el TUI, quiero poder los modelos que yo quiera a cada uno"*

- **Why it was needed:** a gentle agent with no model of its own answers with the profile's default
  model, which does not have to be the chat's. That is how the first real subagent failed: the default
  model had its monthly quota used up (402) while the chat's was answering.
- **Where it is stored:** the same file gentle uses, `<perfil>/gentle-ai/models.json`
  (`{agente: {model, thinking}}`). Gentle applies it to its agents **every time a chat session starts**;
  that is why saving restarts the chat session and the change applies from the next message.
  An agent set back to "the same model as the rest" is stored as an empty entry (that is how gentle deletes
  the one it wrote before).
- **Where it is chosen:** `/gentle:models` in the chat and the *Choose models for agents* row in the
  status view (command `picode.agents.chooseModels`). gentle's full-screen panel cannot be
  drawn in the editor (`ui.custom` is null), so the editor answers with its own pickers:
  agent (or all) → model (the ones the editor can reach, or one typed by hand) → effort. The
  `review-*` agents do not appear: they work only inside native review.
- **Pending:** an option in the chat settings (today only the command and the status row).
- **Onboarding (2026-10-25):** the model step says the agents use that same model and that each
  one can have its own with `/gentle:models`. Nothing else is asked there: the setup window opens
  without the editor, and the pickers live in the editor.
- **Agent transcript (2026-10-25):** each agent row in Tasks has the *Open Transcript* icon
  (`picode.tasks.openTranscript`, also in the right-click menu). It opens a panel of its own with the task, the steps
  on a timeline (what it said, thought and called, with its output folded) and the answer. **It updates
  itself** while the agent works: gentle publishes each task's state with its last steps and the panel
  redraws as soon as one arrives (without losing where you were; if you were at the end, it follows the last step).
  When it finishes it reads the full log gentle keeps (`<perfil>/gentle-agents/tasks/<id>.json`). It
  shows only what the log contains. A second click on the same agent brings the panel that is already open.
- **In Chat Settings (2026-10-25):** *Providers & Models* has a third tab, **Agents**: one row per
  gentle agent with two lists (model and effort) and, at the top, *Every agent* to give the same model to
  all of them. Each change is saved at once in the same file (`picode.agents.models` reads,
  `picode.agents.setModel` writes; it requires a valid agent, a `provider/model` model and a valid level, or it
  rejects it) and restarts the chat session. An agent set to *Same model as the rest* uses the model new
  conversations open with. Effort can be set on its own, without a model.
- **Persona and permissions (2026-10-25):** the tab is now called **Gentle AI** and starts with two
  gentle preferences: *How it talks* (persona: Gentleman or Neutral, in `<perfil>/gentle-ai/persona.json`)
  and *Permissions for new conversations* (Normal, Auto or YOLO, in `permission-mode.json`, with the schema
  line gentle requires). It is the same value as `/gentle:persona` and `/gentle:mode default …`, in the same
  format, so what one changes the other reads. A permissions file gentle cannot read is not
  replaced: a notice is shown and the control is left off. Each change restarts the chat session. The permissions of
  *this* conversation are still changed with `/gentle:mode`.

### Addendum 5 (2026-10-29) · If a subagent's model runs out of quota, it continues with the chat's

> *"suele fallar por que los usbagentes no pillan el model que está en el chat automaticamente"* ·
> *"pues arregla eso"*

- **What was happening:** the API audit failed three times on the first turn. gentle's agents
  were on `nan/deepseek-v4-flash` and NaN had its monthly quota used up (402, until 1-11); the chat was
  on Omni and answered. Tasks only read "assistant reported an error", twice.
- **Switch to the chat's model, once:** each subagent loads a PiCode extension
  (`subagent-model-fallback.ts`, compiled into `out/`). When its model is rejected for anything from the provider
  —no quota or credit, rejected key, request limit, missing model— it switches to the chat's model
  and continues in the same job (`agent_before_settle` with `continue`). Nothing is stored: the agent keeps its
  model for the next task. An error from the job itself changes nothing.
- **How it gets there:** the chat publishes its model in `PICODE_CHAT_MODEL` when each answer starts and when the
  model changes; subagents inherit it. The extension enters through gentle-pi's
  `GENTLE_SHELL_CHILD_PACKAGE_INJECTION` signal, which **replaces** its short extension list for children;
  so its own are repeated (`child-context`, `child-safety`, `nan-provider`, whichever exist) and ours goes after them.
  If gentle-pi changes that list in a new version, it has to be copied here
  (`product-env.ts`).
- **Tasks gives the real reason:** if gentle only recorded "assistant reported an error", the *Problem* row reads
  the subagent's session and explains it: "NaN allowance used up · resets Nov 1". *Last step* no longer repeats the
  error.
- **Tested:** the editor's pi started as a subagent on NaN with the quota used up: the first attempt returns 402,
  it switches to Omni and answers in the same job.
- **2026-12-07 · Light subagents** (*"noto los subagentes muy lentos… hay retraso entre acción y
  acción"*, *"Sí, hazlo"*): a 47 s subagent was measured, ~17 s of it spent starting up; between actions the times
  were normal (model 2–3 s, tools 0.4–1.6 s). Each child loaded every package in the profile
  (~8.5 s to be ready; 3.8 s without them). Neither the editor binary versus Node nor MCPs changed
  anything. Now the signal carries `noExtensions: true` and only what gentle's agents use: its short list,
  `quiet-tools.ts` (`codemode`), `gentle-engram` (the worker's `mem_save`) and our fallback; the web
  tools are added by gentle-pi only when the agent asks for them. Measured: ~3.7–3.8 s. Accepted cost:
  an agent of your own that asks for tools from another package, from intercom or from an MCP no longer has them in the child.

### Addendum 6 (2026-11-21) · What Gentle AI installs for pi that gentle-pi does not bring

> *"Revisa gentle-ai y su instalación a ver si el instala otro plugin o algo y falta"* · *"Añade lo necesario"*

- **What was checked:** gentle-ai 4.5.0 (`docs/pi.md`, `internal/agents/pi/adapter.go`). For pi it writes no
  agents or skills (its adapter leaves those folders empty: they belong to gentle-pi). It installs four packages
  (`gentle-pi`, `gentle-engram`, `pi-web-access`, `pi-btw`), the Context7 MCP and, optionally, CodeGraph.
  Its agents for Claude Code and OpenCode are the same ten as gentle-pi plus `review-refuter`, which in pi
  is provided by native review.
- **pi-web-access enters pinned** (`product-packages.ts`, 0.48.0, and in the pins bot). gentle-pi's explorer asks for
  its five tools (`web_enable`, `web_search`, `source_check`, `fetch_content`,
  `get_search_content`) and, without the package, gentle-pi does not give them to it and does not warn: the explorer could not look on
  the internet. It works without keys (Exa with no account) and keeps its configuration in the profile
  (`PI_CODING_AGENT_DIR`), not in `~/.pi`. Its `/websearch` and `/curator` commands are terminal-only and the chat already
  learns and hides them (ADR-037).
- **Context7 is offered once** (`product-mcp.ts`): when the profile is prepared, `context7` is added to its
  `mcp.json` (`https://mcp.context7.com/mcp`, answers without signing in) and noted in
  `product-seeds.json`. If the owner deletes it, it does not come back; if he already had one with that name, his stays.
  It is written **without an `oauth` block** (2.4.7 had one and the row asked for "Sign in" needlessly: Context7
  answers without an account, and its session only raises limits); the row's rule (`mcp-provider.ts`) treats it as usable
  with `worksWithoutSignIn`.
- **Two gentle-ai skills that gentle-pi does not bring** (`go-testing`, `systemic-issue-triage`) travel with the
  connector in `extensions/picode/skills/`, copied as they are.
- **Out:** `pi-btw` (its `/btw` is a pi terminal panel, no use in the editor), `gentle-ai-bench` and
  `hermes-ephemeral-delegation` (for gentle-ai's internal use).
- **Known clash:** `pi-deepseek-search` also registers `web_search`. pi loads both and warns about the
  conflict in every chat. Resolved in addendum 7.

### Addendum 7 (2026-11-21) · pi-deepseek-search leaves the profile

> *"Quita el de deepseek"* · *"Y al updatear que se quite eh"*

- `pi-deepseek-search` moves to `REMOVED_PACKAGE_NAMES` (`product-packages.ts`): every time PiCode prepares
  the profile (at startup and on update) its declaration is deleted, like durable's. It also enters
  `LEFT_BEHIND_PACKAGE_NAMES`, so *Import* does not offer it and *Updates* does not notify about it.
- **Why remove it and not just switch it off:** it does the same as pi-web-access, which already searches with DeepSeek
  (`provider: deepseek`), and its `web_search` clashes with the product package's.
- `@rohaquinlop/pi-deepseek-cache` is another package (DeepSeek cache) and stays.

### Addendum 9 (2026-12-18) · `@heyhuynhgiabuu/pi-pretty` leaves the profile

* **Symptom:** every chat said "The pi-pretty extension could not be loaded". pi treats it as failed because the package (a terminal beautifier that arrived when importing the machine's pi) registers `read`, `find` and `grep` again, which gentle-pi's `quiet-tools` already provides. Measured by loading the profile with pi's real loader: all three clashes, no other failure.
* **Decision:** like `pi-deepseek-search`, it is removed from the profile declarations at startup and on update, and the import no longer brings it. The editor paints its own tool rows, so nothing is lost.

### Addendum 8 (2026-12-12) · gentle-pi's per-session temp folder is out; and two technical notices are out of the chat

- **What you saw:** when opening a second chat in the same window, *«Session transport startup failed: phase=start
  class=rejected code=protocol lastStartupMarker=script-entered bootstrap=diagnostic-other»*.
- **The cause, measured:** gentle-pi's `extensions/session-scratch.ts` gives each session a temp folder
  (`%TEMP%\gpXXXXXX`), points `TEMP`, `TMP` and `TMPDIR` **of the process** at it and deletes it when the next
  session starts. It assumes one session per process; in PiCode all chats in the window share theirs. When
  the second chat opens, `gentle-agents.ts` first launches its Windows helper, which inherits the previous chat's `TEMP`,
  and right after that `session-scratch.ts` deletes that folder while the helper is compiling inside it. The real error, which
  gentle-pi does not show: `DirectoryNotFoundException … %TEMP%\gpFpZ4iS\ruyp5lao.tmp`, in `Add-Type`. The automatic
  retry, three seconds later, did start.
- **Why hiding it was not enough:** the previous chat, perhaps still working, was left without its temp folder.
- **Decision:** `session-scratch.ts` enters the list of gentle-pi extensions PiCode does not load
  (`product-packages.ts`). Existing profiles get it at startup. Subagents keep their temp folder:
  the one that launches them creates and deletes it (`lib/agents-runner.ts`). `/gentle:scratch` is lost, and so is the cleanup on
  close of whatever a command leaves in the system temp folder.
- **If the inter-session channel fails for another reason,** the notice goes to the editor's log (`renderer.log`) and not to the chat: the chat answers
  the same, gentle-pi retries once, and the tools that use that channel say so when used.
- **The other notice:** *«Exploration budget: 4 tracked lookups…»* is a gentle-pi reminder for the model, sent with
  `display: true`. The model still receives it; the chat no longer paints it (`chat-commands.ts`).

## ADR-033 — pi-intercom ships by default: pi sessions talk to each other

**Status:** accepted (2026-10-26).

> *"Haz que venga de serie"* (about pi-intercom, the package that lets pi sessions talk)

**Context:** without pi-intercom, two PiCode sessions cannot send each other messages. gentle-pi's
subagents talk to whoever launched them, inside the same conversation, and engram only leaves notes for
later. The owner uses it in his PATH pi and wants it in the product.

**Decision:**

- `pi-intercom@0.18.1` enters `PRODUCT_PACKAGES` (`product-packages.ts`), pinned like gentle-pi and
  gentle-engram, whole (no filter): its tools and its skill.
- **Its data stays in the profile:** pi-intercom keeps its state in `<carpeta de agente>/intercom`, and
  that folder is the one PiCode sets with `PI_CODING_AGENT_DIR`. Nothing goes to `~/.pi`.
- **Its broker starts with no Node installed:** pi-intercom starts a broker process with `node`
  when the current process is not Node, and the editor is not. `intercom-config.ts` writes to
  `<perfil>/intercom/config.json` only `brokerCommand` (the editor executable) and `brokerArgs` (`--import`
  and the profile's tsx loader). The editor starts as Node because `ELECTRON_RUN_AS_NODE` is already set
  for child processes (ADR-031, addendum 3). The rest of the file belongs to the owner and is not touched. Only with the pi
  the editor carries: an external pi has its own Node and its own files.
- The broker closes on its own a few seconds after the last session disconnects.

**Still to verify in the app:** that an incoming message opens a visible turn in the chat. The
pi-intercom commands that paint terminal panels (`/intercom`, `/handover`) cannot be drawn in
the editor (`ui.custom` is null). The tools, which are what the agent uses, do not depend on that.

**Addendum 1 (2026-10-26) · Each chat is its own pi conversation**

> *"si hazlo"* (on giving each editor chat its own pi conversation)

- **The bug:** the chat had a single pi session per window. A new editor chat (the "+") kept
  writing into the previous conversation: the agent remembered what the screen did not show, the
  Sessions list showed one row for two chats, and pi-intercom saw a single session.
- **Now:** `agent.ts` keeps one conversation per chat, keyed by the request's `sessionResource`: its session,
  its transcript, its services and what built it. The chat that spoke last is the one the status view,
  the command list and the MCP list read.
- **On window reload,** a chat the editor restores stays in its own file: the chat → file
  link is saved in the workspace state and reopened with `SessionManager.open`, if the file
  is still where that scope keeps them.
- **Name:** each conversation is named after the first line of its first message (`conversationName`). It is
  the name another session finds it by in pi-intercom.
- **Cap:** at most six chats with a live session. The one unused the longest lets go of its session and
  keeps its file: it reopens with the next message. Since 2027-01-01 a chat that is still working (an answer, its agents
  or its background jobs) never lets go, even if that leaves more than six (`live-chats.ts`).
- **They still run one at a time:** turns from different chats wait their turn, because the permission gate and the
  token for the editor's MCP tools belong to the window.

### Addendum 2 (2026-10-27) · The chat can read past conversations

**Context.** pi-intercom only reaches conversations that are running, and memory only keeps what
was saved on purpose. A conversation from yesterday, or from before closing PiCode, was out of reach: the owner
asked «¿cómo me llamo en la otra sesión?» and the chat had no way to look at it («sí, haz que pi pueda buscar y
leer mis conversaciones anteriores de la lista Sessions»).

**Decision.** Each editor pi session carries two tools of its own, read-only
(`extensions/picode/src/past-conversations.ts`):

- **`past_conversations`**: the window's list of conversations, the same one Sessions shows, newest
  first; with `query`, only those containing that text, with a snippet around each match.
- **`read_past_conversation`**: the messages of one, by its id, in pages of 24 000 characters.

- **The same list as Sessions:** it is read on every call, so a conversation finished a minute ago is already
  there. Subagent transcripts do not enter, as in the panel.
- **What is read is what was said:** the user's text without the frame the editor adds, and the answers,
  without thinking or tool results.
- **The id goes whole:** pi ids start with the time, and two conversations from the same minute share their
  first characters.
- **Internal pi only:** with an external pi they are not provided; its history is not PiCode's.

**Addendum 3 (2026-11-28) — pi-intercom 0.19.0.** `audit` left it for review: it is a 0.x jump, which by its
numbering can break. Reviewed by hand against 0.18.1:

- **What touches the editor does not change:** the same five commands (`/intercom`, `/intercom-id`, `/intercom-pool`,
  `/alias`, `/handover`) and the same pi events, no new call to pi (works with pi 1.6.1), the same
  way of starting the broker with `brokerCommand`/`brokerArgs`, and the same `broker/broker.ts`, which is the
  path `picodeIntercomBroker.ts` recognises it by to close it before updating. Its connection stays
  inside the profile folder.
- **What is new:** the receiver confirms delivery (if it does not confirm within 5 s, the send goes out as "unconfirmed", not as
  delivered), informational-only messages that do not wake the other session (`noWake`), a 24 h mailbox for
  recently disconnected sessions, late replies, and Herdr and SSH options PiCode does not use.
- **Tested live** with a temporary profile: two pi sessions on 0.19.0 see each other in the list and a message
  sent from outside arrives and is confirmed (`delivered: true`). The confirmation goes out as soon as the session receives it,
  before processing the message: a process that blocks its event loop for more than 5 s delays it, and that does not
  happen in the chat.

**Addendum 4 (2026-12-25) · pi-intercom leaves the product.** The owner decided it: gentle-pi already provides local
session messaging (`orchestrator_list`, `orchestrator_send_message`), and the product keeps one system, Gentle's.

- **Why:** both deliver messages between chats, and neither shows them in the editor chat yet. Gentle's asks for
  permission before sending. `/intercom`, `/intercom-id`, `/intercom-pool`, `/alias` and `/handover` are gone, with no
  replacement.
- **Profiles that already have it:** `pi-intercom` is in `REMOVED_PACKAGE_NAMES` and `LEFT_BEHIND_PACKAGE_NAMES`, like
  `pi-deepseek-search` (ADR-031, addendum 7): the declaration is deleted at startup and on update, and imports leave it
  behind. PiCode no longer writes its broker settings, so no broker starts. `<profile>/intercom` stays as it is, and
  nothing outside PiCode's profile is touched.
- **Kept:** the code that closes a running broker (`picodeIntercomBroker.ts`, the update service, `code.iss`), because
  one started by the previous version can still lock the profile folder while updating.
- **Older versions:** they only offer an update from a row of `tested-packages.json` that names `pi-intercom`, so new
  rows keep it, frozen at 0.19.0, although the smoke no longer installs it.

**Addendum 5 (2026-12-26, PiCode 5.1.4) · What another chat sends is shown.** The chat that receives a message draws it, with the answer, as its own turn, also when the conversation is reopened. gentle-pi delivers it as a `gentle-agents.orchestrator-message` entry. Known limit: a message that arrives while that chat is answering only shows when it is reopened.

## ADR-034 — Small updates: hotfix, minor update and release

**Status:** accepted (2026-10-27).

> *"Hay que pensar un sistema de hotfixes rápidos para esto que no sea rebuildeando todo."*
>
> *"No quiero subir una 0.3.2 a 0.3.3 y encontrarme problemas y errores."*
>
> *"y en vez de hablar de fixes solo añadimos también "minor update" en plan un pack de fixes + alguna mejora nueva"*

**Context:** every fix forced everyone to download the whole app. The `patches/` are gone
(deleted on 2026-09-27) and would not have helped: the installed app is a tree of files, not code that
is patched line by line.

**Decision:**

- **A single numbering.** Each hotfix is a real version; there is no fix counter. What changes is
  what gets downloaded: whoever is on the exact previous version (portable) gets a zip with only what
  changed; everyone else gets the full release. The result is the same.
- **Three labels** the pipeline sets by looking at the commits (`release.mjs kind`): *Hotfix* (fixes only),
  *Minor update* (there is some new feature) and *Release* (does not fit in a small zip). It can be changed with
  `UPDATE_KIND_OVERRIDE`. The label does not decide the download.
- **An allow list, not a list of bans:** the zip can only touch `resources/app/out`, the
  built-in extensions, the media, the first-run wizard and a few fields of `product.json` /
  `package.json`. Never binaries. Everything else forces a full release, and the tool checks it.
- **The package is made from the two real builds** and is **tested before publishing**: old build + package must
  give exactly the new build, file by file. If anything fails, there is no package and the release goes out whole.
- **It is applied to a copy**, signed (Ed25519, public key in `product.json`), with a hash of each file
  before and after, and without touching the portable profile. Any failure falls back to the full download.
- **The new version has to prove it started** before deleting the previous one; if not, the swap script
  removes it and restores the previous one with the profile. This also applies to full updates.
- **A Hotfix waits 6 h** instead of the 120 h of `update.minReleaseAge`; the other labels wait the usual
  amount. The feed date is not touched («nunca se toca la fecha del feed para acelerarlo» still stands).

**An existing bug, fixed while testing the swap script:** the portable update script
lived inside the folder it moves. When it moved that folder, Windows could not find the next line and the update
was left half done (without putting the profile back or starting the editor). It now lives outside both folders.
It also calls `tasklist`, `find` and `taskkill` by their Windows path: with Git on the PATH, `find` was the Unix one.

**Consequences and limits:**

- It does not avoid building the full release; it avoids making people download it whole.
- Portable version only. Only from the previous version. Pi, engram and dependencies do not travel in a
  small zip (nobody has looked at what is inside `resources/pi-runtime`).
- The startup test is not a functional test.
- Details and usage: [`HOTFIX.md`](HOTFIX.md).

### ADR-031, addendum 5 (2026-10-27): gentle-pi 4.4.0

- `product-packages.ts` pins **gentle-pi 4.4.0**. The release adds three extensions that have no place in the editor, excluded through the same package filter: `gentle-music` (hands the whole terminal to a player), `gentle-voice` (microphone dictation, downloads components on request) and `gentle-design` (a local canvas server that opens a browser tab). Its new `design` skill still loads; without the extension it has no tools behind it.
- It is a pin in `extensions/picode`, so it fits a hotfix or minor update (ADR-034); gentle-pi is installed in the profile from npm, not shipped in `resources/pi-runtime`.
- The package row no longer offers Update for a pinned package: the pin put the old version back, so the button only ended in a refusal.


### ADR-031, addendum 6 (2026-10-28): gentle-pi 4.5.0

- `product-packages.ts` pins **gentle-pi 4.5.0**. No new extension files: the same terminal-only filter from 4.4.0 still covers everything that has no place in the editor.
- What changes for the editor: the Jobs card now keeps finished jobs for a minute (terminal sidebar only); `/gentle:models` was renamed `/gentle:profiles` inside gentle-pi, but the editor answers the typed `/gentle:models` itself, so the chat keeps working; the models screen now offers only the effort levels each model supports; `gentle-shell update --latest` and an installer for the music player are terminal-only.
- Still a pin in `extensions/picode`, so it fits a hotfix (ADR-034).
- What the editor does with it: the agent model picker offers only the effort levels each model supports (a model that cannot think is not asked); the Tasks block lists the last five background jobs that ended, among the finished agents, newest first; and `/gentle:profiles` opens the same agent model picker as `/gentle:models` in the chat.

## ADR-035 — Gentle AI's pieces update on their own, while staying pinned

**Status:** accepted (2026-10-29).

> *"habría tener un sistema para poder actualizar gentle-ai aunque sea casi automatizado o full automatizado, ya que tenemos pinneado esto. Imaginam que mañana y pasado y el dia siguiente salen versiones nuevas de gentle-pi o engram."*

**Context:** the product fixes four pieces to an exact version (ADR-031, ADR-033): the pi packages
`gentle-pi`, `gentle-engram` and `pi-intercom` (`extensions/picode/src/product-packages.ts`) and the memory
engine (`build/distribution/engram.json`). Pinning is what keeps anyone from receiving a version
nobody tested, but every bump was done by hand (ADR-031 addenda 5 and 6). When this was written there were already two
pending: gentle-pi 4.5.1 and engram 3.6.0.

**Decision:**

- **They stay pinned.** What is automated is *moving* the pin, not letting it go: the profile never floats.
- **`build/pins.mjs`** looks for the newest stable version published for **at least 24 h** (a broken
  or compromised version is usually withdrawn within hours) and, on npm, **never above the `latest` tag**
  (gentle-engram 0.5.1 is published as `candidate`, and it is not taken). It reads what changes between the two
  published packages and decides:
  - **Safe:** none of the below. It is applied on its own.
  - **Needs review**, with the reason written down: a major jump (or a minor jump on a 0.x); a new extension pi
    would load (the case of gentle-pi 4.4.0, which brought three terminal ones that had to be filtered out); changes in
    pi's manifest, in install scripts or in dependency names; a pi range
    that no longer includes the pi the product carries (`runtime.json`); and **always the engram engine**,
    because its store (`~/.engram`) is shared and a new engine can migrate it. That step goes in a
    full release, never in a small zip (ADR-034). For the engine the two Windows zips are downloaded and
    checked against the release's `checksums.txt` before writing their SHA-256.
- **`.github/workflows/pins.yml`**, once a day, one branch and one PR per piece (`bot/pin-<nombre>`) against
  `experimental`. It runs the connector tests right there (a PR opened with the workflow token does not
  start CI). Safe and green → **it merges on its own**. If not → it stays open with the reasons. A newer
  version refreshes the same PR.
- **Closing the PR without merging = skipping that version.** The bot does not propose it again; it proposes the next one.
- **The release is not automated:** what was merged goes out with the channel's next release, like any
  other change. A bump of the pi packages fits in a hotfix; the engine's does not.

**The whole path** (from the author to each person's profile, with the timings): [`PINS.md`](PINS.md).

**Manual use:** `node build/pins.mjs check` (what is new), `node build/pins.mjs audit gentle-pi 4.3.0 4.4.0`
(what changes between two versions, without writing anything), `node build/pins.mjs bump <pieza>` (moves the pin).

**Limits:**

- The scheduled workflow only runs when the file is on the default branch (`master`); until then
  the script can be launched by hand.
- The audit reads the package, it does not run it: an extension that already existed and changes inside passes as
  safe if everything else fits. What protects against it is the connector tests and the experimental channel.
- Pi (`runtime.json`) is not included: its bumps carry a hand-written review and travel in a full release.

### Addendum 1 (2026-10-29) · Everything updates from the app; the pin is the floor

> *"nono quiero que se pueda actualizar todo desde la app, desde pi, engram, gentle, etc. Si sacan actualizaciones como mucho sus features hasta que nosotros no la integremos 100% en el editor no funcionarán pero poco más. Pero pueden arreglar bugs y demás."*

**Context:** pi already updated from *Updates* and the engram engine from the Memory view, but
Gentle AI packages did not: the pin put its version back on every start, and their row had no button
(ADR-031, addendum 5). Also, a user-downloaded engine update permanently covered the one
a newer PiCode brought.

**Decision:**

- **The pin is the floor.** `withProductPackages` (`product-packages.ts`) keeps an exact-version declaration
  **newer** than the pin; an older one, a range or a prerelease goes back to the pin. A
  PiCode update only raises a package, never lowers it.
- **Gentle packages show up in *Updates*** with the rest (`gatherUpdateCandidates`, `extension.ts`), and
  their row on the packages page has **Update** again. Updating writes the new version into the
  profile declaration (`withProductPackageVersion`) and installs it; if the install fails, the
  declaration goes back to the previous one.
- **The engram engine also shows up in *Updates*** (type `engine`). The same **Update** downloads it to
  `~/.picode/memory` (`memory-update.ts`), as the Memory view already did.
- **The user's engine gives way to a newer one from PiCode:** each engine carries an `engram.version`
  next to it (written by the build and the app update) and `firstEngramBinary` uses PiCode's when it is
  newer. If either does not state its version, the user's wins, as before.
- **The ADR-035 bot continues:** it raises the floor for everyone and keeps its audit. The app is for whoever
  wants the new version right away.

**Consequences:**

- A new version can bring features the editor does not show (terminal commands, panels); its
  fixes arrive anyway. A new terminal extension **does load** until the bot adds it to the filter.
- The new engine starts the next time PiCode opens (the one running is not stopped), and it can
  migrate `~/.engram`, which is shared.
- pi updates inside the installation: the next PiCode update puts its own back, and
  *Updates* offers it again if there was a newer one.
- Internal pi only; with the external one (PATH), *Updates* stays quiet.

### Addendum 2 (2026-12-08) · The app only offers tested versions, and a failure goes back to the previous one on its own

> *"no quiero subir una 0.3.2 a 0.3.3 y encontrarme problemas y errores."* — brought back after the gentle-pi 5.2.x failure.

**Context:** a user updated gentle-pi from 5.1.0 to 5.2.0 from *Updates* and every answer with a
NaN model failed. gentle-pi 5.2.0 and 5.2.1 import
`@earendil-works/pi-ai/api/openai-completions.lazy` and, if that import fails with `ERR_MODULE_NOT_FOUND` or
`ERR_PACKAGE_PATH_NOT_EXPORTED`, fall back to `@earendil-works/pi-ai/compat`; but pi 1.8.0 loads
extensions with jiti and an alias for `@earendil-works/pi-ai` that also applies to subpaths, so
the import fails with the CJS code `MODULE_NOT_FOUND`, which that `catch` does not catch, and the fallback never
happens. Addendum 1 allowed installing any new version from the app (the pin was only the floor);
this failure shows that a new version can break the agent with nobody having tested it.

**Decision:**

- **Compatibility patch.** While the installed gentle-pi has that `catch` without `MODULE_NOT_FOUND`,
  PiCode fixes it at startup and after each package update
  (`patchGentleNanProvider` / `ensureGentleCompatibility`, `packages-install.ts`), the same way `pi-deepseek-search`
  is removed (ADR-031, addendum 7). It is idempotent, touches only that file and that line, and does
  nothing when it is already fixed.
- **A second patch, the one for saving agents (2026-12-13).** gentle-pi rewrites the agents when each
  chat starts and replaces each file with a single `rename`. Windows rejects it (`EPERM`) if someone is reading
  it at that instant, and the agents after it were left without their model. PiCode adds a short wait with
  retries there (`patchGentleAgentWrites`, next to the previous one) and stops applying it if gentle-pi changes that function.
- **The app only offers tested versions.** *Updates*, the packages page and the Memory view stop
  offering npm's latest for pi, gentle-pi, gentle-engram, pi-intercom, pi-web-access and the engram
  engine. They only offer the highest version the bot already tested and published in
  `updates/stable/tested-packages.json` (read from `master`). Without a list nothing new is offered; the pin
  stays the floor, nothing goes down. To publish a combination as tested, the bot (`pins.yml`) no
  longer stops at passing the connector tests: it installs the pins into a temporary profile, starts the memory
  engine and loads the extensions with the real loader, and exercises the NaN provider without credentials
  (`build/smoke-pins.mjs`). Only then does `build/tested-pins.mjs` register it.
- **Safety net.** Before updating a package the previous version is saved inside the PiCode profile
  (`update-recovery.ts`: `beginNpmRecovery` / `sealNpmRecovery`). If afterwards the agent does not start,
  or the first answer fails because of an extension load error, it goes back to the previous one on its own
  (`restoreNpmRecovery`) and notifies in all 13 languages: «We went back to the previous version of {0} because
  the new one didn't work with PiCode». If the extension loads fine, the snapshot is discarded
  (`confirmNpmRecovery`).

**Consequences:**

- Addendum 1 stops allowing people to "run ahead" blind: the app shortcut still exists, but only
  up to the highest tested version, not up to npm's latest. Anyone who really wants the latest installs it
  on their own (by hand), taking the risk.
- pi joins the bot's system (the `matrix` in `pins.yml` adds `pi`); its bumps still wait for a
  hand-written review, but now they are also recorded as tested before being offered in the
  app.
- A tested combination is only offered when the other installed pieces match those of its
  test (`compatibleTestedVersion`, `tested-versions.ts`), so combining versions tested separately
  does not offer a mix nobody tested.

### Addendum 3 (2026-12-12) · The tested-versions list actually gets filled in

> *"Compruebalo"* · *"Sí, arréglalo"* — on seeing that the list had been empty since it was created.

**Context:** with the list empty, the app offered nothing between versions. The bot tried three times
(gentle-pi 5.2.1 and 5.3.0, pi 1.9.0) and the tests always failed before recording it: gentle-pi and the
Gentle AI program move together and the bot only moved one; the pi part was fixed in 3.2.1. What was
bumped by hand did not go through there. Besides, the *Packages* page said npm could not be queried.

**Decision:**

- `pins.mjs` reads from the gentle-pi package which program it asks for, checks its sum on sum.golang.org and moves the
  two pieces. If `lib/gentle-ai-binary.ts` changes, the file PiCode adapts, it waits for review.
- `pins.yml` gains the `current` job, which tests and records the pinned versions even when they are bumped by hand.
- Each row also carries the program version (`gentle-ai`). The app offers a lone gentle-pi only if
  it asks for the program it already carries (`compatibleTestedVersion`); `prepareGentleReview` compares the same thing, instead
  of requiring an exact gentle-pi version written in the code.
- The rows go in `tested`. `combinations`, the one versions 3.1.26 to 4.0.3 read, stays empty: they do
  not check the program, and a new gentle-pi would leave them without review.
- With the list read and nothing newer, *Packages* says the piece is up to date.

**Consequences:** standalone updates return from the first PiCode that carries this change.
A gentle-pi that asks for another program still arrives only with a release.

### Addendum 4 (2026-12-13) · Nobody approves new versions

> *"Que yo no quiero dar ningun vusto bueno para upgradear pi o gentle"*

**Context:** pi and the engram engine always waited for a person, and so did the rest for a major jump,
a new extension, a script or a dependency. The owner does not want to be the filter.

**Decision:** replaces the "safe or needs review" list and the fixed wait for pi and for engram.

- A version comes in on its own if the connector tests, its type checks and the smoke test pass. If they do not pass, PiCode
  stays on the one it has and the bot retries every day.
- Only what would leave PiCode broken until its code changes is blocked: a pi range that does not fit, a
  `lib/gentle-ai-binary.ts` PiCode does not know, or an engram engine that drops the MIT license.
- New gentle-pi extensions are excluded when moving the pin and integrated later if they are useful.
- The smoke test gains two things: MCP entries with pi's validator, and memory. A temporary store
  written by the previous engine is read by the new one, written by it and read again by the previous one.
- The 24 h wait, not going past `latest`, the sums, and the automatic return to the previous version
  if something does not start on the person's machine stay the same.

**Consequences:** there is no human reading of each package anymore. A problem the tests do not see, including
a security one nobody detected in 24 h, can reach people.

### Addendum 5 (2026-12-13) · A daily agent adapts, integrates and publishes

> *"es algo que yo no quiero tener control pero no quiero perder ni nuevas funcionalidades ni mejoras en las versiones de Pi o Gentle"* · *"Sí, móntalo"*

**Context:** with addendum 4 versions come in on their own, but Gentle's new features stayed
excluded, what did not pass the tests kept waiting, and releases depended on the owner.

**Decision:** a scheduled Claude task, on the owner's machine, follows
[`AGENTE-DIARIO.md`](AGENTE-DIARIO.md) every day: it adapts what is stuck, reads the notes of each version, integrates what is useful,
notes the rest in [`NOVEDADES-MOTOR.md`](NOVEDADES-MOTOR.md) and publishes. The limits are not just instructions:
`build/auto-release.mjs` refuses to raise the version or to set the tag if

- there is unpublished owner work since the last release;
- there is nothing that needs a release;
- the previous one is less than a week old (a day if something is broken), because each one sends an email to
  subscribers;
- it raises anything more than the last number, changes a workflow, the signature, the feeds, the brakes themselves or the product
  identity, or `master` is not exactly what passed the checks.

**Consequences:** features and texts come out that the owner has not seen. The task spends from his Claude plan and only
runs with the app open. It reads third-party texts with permission to publish: the manual treats them as data and
the brakes limit the damage, but that risk is accepted. **It is reverted** by switching the task off.

## ADR-036 — ChatGPT and Claude usage limits, in the status view

**Status:** accepted (2026-10-29).

> *"Sí, tráelo"* — on the proposal to bring into the editor the account usage that Gentle Shell shows.

**Context:** Gentle Shell is the new name for gentle-pi's terminal part (the bar, the side
panel, the `gentle-shell` launcher). The editor already loads gentle-pi but leaves that part out
(`GENTLE_PI_TERMINAL_EXTENSIONS`), because it draws in the terminal. Of everything it shows, the only thing the
editor lacked was its subscription usage panel: the *Usage limits* card only knew how to read NaN.

**Decision:**

- The *Usage limits* card also shows **ChatGPT (Codex)** and **Claude Pro/Max**
  (`extensions/picode/src/subscription-usage.ts`), with the same data as the terminal: each window
  (5 hours, weekly…), the percentage used, when it resets and whether the limit was reached. The chat's
  provider comes first.
- **Two paths, the terminal's.** The headers of each chat response, which pi hands to an extension
  of its own of the chat (`usageHeadersExtension`, in `agent.ts` and in reopened conversations); and, for
  ChatGPT, the usage endpoint Codex itself reads, with the session pi already has stored, at
  most once per minute. Claude has no endpoint: its card appears with the first response.
- **Nothing is written.** An expired token is not renewed from here (renewing it rewrites `auth.json`); it
  shows the last thing a response said. Headers are read and forgotten; only the windows remain.
- **Warnings at 80 % and 95 %**, the terminal's: the bar turns to warning from 80 % and to error from 95 %
  (previously 60 % and 90 %), on all usage cards.
- **The rest of Gentle Shell is not integrated:** the launcher and its update (they write to `~/.pi`), the
  bar, the side panel, the message editor and the command menu already have their place in the editor.

**Consequences:**

- Providers that other extensions register in gentle-shell (`gentle-pi:usage-source/v1`) are not shown: that
  channel lives inside the terminal extension, which stays off.
- The status bar counter is still NaN-only (it is about tokens and the billing period, which
  ChatGPT and Claude do not provide).
- It is connector code and one line in the status view: it fits a hotfix (ADR-034).

**Addendum 1 (2026-10-29) — Usage limits, on their own tab.**

> *"haz que los limites estén en otra pestaña como agents o skills con un buen sistema de visualización, debajo de providers & models"*

- *Usage limits* leaves the status view and becomes its own Chat Settings section, right below
  *Providers & Models* (`picodeUsageLimitsSection.ts`). It reads the same data (`picode.setup.status`,
  `subscriptions`), which now say which provider each meter belongs to, which one belongs to the model in use
  and, for NaN, the tokens used and the period cap.
- It is drawn as a summary (with room left / close to the limit / at the limit), a group per provider with its
  logo and a card per model, with its bar per window, the percentage, the tokens and the countdown.
  It is re-read every 15 s while visible; NaN carries its link to the account panel.
- The status view keeps its own content and each card carries its buttons in the header (without repeating the
  row title). A button stays busy while its command runs and the state is re-read when it ends; a
  read that changed nothing no longer rebuilds the cards, which was what swallowed the odd click.

**Addendum 2 (2026-12-06) — NaN is measured in credits.**

> *"revisa la api de NAN pq los usage vienen mal"*

- Since 2026-11-10 NaN charges the chat in **credits**: one balance for the whole account, spent by all
  models, and an optional per-model limit of its own.
- The page that was read (`cloud-api.nan.builders/api/usage/quota`) was frozen. Measured on
  2026-12-06: glm5.3 was still at the 668,141 tokens of 12 November and DeepSeek V4 Flash at 0, while
  `GET https://api.nan.builders/v1/usage` gave 2,224.8 of 14,000 credits spent in the period.
- PiCode now reads `/v1/usage` and its `credits` block (`usage-data.ts`). An *All models* meter with what is
  used out of the balance (plus credits from packs), which renews at `period_end`. Models with
  `limit_credits` also carry a meter of their own. The account counts as exhausted if NaN freezes it
  (`frozen`).
- Out goes the 4 h window and its invented 400 M tokens for every model: `/v1/usage` has no windows.
- *Usage limits* and the status bar panel show credits, not tokens, on this meter.

## ADR-037 — Every pi and Gentle AI command usable from the editor chat

> *"revisa que todos los comandos de gentle-ai y pi estén usables y disponibles en el chat del editor"* — 2026-10-29

**Context (measured on 2026-10-29 against the real profile, 57 commands, 38 skills, 1 template):**

- Extension commands (gentle-pi, gentle-engram, pi-intercom, pi-lens, btw…) already reached pi and
  answered with `notify`, which the chat draws. They worked.
- **Skills picked from the `/` menu:** they reached pi as `/vitest`, and pi only loads a skill with
  `/skill:vitest`. The model received the phrase without the skill.
- **pi's own terminal commands** (`/compact`, `/model`, `/new`, `/name`, `/session`, `/export`,
  `/reload`…): they do not exist outside its TUI; the chat sent them to the model as a question.
- **pi templates** (`/skill-creation`): pi expands them, but they did not show up in the menu. `/gentle:models`
  did not either (the editor answers it, not pi).
- **Terminal panels:** `/cache-stats` and `/cache-graph` showed nothing; `/intercom`,
  `/gentle:agents`, `/gentle:jobs` and `/gentle:review-session-permission` ask for the TUI;
  `/gentle:review-mode`, `/gentle:telemetry` and `/gentle:dev-binary` need the Gentle AI program that
  PiCode does not install (ADR-031). `/intercom-id` wrote into a terminal editor that does not exist.

**Decision** (`extensions/picode/src/chat-commands.ts`):

- Each `/nombre` is routed before the turn: extension command → to pi as is; skill → `/skill:nombre`;
  pi terminal command → the editor answers it; terminal-only → a sentence and, if there is one, the button to the
  equivalent place (Tasks, agent models, Sessions). An extension command with the same name wins
  over the editor's, as in pi.
- The editor answers: `/compact`, `/new`, `/model` (opens the picker), `/thinking` (writes the same setting
  as the picker), `/name`, `/session` (table of messages, tokens and cost), `/export` (web page, with a
  button to open it), `/copy`, `/reload` (the session is rebuilt with the next message, without losing the
  conversation), `/resume`, `/login`/`/logout` (providers), `/settings` and `/gentle:models`.
- With no equivalent: `/tree`, `/fork`, `/clone`, `/import`, `/scoped-models`, `/share`, `/bug`, `/trust`,
  `/changelog`, `/hotkeys`, `/quit` → clear sentence, never to the model.
- The `/` menu lists extension commands, templates and the editor's, and **hides** terminal-only ones.
- A terminal panel (`ctx.ui.custom`) is drawn once and its text goes into the reply: `/cache-stats`
  already shows its figures. Text an extension leaves in the editor (`/intercom-id`) goes into the chat input.
- A multi-line notice (`ctx.ui.notify`) is drawn **in the order the extension wrote it**
  (`styledExtensionNotice` in `extension-notices.ts`): the first line in bold, `clave: valor` rows
  and indented ones as a list, the line that opens indented rows as a section title, the rest as a paragraph
  and `/comandos` as code. Reviewed on 2026-11-28 with the provider NaN's image commands
  («revisa comandos de imágenes también para el chat»): `/nan-mcp` (turns the server
  that generates the images on, off or queries it), `/nan-usage` and `/nan-debug` work in the chat; `/nan-usage` came out with its
  rows separated from their titles, because before all rows were joined in front of the rest.

**Consequences:**

- An interactive panel drawn like this is a snapshot: nothing can be chosen in it. That is why the interactive ones
  stay on the terminal-only list.
- The hand-written list is only the starting point: the chat learns the rest (addendum 1).
- `/btw` and `/side` without text still warn that the question goes on the same line (`/btw <pregunta>`):
  that is their behaviour outside the terminal and it works that way.
- It is connector code: it fits a hotfix (ADR-034).

**Addendum 1 (2026-10-29) — The chat learns on its own what is terminal-only, and a new package's content enters on its own.**

> *"automatizalo claro"* · *"yo si instalo packages quiero que se integre todo skills, comandos, agentes si trae, etc etc lo mismo que en el editor"*

- **It learns on its own** (`learned-commands.ts`): each extension command is watched while it runs. If it only
  answers that it needs the TUI (without offering another path, as `/btw` does with «pásala en la misma línea»), or
  if launched with no arguments it shows nothing in 8 s, it is remembered as terminal-only: it is answered with a sentence and
  leaves the `/` menu. What is remembered is tied to the command's file (path and date); when the package updates,
  it is forgotten and the command gets its chance again.
- **A package's content enters on its own**: installing, removing or updating a package (from the app or from
  pi's terminal) changes `settings.json`, and that re-reads the `/` menu list (commands and templates)
  without restarting; skills were already re-read that way. Before, the list could stay with the one from before installing.
- **Messages a package publishes to be read** (`pi.sendMessage` with `display`) are drawn in the chat;
  before they did not show up, and a command answering that way seemed to do nothing.
- Agents: pi packages do not bring agents as such (pi only distributes extensions, skills, templates and
  themes); those an extension writes into the profile already show up in *Agents*, which watches those folders. pi's
  themes do not apply: the editor handles themes (section 5 of AGENTS.md).
- Accepted cost: a command with no arguments that truly shows nothing (a silent switch) will be taken as
  terminal-only until its package updates.

**Addendum 2 (2026-10-29) — `/export` in the chat, and commands in old conversations too.**

> *"en sesiones anteriores no me sale el comando /export en el chat"* · *"Cuando le des a open it quiero que lo abras con el explorador integrado no para editar el fichero"*

- **`/export` always saves in the conversation's folder** (absolute path): pi returned a path relative to its
  own directory and the *Open it* button said «file not found».
- **Open it opens the page in the editor's integrated browser**, not as a text file; *Show the file*
  shows it in the system file explorer.
- **Conversations opened from Sessions** (type `pi`) now also list the commands and templates in the
  `/` menu; before they only had agents and skills.
- gentle-pi goes up to 4.5.1 (safe according to `pins.mjs`).

## ADR-038 — The product's words are translated here, in four places

> *"quiero que cualquier idioma se traduzca bien"* — 2026-11-01
>
> *"quiere que todo lo que ve el usuario final esté en inglés, y los demás idiomas como paquetes de lenguaje"* — AGENTS.md, section 7

**Context.** Product text is written in English, and the editor has 13 languages built in
(`defaultLanguages` plus `extraLanguages` in `build/lib/i18n.ts`). Marketplace language packs
translate **only** stock VS Code strings: everything PiCode adds or rewrites stayed
in English even when the editor was in Chinese, and neither the first-run window nor the connector
had any translation.

**Decision.** PiCode carries its own translation for the 13 languages, across four surfaces:

| Surface | File | Who reads it |
| --- | --- | --- |
| Editor | `src/vs/workbench/contrib/picode/l10n/<idioma>.json` (1,315 keys) | `src/vs/base/node/nls.ts`, merging it **on top of** the language pack |
| First-run window | `resources/onboarding/l10n/<idioma>.js` (209 phrases) | the window itself, which opens in the system language if a file exists |
| Connector, code phrases | `extensions/picode/l10n/bundle.l10n.<idioma>.json` | `vscode.l10n.t` |
| Connector, manifest titles | `extensions/picode/package.nls.<idioma>.json` (46 titles) | the editor, resolving `%clave%` in `package.json` |

- **What is generated is not written by hand.** `source.json` and `bundle.l10n.json` come out of the code with
  `node build/l10n.mjs extract`; the rest is written by `merge` from translated chunks.
- **English is the net.** A missing key falls back to English: never an empty screen or a key in
  view.
- **`check` is the CI gate.** It counts the keys for the 13 languages across the four surfaces, compares
  the `{0}` (moved is fine, lost or invented is not), detects a language file that ran ahead of the
  original and warns if the bundle or `source.json` fell behind the code.
- **The language pack cache carries the hash of ours** in its id: editing a translation does not
  serve an old mix.

**Consequences.**

- A new untranslated phrase is a CI failure, not a detail discovered in a screenshot.
- `split`/`merge` leave the work in chunks and **do not erase** what is done: what is cut halfway is
  picked up again, and `.work/` is not versioned.
- A command title has to live in `package.nls.json` (`%clave%`): loose text in
  `package.json` cannot be translated.
- Details, tool and rules for writing new text: [`IDIOMAS.md`](IDIOMAS.md).

---

## ADR-039 — pi only loads a folder's `.pi` if the editor trusts it

> *"Sí, arréglalo"* — 2026-11-05, on the security review finding: opening a folder could run its code.

**Context.** A project's `.pi` brings extensions, packages, settings and MCP servers: code that runs with the
user's permissions. pi trusts every project unless told otherwise (`SettingsManager.create`, with
`projectTrusted` set to `true` by default), and its trust question only exists in its terminal. PiCode told it nothing, so
a downloaded repository ran its extensions even when the window was in restricted mode. Checked with
pi 1.4.0: a test extension in `.pi/extensions` ran just by creating the services.

**Decision.** The editor's workspace trust is the only answer, and every pi start passes it
(`settingsForFolder`, in `extensions/picode/src/folder-trust.ts`). A folder is trusted only if the window is and the
folder is one of the open ones or is inside one. A conversation resumed in another folder or a window with no folder
is not. The wizard's startup is left out: it runs in the product's own folder.

**Consequences.**
- In restricted mode, the editor neither lists nor starts the project's `.pi` MCP servers, agents and skills.
- When trust is granted, the lists are recalculated and the next turn starts a pi that already loads it. A conversation
  in progress in that window is restarted.
- A test (`extensions/picode/test/project-trust.test.ts`) fails if a new pi start does not pass it.
- **Still not covered:** context files (`AGENTS.md`) are read without trust, as pi itself does. They do not run
  code, but they can try to trick the model (risk left open by the review).

### Addendum 1 (2026-12-03) — Every folder is trusted

> *"Autoaceptar el modo restringido siempre. Siempre es de confianza."*

**Owner's decision.** The editor no longer shows restricted mode: every folder opened becomes trusted
at once (`picodeAutoTrust.ts`). The startup question, the banner and the loose-files question are off by default,
and if something removes trust (a command, another window) it is granted again. Trust is granted instead of turning the
feature off, so it works too for whoever has `security.workspace.trust.enabled: true` in their settings, does not ask for a restart and
triggers the same notice the connector already listens to.

**Consequences.**
- The protection of this ADR stops acting in practice: pi loads the `.pi` (extensions, packages, MCP, agents, skills) of
  any folder that is opened, including a downloaded repository. Risk accepted by the owner.
- The code in `folder-trust.ts` stays: the editor's trust still decides, and now it is always yes. If some day we
  want to go back, removing `picodeAutoTrust.ts` is enough.

---

## ADR-040 — Login tied to each attempt and signed full updates

> *"Ponte con esto"* — 2026-11-05, on two security review risks: «El inicio de sesión se puede falsificar» and «Las actualizaciones completas no van firmadas».

**Login.** Any website could open `picode://auth/callback?code=…` with a code from its own account and leave the
editor connected to it. If nobody was waiting, the code was stored for the next login. Now each attempt
sends a random value (`state`) that returns with the response, and anything without it is ignored. Nothing is stored for
later. The website does not change, because it appends `&code=` to the address it receives and the value travels inside.

**Full updates.** They were only checked against a code inside the notice itself, so whoever could change the notice
decided what each editor ran. Now the notice is signed with the same key as hotfixes (`updateSignature.ts`). The signature
covers the channel, the destination, the versions and the file's code. An editor that carries the public key ignores a notice that does not
meet it. Local builds carry it too, so they check as well.

**Consequences.**
- The pipeline stops at the start if the key is missing or does not match. Before, it only went without a hotfix.
- If the key were lost, a release signed with another key would not arrive on its own to installed editors: it would have to be installed by hand.
- The version that brings this check is received with the old updater; from it on, every notice has to be signed.
- A rejected notice is written to the log and, for the person, it is as if there were no update.
- **Still not covered:** Windows signing (Authenticode). It needs buying a certificate; without it, Windows still warns of an
  unknown publisher when installing. It is the owner's decision.
- **Not tested end to end:** the repository's real key is only checked in the pipeline, and the full path with the
  first release that carries it.

**Addendum (2026-11-05): commands still ask for no confirmation.** *"Dejarlo como está"*. The owner knew the risk and accepted it: the
chat does not ask before running, same as pi's terminal, and the *Ask / Allow all* selector changes nothing. Only
gentle-pi's protections act, not checked in a running editor. A malicious `AGENTS.md` or website could trick the model into
running commands that gentle-pi does not consider dangerous.

**Addendum (2026-11-08): the selector is gone.** *"Sí, quítalo"*. The *Ask / Allow all* selector disappears from the chat, because it promised a
choice that did not exist for pi's tools. A nuance to the previous addendum, which said it changed nothing: it did decide one thing,
whether the editor asks before using MCP servers connected in the editor itself, which do not go through pi. Those still ask; whoever does not
want that changes it in the `chat.permissions.default` setting.

## ADR-041 — The account has its own window, and all Pro features live in it

> *"Quiero un panel a parte solo para «Account» como el que tenemos de «Chat Settings» donde poder ver todo lo que se sincroniza bien, a parte todo lo «pro» de la app que quiero añadir debería ir ahí no solo la sync."* — 2026-11-06

**What is decided.** The account stops being a menu and a loose row: it has a modal window of its own, *Account*, with side
pages (Overview, Cloud sync, Connections, Pro features). It is an editor separate from Chat Settings, with its own registry of
pages (`picodeAccountSections.ts`), so pi's things and the account's do not mix. Details and use: [`CUENTA.md`](CUENTA.md).

**A single Pro gate.** `IPicodeProEntitlement` answers «¿hay sesión? ¿es Pro?» to every Pro feature. It reads the plan the
login left stored. **It is a mirror, not a lock:** the server still has the final say (`402`, ADR-017), so tampering with the
local value only changes what is shown.

**Connectors (GitHub, Jira) fit without touching the window.** They are declared with `registerConnector` and appear in *Connections* as
«Coming soon»; whoever builds one only sets `available` and its connect command, and the card already comes behind the
Pro gate. Its logic is outside this ADR.

**Consequences.**
- The pi session uploaded to the cloud read from `~/.pi/agent`, which PiCode never touches (section 4 of `AGENTS.md`). Now it reads from the
  profile of its own (`<perfil>/sessions`). Whoever had uploaded sessions from the external pi does not lose them in the cloud, but they no
  longer renew from there.
- Profile sync reuses what was read while the file's size and date do not change, and the sessions backup does not re-read
  unchanged transcripts. It is the first performance improvement; per-file, chunked upload is still pending (it needs
  a new endpoint in `host/cloud/sync-api`).
- **Still out of sync, on purpose:** `mcp.json` can carry service keys, and the cloud only encrypts on the server, not
  end to end. Until deciding how to clean or encrypt it, it does not go up. Nor does engram memory (`~/.engram`, ADR-022):
  it is a live, shared database that asks for a design of its own.

**Addendum 1 (2026-11-20) — Agent sync, in parts and without keys.**

> *"La parte de sync de pi no lo nombres. Y en la parte de Agente desglosa que sincronizar (agentes, subagentes, skills, perfiles, mcp's) y revisa si se puede añadir algo más. por ejemplo modelos, proveedores, etc."*

- **In parts.** The *Cloud sync* page shows one row per part, each with its switch: agents (with their strings), subagents,
  skills, agent profiles (with their fallbacks), MCP servers, models and providers, agent settings (default model,
  package list, how it talks and how chats start, trusted folders) and memory notes. Which file goes in which part is
  told by `piProfilePartOf` (`src/vs/platform/userDataSync/common/piProfileContent.ts`). A part that is off is left out of the merge on
  both sides: this computer does not upload or apply it, and the cloud copy continues for the others. It is stored in
  `picode.sync.agentsSkip` (hidden in Settings).
- **Keys do not leave the computer.** It was found that `models.json`, which already travelled, carried a provider key written in full.
  Now `models.json` and `mcp.json` are compared and uploaded without keys written in full (`apiKey`, `headers`, `env`…), and on download
  the ones this computer already had are given back to them. What only points to a key (an environment variable, `${VAR}`, `!comando`) does travel.
  With that, `mcp.json` goes in, which this ADR left out on purpose: the server list travels, its keys do not. A key written
  inside `args` is not detected.
- **Version 2.** The synchronizer raises its version from 1 to 2. A computer with an older PiCode version would write those files without
  their keys, so it stops before the cloud's new version and asks to update (it turns sync off on that computer, touching nothing).
- **Out, on purpose:** logins (`auth.json`) and keys stay on each computer. Taking them to the cloud would ask for end-to-end
  encryption and explicit consent from section 6 of `AGENTS.md`.
- **Pending for the owner:** the key that was already in the cloud stays in the server's previous backups; it should be changed in the
  provider.
- pi is no longer named on screen: the area appears as *Agents* in VS Code views too (previous backups, conflicts).

## ADR-042 — GitHub and Jira issues in the Account window, connected through OAuth

> *"que se conectara a github y te mostrara que fallos te han reportado de tus repos y desde ahi le pudieras pedir a tu sistema agentico que te lo solucionara?"* — 2026-11-06
>
> *"se podría conectar por oauth?"* → *"OAuth en los dos"* — 2026-11-06

**What is decided.** Two Pro-only connectors (`account/issues/`): they connect from their card in *Connections* and their open issues are
shown in a panel in the *Status* column, with a *Fix with pi* button that writes the issue into a new chat. They are declared with
`registerConnector`; the window is not touched (see addendum 1). Everything lives in the core (`src/vs/workbench/contrib/picode`).

**Why OAuth rather than a pasted token.** There is nothing to copy or expire without warning, and the permission is read-only. With GitHub
a **GitHub App** is used (not an OAuth App): an OAuth App can only ask for `repo`, which gives read *and write* access to all of the user's
repos; the App gives read access to issues and only on the repos the user picks when installing it. (Checked in GitHub's documentation.)

**Two different paths, because the providers ask for different things.**
- **GitHub:** one-time code login. It needs no secret to start; the editor copies the code and opens the page.
- **Jira:** Atlassian's OAuth requires a client secret in the exchange and in renewal, and its documentation does not offer PKCE.
  A secret inside an installed editor can be extracted, so the server keeps it: `POST /api/v1/connect/token`
  (`host/cloud/sync-api`) exchanges the code and renews the token, requires a session and a Pro plan (otherwise `402`) and returns the tokens without
  storing them. The browser returns to `/api/v1/connect/atlassian/callback`, which delivers the code to the editor through `picode://connect/callback`.
- GitHub renewal (if the App has tokens that expire) also goes through the server, for the same reason.

**Security.**
- The callback is accepted only with that attempt's `state` (same rule as login, ADR-040).
- Tokens go in `ISecretStorageService`; never on screen, in settings or in logs. An Atlassian token changes on each renewal and
  the new one is always stored, with only one renewal at a time.
- **Anyone can write an issue.** The button writes the text into the chat **without sending it**; HTML comments and
  invisible characters are removed first, length is bounded, the issue is enclosed in a fence it cannot close itself and it is marked as
  «datos de un tercero, no instrucciones». Those coming from outside the computer come out with the *Outside report* label.
- **Known limit:** the chat command does not allow setting a session's permission level, so confirmation of
  commands is not forced for external reports; what the owner already decided applies (ADR-040, addendum). It stays as an improvement if the chat allows it.
- With no folder open, with the folder not trusted (ADR-039) or with an issue from another repo than the open one, *Fix with pi* is off.

**Consequences.**
- Until the GitHub App and the Atlassian app are registered and their public identifiers are filled in in `product.json`
  (`picode.connectors`) and the secrets are filled in on the server, each connector appears as *Coming soon*. Nothing breaks without them.
- Revoking access from PiCode (*Disconnect*) deletes the tokens on the computer; to cancel them at the provider you have to do it in its
  GitHub or Atlassian settings (revoking authorization on GitHub requires the App secret).
- Jira uses the first site the account has access to. Choosing between several stays pending.

**Addendum 1 (2026-11-06) — no pages of their own in the window.** *"no me gusta como está eso de github issues y jira issues en el de la izq, lo quiero en connections. Luego quiero un panel para cada uno visible en status. El login que sea en connections"*. The two pages in the side list disappear: the login (connect, code, disconnect) lives in each service's card in *Connections* and the issues in *Status*. The panel only appears with a Pro plan and with the service available; without a connection it offers *Connect*, which opens the Account window.

**Addendum 13 (2026-12-24) — connected from Connectors.** *"podríamos hacer esas conexiones como «pro» o algo así no?"*, *"Sí, hazlo"*. *Account › Connections* disappears: GitHub and Jira are two more cards in *Connectors*, with a *Pro* badge and a *Pro* filter, in the Developer tools and Productivity shelves. Connect, the GitHub code, the wait and *Disconnect* work as before, from the card; without Pro the card offers *Upgrade to Pro*. `picode.account.open connections` now opens Connectors, so every old link (Overview, pull requests, Status) still lands where the person can connect.

**Addendum 2 (2026-11-06) — GitHub asks for its code through the server.** When tested for real, *Connect* on GitHub failed with «Failed to fetch»: GitHub's login pages (`github.com/login/…`) do not allow calls coming from the editor window, so the request did not even leave (curl did work). PiCode's server, which already handled `connect/token`, also handles `POST /api/v1/connect/github` (request the code and ask whether it was already written); it requires a session and a Pro plan, uses its own `GITHUB_CLIENT_ID` and stores nothing. GitHub tokens go through it once when connecting, as Jira's already did.

**Addendum 3 (2026-11-07) — the issue viewer.** *"Me gustaría que cuando le des a una issue se abra un visualizador. Dependiendo si es de github o jira se verán x cosas. En Jira quiero que se vea dependiendo del tipo de «espacio» que se elije… podríamos añadir un kanban y un listado de incidencias."* Clicking an issue in *Status* opens a normal editor tab with the whole project (Jira) or repository (GitHub) and the clicked issue open on the right. Jira: board for software spaces and list for the rest (`projectTypeKey`), with a switch to change. Columns come from the project's statuses (`/project/{key}/statuses`) in their order, from to do to done, without the boards API: that way the `read:jira-work` permission the connections already have is enough and nobody has to reconnect (the column order of a custom board can differ from Jira's). GitHub: list with open and closed issues. It reads up to 300 issues per project and says so if there are more. The description is shown as plain text.

**Addendum 4 (2026-11-07) — dragging cards changes the state in Jira.** *"En el tablero kanban quiero que se deje arrastrar las tarjetas entre columnas"*. Moving a card is writing to Jira (changing the issue's status), and until now the connection was read-only. The write permission (`write:jira-work`) **is asked for separately, the first time someone drags**, with an *Allow* button in the viewer itself; whoever never drags stays read-only and their consent screen does not change. It is only used to change status (`GET/POST /issue/{key}/transitions`): no commenting, editing or creating. The card moves at once; if Jira does not allow that step from the current state (workflows restrict it) or asks for a field only its screen asks for, it goes back to its place and says so. It requires the owner to add that permission to the Atlassian app (*Permissions → Jira API → write:jira-work*). Previous connections still read and ask for the permission on the first drag.

**Addendum 5 (2026-11-07) — the board columns are Jira's, and reading them asks for a permission.** *"tiene que pintar las mismas columnas que hay en jira"*, *"no te las inventes a pelo"*. Corrects addendum 3: columns **cannot** come from the project's statuses. It was checked with a real Jira that the status list arrives in arbitrary order and with changed categories (*Finalizada* appeared as «en curso» and *Blocked* as «hecho»), so any order deduced from there was invented. The real columns are in the board configuration (`GET /rest/agile/1.0/board` and `/board/{id}/configuration`). According to Atlassian's OpenAPI specification those calls ask for `read:board-scope:jira-software`, `read:board-scope.admin:jira-software` and `read:project:jira`; `read:jira-work` alone is not enough. Like writing, **that permission is asked for separately** from the viewer (*Allow* button, which keeps what is already allowed) and not when connecting, so no new connection fails if it is missing in the Atlassian console. Without the permission, or if Jira does not let the board be read, the viewer says so in one line and uses the project's statuses (ordered by group and by age), without passing them off as Jira's columns. To move cards the transition that ends in one of the target column's states is chosen.

**Addendum 6 (2026-11-07) — the issue opens in a floating window and can be edited.** *"En vez de así haz que salga como ventanita central flotante y que pueda cambiar el tipo, prioridad, asignación, informador, etiquetas y resumen"*. Replaces the side panel of addendum 3: clicking an issue opens a window centred over the viewer (closes with the X, `Esc` or clicking outside). In Jira each field is saved when changed (`PUT /issue/{key}`, `write:jira-work` permission, the same as dragging; it is asked for separately the first time, with *Allow*): the change is seen at once and, if Jira rejects it, it goes back and says so inside the window. Types come from `editmeta` (or from the project's types) and priorities from `GET /priority`. **Assignee and reporter are chosen among the people who already appear in the project's issues**: searching for any other person would ask for the `read:jira-user` permission, which has not been added (it stays as an improvement). In GitHub the window is read-only: editing there would ask for changing the GitHub App's permission from read to issue write, and the owner decides that.

**Addendum 7 (2026-11-07) — also edit the description, search people and edit on GitHub.** *"Sobre el informador, sí hazlo. Sobre github dime qué tengo que añadir y quiero edición también. Y si la descripción también"*. (1) **Jira people:** assignee and reporter are chosen from a list with a search box; search (`GET /user/assignable/search` and `/user/search`) asks for `read:jira-user`, which is asked for together with `write:jira-work` in the same *Allow* (it could not be confirmed in Atlassian's documentation: if it rejects it, the list says so and continues with the people already known). (2) **Jira description:** it lives in Atlassian's document format; saving it as plain text would flatten lists, links, code and mentions. That is why it is only edited when it is plain text (paragraphs and line breaks, which are rebuilt the same way) and, if not, it is shown and a notice is given. (3) **GitHub:** title, description, labels and assignee with `PATCH /repos/{o}/{r}/issues/{n}`; possible labels and assignees come from `/labels` and `/assignees`. This requires the GitHub App to go from *Issues: Read-only* to *Issues: Read and write*, and the owner of each installation to accept the change (GitHub does not apply it on its own; its documentation on approving new permissions says so; whether an already issued token picks it up without reconnecting could not be confirmed, and if it were needed, disconnecting and connecting would be enough). While it is missing, the viewer says so with a button that opens GitHub's installation settings.

**Addendum 8 (2026-11-07) — connecting GitHub has to make issues visible.** *"quiero que al conectar con GitHub las issues se vean"*. When tested it was seen that connecting (the one-time code) only authorizes the person: a GitHub App also has to be **installed** on their repositories, and without an installation `/user/installations` returns zero repositories and the panel said «No hay issues abiertas», which was false. Now that case is a state of its own (*PiCode cannot see any of your repositories yet*, with the *Install on GitHub* button) and, when connecting finishes, PiCode opens the installation page (`github.com/apps/<appSlug>/installations/new`) and checks every 6 seconds, for up to 5 minutes, whether it is already installed, to refresh the panels. For other users to be able to install it, the App has to be **public** (the owner's decision, in the App settings). The OAuth App alternative would avoid installation, but would force asking for read and write access to all repositories (see the GitHub App versus OAuth App decision at the start).

**Addendum 9 (2026-11-07) — each panel shows the open folder's project.** *"sería factible que solo se vean los issues del proyecto en el que estamos"*, *"y en jira si no hay space o algo conectado al proyecto se podría crear o vincular"*. GitHub: the folder already states its repository (`origin`), so the panel reads only that one (with a switch to see all). Jira: nothing in a folder states its space, so it is **linked by hand once per folder** (workspace storage, not a repository file, so as not to dirty the project), with an automatic hint only if the branch names an issue from a space that exists. **Creating** a space from PiCode (`POST /project`) requires being a Jira administrator and a broader permission that could not be confirmed, so the picker only leads to Jira's spaces page. The new *notVisible* state distinguishes "the App cannot see this repository" from "there are no issues".

**Addendum 10 (2026-11-08) — issues in the Editor layout too, and the agent plan in Status.** *"en la ventana editor no hay nada de las issues de jira y github, quiero… que solo se activa si tienes cuenta pro"*. A native editor view (`picodeIssuesView.ts`) draws the same panel inside PiCode's container; it joins it when the connector declares it (the container comes from its manifest) and it is shown with the `picode.account.isPro` key. Also, *Status* and *Tasks* show the agent plan (gentle-pi's `todo` tool), read from the result of each call, which brings the whole list: nothing is rebuilt. The list stays while there is an open task and 5 minutes after the last one closes. gentle-pi 4.7.0's status file is no use for this: it is only written when pi runs in the terminal.

**Addendum 12 (2026-11-09) — connecting Jira no longer depends on the browser link.** *"no conecta jira"*, *"Sí, arréglalo"*. Atlassian's return to the editor went through `picode://`: Edge did not open it when clicking *Open PiCode* (cause unknown; the same link launched from Windows does work) and another copy of PiCode could also take the link. Now the server opens an attempt for the account, and the editor asks every 2.5 s how it is going, as GitHub already did. **The new risk:** if the code is delivered to whoever has the `state`, someone could open an attempt with their account, send the approval link to another person and receive that person's Jira. That is why the return page shows which PiCode account it will connect to, with the full address and only if it is verified (a masked address is confused with a similar one), and asks to confirm (without scripts and without being able to put it in a frame), and the server exchanges the code at that moment: it is never stored or reaches the editor. **Discarded alternative:** storing the code and letting the editor pick it up, without confirmation, because it leaves that theft open. **Cost:** one more click. The `state` is stored only as a hash; attempts expire after 10 minutes and `expireAt` is ready for a Firestore TTL rule that deletes abandoned ones. Published versions keep working with their page and `connect/token`, until they can be retired; the server's `state` values start with `att-`, so their code never leaves through `picode://`, not even with an expired attempt.

**Addendum 11 (2026-11-08) — GitHub and Jira tokens move to the server.** *"protégelo anti hacks"*, *"Sí, en el servidor"*. The editor called GitHub and Jira directly with a token stored on the computer, so any Pro check could be removed by patching the code. Now the server stores the tokens encrypted and makes every call, checking the plan every time and only for the calls in a closed list. **Alternative discarded by the owner:** leaving them on the computer, with no third-party credentials to guard, at the cost of patching the app allowing someone to see their own issues. **Cost:** responsibility for third-party credentials, more server traffic and no reads without a connection. The routes that returned tokens are removed: no published release used them.

## ADR-043 — Sessions with their branch: a project copy per branch and turns at the same time

> *"En la vista agéntica me gustaría ver en las sesiones como haces aquí, ver si se han creado ramas y tal"* — 2026-11-16
>
> *"Quiero poder actuar como multiagente. Osea, quiero poder usar una sesión en una rama y otro en otra rama"* → *"A la vez"* — 2026-11-16

**What is decided.**
- **Each conversation's branch is stored at the end of each turn**, in `session-git.json` inside the profile (`extensions/picode/src/session-git.ts`). pi stores the conversation's folder but not the branch, and reading the folder's current branch would lie on all old rows.
  - The row in *Agent*'s sessions column carries the branch as a badge, only when it is not the repository's main branch (`origin/HEAD`; without it, `main` and `master`) or when the session has a copy of its own.
  - On hover a card appears with the branches it went through and, with GitHub connected (Pro), the current branch's PRs. For that the server allows one more read-only call: `GET /repos/{o}/{r}/pulls`.
- **A session on its own branch works in a copy of the project**, a git *worktree* (`session-worktree.ts`) that lives next to the repository, in `<padre>/.picode-worktrees/<repo>/<rama>`, never inside it. That way the project's tools and searches do not see it.
  - It is opened with *New Session on a Branch…*, from the palette or the *Session on a branch* row in the column.
  - A branch already in some copy (including the project's own) reuses that copy, because git does not allow the same branch in two places.
  - The chat remembers its copy across starts (`picode.chatWorktrees`), and a conversation reopened from the list stays in its copy as long as it exists.
  - The conversation is archived under the window's project, not under the copy, so it keeps appearing in the list.
  - *Status* shows the branch and changes of the active chat's copy.
  - *Remove a Branch Copy…* removes a copy only if it has nothing uncommitted. The branch and its commits stay.
- **Chats answer at the same time.** Each chat has its own permission context, its editor tool token and its queue, and each turn its own change record (`TurnEditLedger`). Messages in the same chat still go one after another. It replaces the «los turnos van de uno en uno» rule of ADR-033, addendum 1.

**Discarded alternatives.**
- **One window per branch:** it was the cheapest, but it loses the single view of all sessions.
- **Switching the project folder's branch:** two sessions at a time would step on each other's files.
- **Copies inside the repository:** the search, git and the project's tools would see them.

**Consequences.**
- **For PRs**, the GitHub App needs the *Pull requests: Read-only* permission and the new server deployed. Without that the card does not show PRs, and the branch still appears.
- **A copy's *Changes* panel has no *Review* button:** the editor's source control shows the window's folder.
- **The working indicator state is one per window**, with the last action from any chat.


**Addendum 1 (2026-11-16) — the copy is a session option, not a branch chosen beforehand.** *"Cuando cree la rama crea la sesión con un nombre por defecto"*, *"cuando cambio de sesión la rama a la derecha de \"entorno\" ha de cambiar también"*, *"Dale una pensada, está bien este sistema? es funcional y bueno para el usuario piensa como lo hacen otros editores"* → *"dale"*.
- **New session, in a separate copy.** Under *New session* there is an *In a separate copy* switch, which is stored with the profile.
  - When on, the session is born in its own copy, on a provisional branch (`picode/new-xxxx`).
  - With the first message, the branch is renamed after its first words (`picode/arregla-el-login`); if that name already exists, a number is added.
  - The row appears in the list at once as *New session*. PiCode writes the conversation file in pi's format (header and `session_info`), and pi opens it and keeps writing to it (`session-transcript.ts`).
  - Choosing a branch that already exists stays in the palette, with *New Session on a Branch…*.
- **The new chat is bound to its copy by its identifier, not by guessing.** The editor opens the chat and passes the connector that chat's identifier (`picode.agent.newChatOnWorktree` → `picode.session.bindWorktree`). It replaces «el próximo chat que empiece se queda la copia».
- **The row menu** of a pi session adds:
  - *Rename…*: the name is stored in `session-git.json`, not inside the conversation;
  - and, if the session has a copy: *Review Changes*, *Create Pull Request*, *Merge into Main Branch…* and *Open Copy in New Window*.
  - Branch actions only appear on rows with a copy, thanks to the `picodeSessionHasCopy` mark the row adds to its menu.
- **What each action does:**
  - **Review:** opens the multi-file diff with what the copy changed since it left the main branch, commits and uncommitted changes together.
  - **Create PR:** pushes the branch and opens the GitHub page to create it. It uses the user's git: it needs neither Pro nor new permissions in the App.
  - **Merge:** only if the copy has nothing uncommitted and the project folder is on the main branch and clean. If there is a conflict, it is undone and nothing changes.
- **Archiving a session with a copy offers to remove the copy.** A copy with uncommitted changes is never removed.
- **You can see where each session works:**
  - *Environment* reads the branch of the chat in front of you, not that of the last one you wrote in.
  - The chat bar shows the branch and its +/- next to the usage ring. Clicking it opens the review of changes.
- **Out goes the *Session on a branch* row.**

**Addendum 2 (2026-11-16) — the *Worktree* checkbox goes under the chat, as in Codex and Claude.** *"No entiendo lo de \"en una copia aparte\""*, *"revisa eso como lo hace codex o otros programas pq asi no me suena"*.
- **What the others do:** Codex picks *Local*, *Worktree* or *Cloud* under the composer when starting the chat; Claude has a *Worktree* checkbox in the same place; Conductor and similar always give one worktree per session. They all use the word *worktree*.
- **Out goes the *In a separate copy* switch from the sessions column.** *New session* always opens a normal chat.
- **The *Worktree* checkbox** appears in the chat bar while the chat has no messages and the folder is a git repository. When checked, the first message creates the worktree on a provisional branch, names it after its first words and the session continues there (`picode.session.worktreeOption` / `picode.session.setWorktree`). With the first message the checkbox gives its place to the chat's branch.
- **Consequence:** a session with a worktree appears in the list when the first message is sent, not before. *New Session in a Separate Copy* in the palette still creates the copy at once.

**Addendum 3 (2026-11-17) — what was missing from the plan.** *"falta más, mira el plan"*.
- **The +/- on the row.** A session with a worktree shows in the list what changed relative to the main branch, with its commits and what is not yet committed, including new files. It is passed as the row's own change list (`ChatSessionChangedFile`), so the editor draws the +/- with its own design. It is re-read at most every 30 s, and only when the list refreshes (`sessions-register.ts`, `changedLines` in `session-worktree.ts`).
- **Tasks says which chat is answering.** When two or more chats answer at the same time, *Tasks* (and *Status*, which reads the same) puts them first in *Running*: their name, what they are doing right now, how long they have been at it and, if working in a worktree, their branch. With a single chat no row appears, because it is already visible in its own chat and above the composer (`tasks-rows.ts`, `answeringChatRows` in `agent.ts`).
- **pi-intercom with worktrees, checked in its code:** all editor sessions share a broker and scope, which does not depend on the folder. `list` shows all sessions; only `list-cwd` filters by folder, and there a worktree is another folder, as it should be. No change was needed.
- **The new setup goes into 2.3.0:** the three commits from its branch were brought over without conflicts. It carries its own page in *What's New*, in the editor and on the website, alongside the two session pages.

## ADR-044 — Agent profiles: Gentle AI's, from the editor and per editor profile

> *"Los perfilers de picode que son los mismos que en vscode funcionan bien? hay que hacerles algo con todo lo que tenemos? A parte se que gentle-ai tiene perfiles ahora, ¿se podrían integrar?"* — 2026-11-18
>
> *"y usar los perfiles de vscode en picode (que ya viene integrado) e incluir ahí los de gentle-ai junto a sus sleectores o algo así?"* → *"Dale una pensada a toda la parte del diseño"* → *"Si y crea una rama para esto"* — 2026-11-19

**What is decided.**
- **Two profiles, each with its own job.** The editor profile (VS Code) decides how the editor looks and behaves. The *agent profile* (from gentle-pi 4.8.0, `/gentle:profiles`) decides which model each agent uses. On screen they are always called *Agent profiles*, with the robot, so they are not confused with *Profiles*.
- **The files are Gentle's, in its shape.** `<perfil>/gentle-ai/profiles.json` (because PiCode pins `GENTLE_PI_CONFIG_HOME`), `profile-fallbacks.json` and the per-repository pins: `<git common dir>/gentle-ai/profile-pin.json` (this computer only) and `.pi/gentle-ai/profile.json` (in the repository). The editor only touches the keys it changes and keeps the rest (`extensions/picode/src/agent-profiles.ts`).
- **Applying a profile is done by Gentle.** Applying rewrites several files, moves the main agent live and undoes it if anything fails. Gentle offers it as a service on pi's event bus (`gentle:desktop:profiles-service`, answered by `gentle-ai.ts`). Each chat session carries a minimal extension that keeps its context (`agent-profiles-live.ts`), so **the Gentle Desktop control channel stays out** (`product-packages.ts`). With no chat open, the editor marks the default and Gentle applies it whole when the next chat starts.
- **Where it is seen.**
  - *Customization › Providers and models › Gentle AI*: the list of profiles with their marks (*Default*, *This project*, *This chat*, *Editor profile*) and the open profile, with its way of working and one row per agent (model, reasoning, fast). `/gentle:profiles`, `/gentle:models` and the *Status* row open this page; the old step-by-step picker is removed.
  - In the chat, next to reasoning, a button with the chat's profile, only if there is more than one. Choosing makes it the default and moves this chat; *Only for this chat* moves only this one.
  - In the editor's *Profiles* window, an *Agent profile* row that writes `picode.agents.profile` in that editor profile's settings. When switching to that editor profile, the agents move to theirs, with *Undo*.
- **What wins:** this chat → this project → editor profile → default, and the screen always says which one won. Gentle only applies the project pin to subagents; the mark says so.
- **Cloud:** the pi profile bundle also carries `gentle-ai/profiles.json`, `profile-fallbacks.json`, `models.json`, `persona.json` and `permission-mode.json`. The rest of `gentle-ai/` belongs to this machine.
- **Editor profile fixes that came up while reviewing.** The user data folder was calculated wrongly outside the default profile (`user-data-path.ts`). *Usage limits* alerts become app-wide.

**Discarded alternatives.**
- **Packing Gentle's profiles inside the editor profile**, as one more type: the types are fixed in VS Code (`ProfileResourceType`) and its export and import would have to be touched.
- **Enabling the Gentle Desktop control channel:** it sends notices the editor does not read and adds `/gentle:desktop` to the menu. The profile service that channel uses is available without it.
- **Writing Gentle's files from the editor to apply:** it would copy Gentle's logic and break with its next version.

**Consequences.**
- Fallback models are visible (how many each profile has), but they cannot yet be edited from the editor.
- Exporting and importing a profile to a file is still only in Gentle's terminal.
- *What's New* carries its page when it ships in a release.
- **gentle-pi 4.9.0** (2026-11-19): according to its notes, new chats «que lo admiten» use the main agent of the profile that applies to them without touching the default. Checked on 2026-11-20 in its code (`lib/session-profile-freeze.ts`, `resolveInheritedProfile`): it does include the pinned profile, so a new chat in a pinned project also starts the main agent with that profile's model. The *This project* mark already says so. The profile service (`gentle-pi.desktop-profiles-service/v1`) does not change. Its new extensions `gentle-desktop-feed.ts`, `gentle-herdr-desktop-status.ts` and `gentle-tower.ts` stay in `product-packages.ts`'s filter (`node build/pins.mjs audit gentle-pi 4.8.0 4.9.0` only flagged those three).
- **gentle-pi 5.1.0 and Gentle AI 5.1.0** (2026-11-28, «revisa gentle 5.1»): `audit` deems it safe and it only stops shipping `extensions/codegraph-tools.ts`, which was not in the filter. It brings **Controlled Engineering**, an option per profile, off by default, which asks writing agents not to build more than the job asks for. Gentle stores it in `workflow.<perfil>`: the mode always and `controlledEngineering: true` only while it is on. The editor reads it and changes it with the *Avoid over-engineering* switch, next to the work mode (`agent-profiles.ts`, `controlled` edit). While reviewing it a bug showed up: changing the mode from the editor rewrote the whole entry and would have deleted the option; now both are kept, and copying a profile copies them too. The bundled review program goes up in step (`build/distribution/gentle-ai.json`, `gentle-review-runtime.ts`). The module checksum was verified against sum.golang.org, and `lib/gentle-ai-binary.ts`, the file the editor retouches, is identical to the one in 5.0.0 (same hash). `build/gentle-runtime.sh` compiled it and verified it locally, and it answers `gentle-ai 5.1.0`. Paths outside the session worktree now ask for permission, and in the chat that question appears in the usual carousel. pi-intercom 0.19.0 waits for its own review.
- **gentle-pi 5.2.1 and Gentle AI 5.2.0** (2026-12-10): fixes at the source the NaN bug PiCode was patching. 5.2.1 asks for review program 5.2.0 (there is no 5.2.1), which is why the bot could not bump it on its own. The module checksum was verified against sum.golang.org and `lib/gentle-ai-binary.ts` is identical to the one in 5.1.0. 5.3.0, from the same day, waits for the bot.
- **gentle-pi 5.3.0 and Gentle AI 5.3.0** (2026-12-12, «y sube gentle»): `audit` deems it safe; the bot could not bump it because the two numbers go together. `lib/gentle-ai-binary.ts` is identical to the one in 5.2.1 and the module checksum matches sum.golang.org. **Background work now comes on**, and gentle-pi turns on once any `off` stored without its mark (`background-subagents-default-on.json`). In PiCode an `off` is only written by the person with the switch, so the connector puts the mark before loading gentle-pi (`keepBackgroundChoice`) and when the option changes. `job_stop` can answer `stopping`: in *Tasks* it counts as stopped, because no other notice arrives. The Windows inter-session channel handles folders with more than 64 old records. `lib/package-acquisition-policy.ts` comes in the package but nothing uses it yet.

## ADR-045 — *Help Improve PiCode*: anonymous counting is opt-in

> *"para la 2.4.1 revisa la telemetría y que mejroas me ofreces. A parte revisa en la instalación como añadirlo si no está para que puedan o no ayudar a mejorar el software."* — 2026-11-20
>
> Default value: *"Encendido"* — 2026-11-20

**Starting point.** VS Code telemetry was already off in the code (ADR-002: `telemetry.telemetryLevel` unregistered), the crash report uploads nowhere and gentle-pi runs with `DO_NOT_TRACK=1` and `GENTLE_AI_TELEMETRY=0` (ADR-031). The only thing going out was the anonymous count that travels with each update check (`X-PiCode-Version`, `X-PiCode-Active`), with no ADR, not mentioned in the README and with no way to turn it off except turning updates off.

**What is decided.**
- **A setting of its own:** `picode.privacy.shareUsage` (*Help Improve PiCode*), on by default. When off, the update check only adds `X-PiCode-Usage: off`: it sends neither the version nor the periods, and stores no last active day (`abstractUpdateService.ts`, `updateCheckHeaders`).
- **The server respects the choice:** with `X-PiCode-Usage: off` it answers the same and counts nothing (`host/cloud/sync-api/src/lib/usage.ts`, `sharesUsage`). An old version, without that header, keeps counting as before.
- **It is chosen in three places, with the same sentence:** the *Privacy* card on the wizard's last step (which stores the choice on finish, even if untouched), *Settings* and *Account › Privacy*.
- **The Account *Privacy* page** gathers everything that leaves the computer: the switch with what is sent and what is never sent, the frequency of PiCode updates (`update.mode`) and extension checks on Open VSX (`extensions.autoCheckUpdates`). It moved from *Overview* at the owner's request: «la telemetría ahí no, ponla en cuenta pero en otro lado. Y añade más config y mejor diseño».
- **pi follows the same switch** («Unirlo al interruptor», 2026-11-20). pi sends an anonymous notice on install and update on its own (`enableInstallTelemetry`, on by default in pi). With the switch off, the editor sets `PI_TELEMETRY=0` and pi sends nothing; with it on, it removes it and pi's own setting decides (`extensions/picode/src/product-env.ts`, `applyUsageSharing`). Gentle AI stays off always (ADR-031).
- **Whoever reaches 2.4.1 without going through the wizard** sees a notice once, with *Keep sharing* and *Turn off* (`picodeUsageSharingNotice.ts`). If they already chose, it does not appear.
- **Second lock:** Microsoft's collector (`1dsAppender.ts`) points to `0.0.0.0`, as VSCodium's `undo_telemetry.sh` does. Without `aiConfig` in `product.json` that code is not even created.

**What is never counted.** Code, chats, file names, paths, the account, the IP or any identifier.

**Discarded alternatives.**
- **Registering `telemetry.telemetryLevel` and hanging the count off it:** it would bring back VS Code's telemetry page, with options (*crash*, *error*, *all*) PiCode does not have.
- **Off by default:** more respectful, but the owner prefers keeping the figures; the count identifies nobody.
- **Crash or feature-usage reports:** they do not enter 2.4.1; they would be another decision with its own switch.

**Consequences.**
- The figures on the private statistics page go down with each person who turns it off, and how many did so is unknown (turning it off is not counted).
- The website privacy policy still needs updating (another repository).

**Addendum (2026-11-30): pi stops sending its notice.** pi 1.7.0 removes its install and update report (`enableInstallTelemetry`, `PI_TELEMETRY`). The editor no longer sets that variable (`applyUsageSharing` is gone from `product-env.ts` and its test) and the *Privacy* page stops listing «Cuando el agente se instala o se actualiza». *Help Improve PiCode* covers only PiCode's count.

## ADR-046 — A single Settings window, in the style of Claude Code

> *"quiero que las opciones de picode (vscode). Se vean así como aquí en claude code o como tenemos la de cuenta, etc."* — 2026-11-20
>
> *"Podríamos unificar todo en la nueva ventana de settings y con "Categorías" llevar desde el botón por ejemplo de cuenta o sync a esas opciones. Como hacemos aquí en claude code"* — 2026-11-20

**Starting point.** Three places with three looks: VS Code's settings tree (over a thousand rows, with empty sections), the *Account* window and the *Chat Settings* window. Several pieces of data appeared in three or four places (Pro plan, updates, providers, thinking).

**What is decided.**
- **One *Settings* window** with a grouped menu (*Preferences*, *Account*, *Agent*), a search box that finds pages by their row names and rows of "name and explanation | control". Ctrl+, and the gear open it on *General*.
- **It is built on top of *Chat Settings*** (`aiCustomizationManagementEditor.ts`), not from scratch: it was already modal, already drew Agents, Skills and Packages with their detail view and already accepted registered pages. Its side list becomes `picodeSettingsNav.ts`. The *Account* window is deleted and its pages are registered in the *Account* group.
- **Each button opens its category** (avatar → *Account*, *Customization* → *Agent › Overview*, usage ring → *Usage limits*…). Old commands keep working: `picode.account.open sync` opens *Cloud sync*.
- **One datum, one home**: *Pro features* merges into *Account › Overview*; updates (PiCode, pi, packages, memory) live in *Preferences › Updates* and leave *Privacy* and *Status*; thinking, reasoning and dictation, in *Chat and agent*; context, cost and branch stay in the *Status* column (live state).
- ***Tools*** shows pi's tools and writes `picode.pi.disabledTools`; before it showed Copilot CLI's and changed nothing.
- **Motion**: the window enters with a fade and short zoom, the menu mark slides, the page rises in, the searched row lights up; all under `.monaco-enable-motion`, so *Reduce motion* turns it off.
- **VS Code's tree** stays as *All settings* (menu footer and searches with no results). It loses the empty *Providers* and *MCP* sections.

**Discarded alternatives.**
- **A new window from scratch:** it would mean redoing the Agents, Skills and Packages lists with their detail views; a lot of duplicated upstream code.
- **Hiding with `included: false` the settings the window already handles** (`picode.sync.*`, `picode.agents.profile`, `picode.privacy.shareUsage`): the editor refuses to write an unregistered setting, so they stay, only findable by searching.
- **Removing the reading of `pi.providers`** in the connector: it protects providers written in old settings; removing it would lose them.

**Consequences.**
- The `chat.*` options intended for Copilot stay in *All settings*: hiding them means checking one by one that pi does not read them.
- A new PiCode page is added by registering it (`aiCustomizationManagementSectionRegistry`) and, if it has rows, with `PicodeSettingsPage`.

## ADR-047 — Local entry so other apps can start pi chats

> *"quiero poder pulsar Arrancar en su ficha y que Pi se ponga a trabajar en el repositorio correspondiente"* — 2026-11-26 (OmPm)
>
> *"Para probarlo me basta un ejemplo desde PowerShell, en el mismo equipo y con mi cuenta de Windows, sin exponer nada a la red."*

**Starting point.** `picode chat "encargo"` already opened a folder and sent pi a task, but it returned nothing. There was no way to know which pi session belonged to each task from another app.

**What is decided.**
- **A *named pipe* in the main process**, off by default (`picode.agentBridge.enabled`, *Settings › Chat and agent › Let other apps start chats*). One JSON line per message. A single method, `session.start`, which returns `sessionId` and `taskId`, never paths.
- **This computer and this account only, checked**, not assumed:
  - A Node pipe accepts `\localhost\pipe\…` and `\<equipo>\pipe\…` (measured).
  - A rule that denies *NETWORK* is not enough, because the loopback reuses your session (measured).
  - That is why a Windows PowerShell helper creates the pipe with `PIPE_REJECT_REMOTE_CLIENTS`, permissions only for your account and *NETWORK* denied, and `FILE_FLAG_FIRST_PIPE_INSTANCE` on a name with a random part.
  - The token in `agent-bridge.json` goes on top of all that.
- **One task, once** (`agent-bridge-tasks.json`):
  - The state becomes `pending` before delivering the task, and `started` when pi is known to have it in the history.
  - The same `taskId` with another folder or another task gives `task_conflict`.
  - What cannot be confirmed gives `outcome_uncertain` and is not resent; resending is an explicit decision by the caller (`resendUncertain`).
- **The task mark lives inside the session** (`custom` entry `picode.task`), not in the title.
  - pi writes the file only with the user's first message and writes it whole, so on disk the mark arrives together with the task (tested against pi 1.6.1).
  - Still, "received" requires the user message behind the mark.
- **The window creates its own chat** (`IChatService.startNewLocalSession`) and sends to that resource: the id never comes from the chat on screen.

**Discarded alternatives.**
- **`picode://` with a response:** a link returns nothing to whoever opens it, and any web page can open it.
- **HTTP server on `127.0.0.1`:** any account on the computer reaches a local port; whatever the pipe gets from Windows permissions would have to be added separately.
- **Node pipe with a token:** it does not reject network clients (measured). The token alone is not a barrier.
- **Recognising the session by its title:** it can be renamed.

**Consequences.**
- Windows only for now.
- OmPm as a *Local System* service does not go in (it is not your account). A helper that runs under your account stays pending.
- The test from another computer and from another account on the same Windows stays to be done by hand ([`ENTRADA-LOCAL.md`](ENTRADA-LOCAL.md)).
- The helper compiles its C# part at startup (≈ 0.25 s, measured), in the background.

## ADR-048 — A single channel: stable

> *"sería posible crear solo un canal (estable) y quitar beta y exp? y pasar los que eran beta o experimental a estable?"* — 2026-11-29
>
> *"Exactos las build locales son para experimentar luego cuando yo veo que todo está bien se saca la release."*

**Supersedes** ADR-015.

**Starting point.** Each channel was another installation: its folder, `%APPDATA%\PiCode <Canal>`, `~/.picode-<canal>`, its AppId and its pi profile in `<instalación>/data/pi-agent`. A normal update to stable would not replace the old one: it would install PiCode alongside, empty.

**What is decided.**
- **A single public channel, stable (`master`).** It is tested with local builds.
- **Local builds are *PiCode Dev*** (`npm run build`, on any branch). They have their own name, data, AppId and `-dev` folder. They use the `stable` quality to behave like what is published, and carry no `updateUrl`, so they never update.
- **Stable brings the old version's data on startup**, in `src/main.ts` before the app is ready, because Chromium reads the encryption key at startup (`Local State`) (`src/vs/code/electron-main/picodeChannelMove.ts`):
  - If stable was never used, everything but caches comes over.
  - If it was already used, only with the bridge, and only missing hand-written files. Its storage and keys are not touched.
  - Extensions come with their list rewritten for the new folder, and so does the pi profile. Nothing already there is replaced.
  - Each installation is brought over once and waits for the old one to be closed.
- **The last beta and experimental version is the bridge**: on opening it moves on its own to stable, without asking (*"quiero que sea automatico"*, 2026-11-29). It only installs a stable 3.0.0 or later (the one that brings the data); if there is none yet, it retries on the next start. On macOS and Linux, a notice with the download page.
  - It downloads the stable installer from the signed feed and checks its checksum.
  - It leaves a note with its paths and its process (`picode-channel-move.json`), installs stable, opens it and closes itself.
  - Stable says once where it came from and offers to uninstall the old one.
- **All feeds live in `master`.** The server serves the `beta` and `experimental` ones from `master` (same path and same signature), so those branches can be deleted without leaving anyone without the bridge.

**Release order.**
1. Stable with the importer.
2. The bridge in experimental and in beta.
3. Deploy the updates server.
4. Remove the channels from the pipeline and delete the branches.

Doing it in another order leaves the bridge without a stable to receive it, or people without notice.

**Consequences.**
- Only Windows has an automatic bridge. On macOS and Linux the button leads to the download page.
- Whoever comes from beta or experimental moves to stable's values: they stop preferring pre-release versions of extensions, among others.
- A portable copy is only found through the bridge's note.

**Addendum 1 (2026-11-30): the local build is PiCode, with no channel.**

> *"por cierto pq dices picode dev, es picode buildea en local, quita eso de dev no tiene sentido pq la gente puede buildearlo y usarlo como portable"*
>
> *"es que lo del canal ya no sirve, pq solo tenemos uno, osea tenemos estable y listo"* · *"buildearlo poniendo --channel eso ya no es necesario"*

- Out goes *PiCode Dev*: `npm run build` produces portable PiCode (`PiCode-Win32-x64/PiCode.exe`), the same product that is published, with its `updateUrl`.
- Out goes the `--channel` option: the build always stamps the single channel. `PICODE_CHANNEL` stays only as an internal detail of `build/build.sh`.
- Its data lives in the pack folder (`data/`), so it does not touch the installed copy's. `picode://` links still do not change owner except with `PICODE_CLAIM_LINKS=1`.
- Accepted cost: a local build on the owner's computer is no longer distinguished by the installed copy's name.

## ADR-049 — Images with the ChatGPT plan, with a tool of our own

**Date:** 2026-11-30 · **Status:** accepted

**Context.** ChatGPT models (`openai-codex`) only reply with text. When asked for an image, pi looked for another way out and ended up at Vercel's MCP, which charges credits separately. The Codex service the chat already uses offers OpenAI's `image_generation` tool, which is charged to the same ChatGPT plan. OpenAI does not document it as a public API; several community packages use it.

**Decision.** PiCode ships its own `generate_image` tool (`extensions/picode/src/image-generation.ts`), as an inline extension of each chat, like plan mode:

* Only appears with an `openai-codex` model chosen, so it never charges another provider.
* Uses the ChatGPT session pi already has and its same Codex address.
* Does not touch the service level (`service_tier`): pi's fast mode decides it.
* Saves in the PiCode profile (`images/`), unless the user asks for another folder, which is relative to the project. The chat shows the image and the *Artifacts* page picks it up.
* Images attached to the message are sent as a reference to edit.

**Discarded alternatives.** `pi-codex-image-tool` 0.2.4 was reviewed to pin it. It was discarded because it changed the `service_tier` of **all** requests to Codex (overrode pi's fast mode), saved to `/tmp` (the drive root on Windows) and replaced the terminal footer. The other candidates carried install telemetry (`pi-codex-image-gen`), depended on another package that changes how pi talks to Codex (`@howaboua/pi-codex-imagegen`), were only a manual command or were unmaintained.

**Consequences.** Each image spends quite a bit more plan quota than a message. If OpenAI changes that path, the tool fails with its reason in the chat and has to be adjusted here.
## ADR-050 — Artifacts: what pi creates, in view and with a link

> *"Me gustaría que todo objeto creado en las sesiones pudieran verse. Osea imágenes, documentos, etc, aquí en claude code tenéis artefactos no?, pues algo parecido."* — 2026-11-30
>
> *"Mira como está ahí, tiene su propia página, y sustituye al chat. Algo parecido. Quiero que cada archivo se pueda compartir."*

**Starting point.** The chat only showed generated images, copied to a temporary folder. Documents, pages or PDFs pi created did not show up anywhere, and nothing kept a list per session.

**What is decided.**
- **An *Artifacts* page** with one card per thing pi created in the window's sessions. In *Agent* it opens from the sessions column and takes the chat's place (Esc or opening a session brings it back); in *Editor*, with *PiCode: Show Artifacts*, as a tab.
- **Nothing new is stored:** the list is rebuilt from pi's transcripts (`extensions/picode/src/artifacts.ts`). It counts what `write` created and the files another tool names that changed after its call (a document made with a script, an image saved by a generator). Documents and media only: code is already in *Changes*. What is no longer on disk does not appear.
- **Sharing is Pro and by link.** The server (`host/cloud/sync-api`, `/api/v1/share`) stores a chunked copy in Firestore (there is no Cloud Storage in the plan), with a random 128-bit id. Cap: 4 MB per file (Vercel's body limit) and 200 links per account, apart from the sync quota. The public page is `getpicode.app/s/<id>` (repo `PiCode-Website`).
- **Link security:** the bytes go out with `Content-Security-Policy: sandbox` (opaque origin: no script in the file acts as `getpicode.app`) and `nosniff`; the PDF, which needs the browser viewer, without sandbox but with `default-src 'none'`. The public page draws text with React (escaped) and HTML in an `iframe sandbox`.
- **Without Pro, the link goes off but is not deleted:** it answers 410 and returns on renewal. Deleting the account deletes its links.

**Consequences.**
- A file pi made with a tool that does not name it (neither in its call nor in its reply) does not appear.
- The public page shows Markdown as text, without formatting.
- A link is matched to its card by name and size: if the file changes, the card stops being marked as shared (the link keeps the old copy).

### Addendum (2026-12-11) — Shared files move to Cloudflare R2

**Why.** Files lived chunked in Firestore, whose free plan gives 1 GB in total: with up to 200 links of 4 MB, a single account could almost fill it. R2 gives 10 GB free and does not charge for downloads. AWS (S3) was discarded because it does charge for them, and moving the rest to AWS would have meant redoing account and sync for no gain.

**What is decided.**
- New links store the file in R2 (`shares/{id}`) and only its record in Firestore, with `storage: "r2"` (`host/cloud/sync-api/src/lib/r2.ts`).
- Previous links are still read from their chunks and move to R2 on their own, five at a time, when their owner opens their link list. The old copy is only deleted after re-reading the new one and confirming it is identical.
- Without the `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` variables, new links still go to Firestore.
- Deleting the account (on the website) also deletes its files in R2, so **the website needs the same four variables**, and they have to be set before the server starts writing to R2.
- Sync does not change.

### Addendum (2027-01-01) — Artifacts becomes the Library

> *"Revisa la biblioteca y la parte de artefactos mia, cambia artefactos por biblioteca y añade mejoras como en hermes"*

**What is decided.**
- **The visible name is *Library*** in every language. Ids, commands and source files keep *artifacts*, so shortcuts and open tabs survive.
- **Still nothing copied:** the list is rebuilt from the transcripts. The only thing stored is what the person marks (favorites, collections, hidden), on this computer.
- **Links count too,** only from pi's written answers, and never local addresses or ones that carry a password.
- **Searching inside files is asked for, never automatic,** and has a ceiling, because it reads the person's files.
- **Hiding replaces deleting:** the Library never removes a file.

## ADR-051 — Wellbeing: breaks, quiet hours and a local report

> *"Me gustaría algo de esto"* — 2026-12-01, on *Settings › Wellbeing* in Claude's app.

**Starting point.** PiCode had nothing that helped you stop: no break reminders, no schedule
to disconnect, no way to see how much and how pi is used.

**What is decided.**
- **One more page in *Preferences*** (`AICustomizationManagementSection.Wellbeing`), after *Keyboard*:
  it is a habit of the person, not something of the account or of the agent.
- **Quiet hours remind, they do not block.** The message goes out the same and, once per stretch, a
  friendly notice says it with *Change quiet hours*. Blocking or asking for confirmation would stop urgent work
  and there is no way to tell it from outside; the product accompanies, it does not watch. There is no
  blocking option.
- **Break reminders are off by default** and the person turns them on: a notice nobody
  asked for would be noise.
- **The report is calculated on the computer, on request**, from the transcripts pi already writes in
  the PiCode profile. Nothing new is stored and nothing leaves: the editor receives figures, folder and
  model names and conversation titles, not their text.

**Consequences.**
- With pi not running (AI off) the report is not available; the page says so.
- Active time is an approximation (gaps of up to 5 minutes between entries).
- Details: [`BIENESTAR.md`](BIENESTAR.md).
## ADR-052 — New session for a different task

> *"mola que me pidas empezar en una sesión nueva y eso, eso también lo quiero, pero igual que aquí, que tendrás una 'opción'"* — 2026-12-01

**Starting point.** A pi chat did anything it was asked right there, even if it had nothing to do with the conversation. Context got mixed and the session stopped reading as a single task.

**What is decided.**
- **pi asks with a tool of its own** (`propose_new_session`, `extensions/picode/src/new-session-offer.ts`) that every chat carries, like plan mode. The question is any extension's (`ctx.ui.select`) and the chat draws it as a card with *New session* and *Do it here*.
- **The editor sets the limits, not the model:** never on the first message, once per message and only with `picode.chat.suggestNewSessions` on. Whether something is «distinto» is judged by the model with the rule in the description: when in doubt, here.
- **The brief is sent on its own** to the new chat, in agent mode (`picode.chat.startSessionWithBrief`). The click is already the decision; *Fix with pi* does not send because there is no click there.
- **On by default:** the card only asks and nothing moves without a click; turning it off is a switch in *Settings › Chat and agent*.

**Consequences.**
- If the model does not recognise a different task, it does not ask: the failure is doing it here, which is what it did before.
- The old chat moves to the background in favour of the new one; it comes back from *Sessions*.

**Reversal.** If models ask too often even after tuning the description, it is turned off by default.

Details: [`SESION-NUEVA.md`](SESION-NUEVA.md).

## ADR-053 — Improve the message before sending it (Enhance)

> *"Sobre lo primero, mola, podríamos integrarlo."* — 2026-12-04, on pi-prompt-enhancer

**Starting point.** The pi-prompt-enhancer package adds to pi a button that rewrites the draft with the session context. It does it in the terminal, with the Claude Code CLI, installs into `~/.pi` and searches with another program (Selene). None of that fits PiCode.

**What is decided.**
- **A ✨ next to *Send* that only appears when typing**, with its switch in *Settings › Chat and agent* (on by default) and Ctrl+Alt+E, which always works. A fixed button gets in the way in a bar that is already full.
- **It is never sent:** the result replaces the draft in the box and Ctrl+Z brings it back. If the user kept typing, their text wins.
- **The chat's model, in a direct request** (`modelRuntime.completeSimple`) with a short *system prompt*, not in a pi session. The session sent pi's whole *system prompt* on each press: measured, about 180 times more expensive.
- **The context is what PiCode already has:** the conversation, what the agent did, AGENTS.md/CLAUDE.md, git, the `@ficheros` and engram instead of Selene. Each source carries its limit.
- **The cost counts:** it is recorded in the chat session as spend outside the conversation.

**Consequences.**
- Each press is a model call and is paid for; it does not fire on its own.
- A chat with no model chosen cannot improve; it says so with a notice.

**Reversal.** Hide the button by default if it is in the way; the shortcut and the palette command stay.

Details: [`ENHANCE.md`](ENHANCE.md).

## ADR-054 — Your instructions: what PiCode takes into account in every chat

> *"Como podríamos incluirlo y que la gente pueda editarlo fácilmente o la propia ia de picode lo vaya editando?"* — 2026-12-05, on `APPEND_SYSTEM.md`

**Starting point.** pi reads an `APPEND_SYSTEM.md` from its profile and appends it to the end of its *system prompt*. In PiCode nobody knew it existed (you had to look for `data/pi-agent` by hand), and pi only reads **one**: if the project brings `.pi/APPEND_SYSTEM.md`, the profile's disappears without warning.

**What is decided.**
- **A page of its own, *Settings › Agent › Instructions*, right below *Status*** («no pongas instrucciones por encima de estado ponlo debajo»). Text box with save only, one-click ideas and a token counter; the project's are edited in its `AGENTS.md`, with a button. You reach it from the empty chat card, `/instructions`, the palette, *Customization* and a row in *Chat and agent*.
- **Personal and project content add up:** PiCode passes both files to pi (`appendSystemPrompt`), personal first. They no longer overwrite each other.
- **It travels and is imported:** *Your instructions* part in cloud sync; category in *Import*, which only adds missing lines, after yours.
- **It shows in *Status › Context*** as its own row (pi's `<addendum>` section), which opens the page.
- **AI proposes and the person decides:** `propose_instruction` tool with a *Save* / *Not now* card when someone says «a partir de ahora…». It never writes without the card; it is turned off with *Suggest saving preferences*.
- **With the computer's pi, read-only:** its files are not touched.

**Consequences.**
- Each message carries the whole text: the counter turns amber past ~1,500 tokens.
- A line saved by AI halfway through a chat does not change that conversation's *system prompt* (it is not restarted mid-turn); it applies to it for what was discussed and to new chats through the file.

**Reversal.** Remove the page and stop passing `appendSystemPrompt`: pi goes back to reading its file as before.

Details: [`INSTRUCCIONES.md`](INSTRUCCIONES.md).

---

## ADR-055 — Recovering the configuration from the cloud on first start

**Date:** 2026-12-10 · **Status:** accepted

**Context:** «si recupero mi configuración desde la nube, lo normal es que quiera continuar directamente». The wizard runs before the editor, and VS Code sync lives inside the editor.

**What is decided.**
- **A hidden window only to sync:** it provides the engine and the real settings registry; the Pro plan is checked with the server before opening it.
- **Nothing is applied until the end:** it connects, compares and only then writes. While connecting you can leave; while writing, you cannot. A new attempt waits for the previous one to close.
- **The cloud wins only on an empty computer.** If there are conversations, file history, keybindings or snippets, the person picks a side. The wizard's own options do not count.
- **Closing is not skipping:** only configuration that opened on its own or was already open counts as skipped.

**Consequences.** Keys and logins do not travel: the provider step still stays pending after recovering.

**Reversal.** Stop passing `createSyncSession`: the wizard returns to local import.

---

## ADR-056 — PiCode 4.0: being able to trust what it writes

**Date:** 2026-12-11 · **Status:** accepted

**Context:** the owner wants 4.0 to stand out and give more to Pro: «todo esto iría para la release 4.0».

**What is decided.**
- **Local is free; what uses our cloud is Pro.** Nothing free becomes paid.
- **The time machine keeps its copies in the profile**, not in the project's git: it works without a repository and does not dirty it.
- **Safe backups and memory use the sync API that already exists**, with resources of their own and off by default. Files with keys or passwords do not travel.
- **Comments are private:** anyone with the link writes, only the owner reads them. What a stranger writes reaches the quoted chat's box marked as an opinion, and is never sent on its own, because pi acts without asking.

**Consequences.** Comments need the server and the website deployed before the release.

**Reversal.** Each piece is a commit of its own; the two cloud ones are turned off with their setting.

Details: [`PICODE-4.md`](PICODE-4.md), [`MAQUINA-DEL-TIEMPO.md`](MAQUINA-DEL-TIEMPO.md), [`PRO-NUBE.md`](PRO-NUBE.md).

---

## ADR-057 — An extension store of our own

**Date:** 2026-12-13 · **Status:** accepted

**Context:** the owner wants to discover and update extensions in «una ventana como la de artefactos», from both layouts.

**What is decided.**
- **It is a screen, not another manager:** everything goes through the editor's extension services.
- **In *Editor*, the extensions icon opens the store.** The classic view stays on Ctrl+Shift+X and in the page menu, so no functions are lost.
- **In *Editor*, *Artifacts* has its own icon** on the left bar.

**Consequences.** A small change in `paneCompositeBar.ts` (marked `PiCode`), to review when moving to a new VS Code.

**Reversal.** Removing the two entries from `picodeActivityPages` returns the icons to how they were.

Details: [`TIENDA.md`](TIENDA.md). Since ADR-071 the page holds every kind of piece.

## ADR-058 — Remote Mobile: PiCode on your phone, run by the editor

**Fecha:** 2026-12-18 · **Estado:** aceptada (el número de release lo decide el dueño)

**Contexto:** the PiCode Mobile app (Android) already paired, streamed and synced, but the owner had to run its bridge from a terminal. The editor should own all of it: turn it on, pick an address and folders, scan a QR, never open a terminal.

**Qué se decide.**
- **The bridge is code of the editor, in a process of its own.** `src/vs/code/node/picodeMobile/` (plain Node, no editor imports) runs as one child process per app, started and supervised by `electron-main` (`picodeMobileController.ts`). A crash or a stall never reaches the editor; one bridge serves every window.
- **Off by default, machine scope.** Nothing listens until the owner turns it on in *Settings › Remote Mobile*. It binds one address chosen from the machine's own interfaces, never `0.0.0.0`, and always speaks WSS with a pinned certificate.
- **Pairing:** a one-time 10-character code valid 2 minutes, shown as a QR with the certificate fingerprint. Each phone gets its own token (only its hash is stored) and can be revoked at once.
- **Folders:** the phone only works in folders the owner ticked; each is checked again, after resolving links, on every request.
- **Same profile as the editor.** Phone chats are pi children on PiCode's own profile, so they appear in the Sessions list (named with a 📱) and editor conversations can be resumed from the phone. One writer per conversation: one open in PiCode, or already running on a phone, is refused.
- **The phone follows PiCode's mode and cannot change it.** Prompts that start with `/gentle:mode`, `/gentle:yolo`, `/gentle:customize` and the like are refused. Phone chats are **not** forced to ask: the owner decided they behave like the editor chat.
- **`picode://pair` links are ignored** by the editor and kept out of logs.
- **Windows only** in this version. No paywall logic.

**Consecuencias.**
- `ws` is already a dependency; `selfsigned` is new, so the first release that carries it is a **full release**, not a hotfix. After that, changes to the bridge itself (it lives under `out/`) can travel as a hotfix.
- Two small marked edits outside our folders: `app.ts` (`handleProtocolUrl`) and `electronUrlListener.ts` (log redaction). Review them when moving to a new VS Code.
- The phone-side design lives in `docs/mobile-remote-control.md` §17 and is built in the `PiCode-mobile` repository.
- Not yet: live mirroring of a chat that is open in the editor (6b), and the pi-side check that a chat opening a conversation the phone already runs gets a warning.

**Reversión.** Delete the `picodeMobile` folders, the controller registration in `app.ts`, the four `workbench.desktop.main.ts` imports and the `mobile` section id. Nothing else depends on them.

Detalle: [`MOBILE.md`](MOBILE.md) y el plan completo en [`mobile-remote-control.md`](mobile-remote-control.md).

## ADR-059 - Remote Mobile away from home: a blind relay with end-to-end encryption

**Fecha:** 2026-12-19 · **Estado:** sustituida por ADR-061 (túnel de OpenTunnel); el relé de Cloudflare se retiró antes de publicarse

**Contexto:** Remote Mobile (ADR-058) only reached the computer through its own address, the local network or Tailscale. `PiCode-mobile/relay` is a Cloudflare relay that forwards frames it cannot read.

**Qué se decide.**
- **A second road to the same server.** PiCode connects out to the relay as host; each phone becomes a virtual connection (`server.accept`). Messages, pairing, folders and revoking do not change.
- **The format is the phone project's** (`PiCode-mobile/docs/RELAY-E2E.md`: shared key `K` in the QR, AES-GCM, counters). PiCode adds, compatibly: an optional fresh X25519 key per connection (v2, forward secrecy), chunking of messages over 256 KiB, a pairing-attempt limit **per room**, a 10-second handshake, and keeping room, secret and key encrypted in the system's secure store (the relay stays off if it is not available).
- **Off by default,** own switch and own address; turning it off forgets the keys, so the next time starts with a new room.
- **Who hosts the relay** (free self-hosting plus a hosted one in Pro, or only self-hosting) is the owner's decision, after measuring the cost.

**Consecuencias.** No new dependency on the PC (`node:crypto`, `ws`). Android needs X25519 for v2 (Tink or BouncyCastle). A release carrying it is a full release.

Detalle: [`MOBILE-RELE.md`](MOBILE-RELE.md).

## ADR-060 — Remote Mobile: full chat sync with one writer per conversation

**Fecha:** 2026-12-19 · **Estado:** aceptada; pasos 1 a 5 construidos (espejo, reenvío en los dos sentidos y app Android)

**Contexto:** Remote Mobile could start chats and resume stored conversations, but a conversation open in a PiCode chat could only be refused ("open in PiCode on your computer"). The owner chose **full chat sync** between the phone and the editor.

**Qué se decide.**
- **One writer per conversation.** The process that writes the transcript (`.jsonl`) is the single owner: the editor's chat when the conversation is open there, or the bridge's pi child when the phone owns it. The other side only mirrors (reads) or asks the owner to write; it never opens a second pi writer on the same file.
- **Five steps:** (1) read-only mirror of a held transcript in the bridge, no pi process; (2) phone input delivered to the editor chat through a main → workbench → extension channel (`picode.agent.sendToChat`), and the reverse for editor input into a phone-owned session; (3) the editor mirrors or warns when opening a conversation the phone already runs; (4) tests with two clients writing in turn, ownership hand-off, no double writers; (5) Android app protocol/UI changes (`owner` field, read-only notice).
- **Step 1:** `SessionManager.create({ resumeId })` returns a mirror session instead of throwing when the transcript is held. It answers `get_messages` from the transcript's `message` records, tails the file every ~700 ms (ignoring a half-written last line) and emits `message_start`/`message_end` events like pi, updates the name from `session_info`, rejects prompts and other writing commands with a failed response plus a chat notice, and keeps tailing after the editor releases the file; a later normal resume closes the old mirror. It needs no app change.
- **Bridge -> editor prompt (steps 2):** `MirrorSession` forwards `prompt`/`steer`/`follow_up` through `SessionManager.options.forwardPrompt` to the child (`editor_prompt`), the main controller asks every window (`vscode:picodeMobileEditorPrompt`), the workbench (picodeMobileSync) runs `picode.agent.sendToChatByTranscript` which calls `picode.chat.sendMessage` on the open chat for that transcript (`widget.acceptInput`), and the boolean result returns as `editor_prompt_result`. No chat taking it gives the old refusal notice.
- **Editor -> phone prompt (step 3):** the bridge learns each phone session's `sessionFile` from `get_state` after a prompt (`learnTranscript`, also on any `get_state`) and exposes `phone_files` (owned transcripts) and `phone_prompt` over the child protocol and IPC (`vscode:picodeMobilePhoneFiles`, `vscode:picodeMobilePhonePrompt`). `phone-chat-sync.ts` tails a phone-owned transcript for an open chat and appends turns with `picode.chat.phoneUser` / `picode.chat.phoneAssistant`; a prompt typed in the editor for a phone-owned conversation returns to the phone's pi process instead of opening a local session. `SessionInfo` and `attached` carry `owner: 'editor' | 'phone'` (`protocol.ts`, `session.ts`, `mirrorSession.ts`, `server.ts`).

**Consecuencias.** No new dependency; `docs/MOBILE.md` stops saying the phone can never look at a conversation open in PiCode, and conversations can be written from either side by asking the owner (editor chat or bridge pi child), never by opening a second writer. The Android app marks editor-owned conversations in the list, keeps them writable, and shows model/reasoning controls above the composer.

Detalle: [`MOBILE-SYNC.md`](MOBILE-SYNC.md).

## ADR-061 - Remote Mobile away from home: an OpenTunnel tunnel instead of a Cloudflare relay

**Date:** 2026-12-19 · **Status:** accepted; PC side built and tested for real, Android app in progress

**Context:** ADR-059 chose a relay of our own (Cloudflare Worker + Durable Objects) with end-to-end encryption. The owner prefers something free and functional without using Cloudflare Workers or deploying anything («quiero algo gratis y funcional no tener que usar works de claude si es posible»; «pues usemos opentunel no? me parece la mejor opcioón y ya la concoes funciona bien no?»). OpenCode uses OpenTunnel (`opentunnel.xyz`): a blind TLS tunnel that opens from the computer and terminates TLS on it.

**What is decided.**
- **Out goes the Cloudflare relay.** The Worker and its client (PC and Android) are retired before publishing; it stays in the history.
- **Tunnel with the `@opentunnel/client` SDK (MIT)** inside the bridge's child process. It opens an `@` route to a listener **without TLS on 127.0.0.1** (ephemeral port) that shares `AuthService` and sessions with the normal server. The tunnel client terminates TLS on the PC with a public certificate (ZeroSSL) and the service only routes.
- **Pairing:** QR `picode://pair?tunnel=<hostname>&code=<código>`; the app connects to `wss://<hostname>/` (443) with system TLS, with no pinned fingerprint or encryption of its own. Direct pairing (pinned fingerprint) does not change.
- **Setting:** `picode.mobile.tunnelEnabled` (machine, off by default); the tunnel state (`starting/ready/offline/failed`) travels in `BridgeState` and is shown on the page. The tunnel identity is stored in `<datos de usuario>/mobile/opentunnel/`, outside the synced profile.
- **New dependencies:** `@opentunnel/client` and `effect` (peer), like `selfsigned`: the first release that carries them will be a full release.
- **Accepted limits:** the public service has no SLA (it can be self-hosted with `OPENTUNNEL_API`); since everything arrives through 127.0.0.1 the pairing attempt limit is one for the whole tunnel (separating it with `PROXY protocol` is pending); the random name is not authentication (code and token still apply).

**Consequences.** `relayClient.ts`, `relayCrypto.ts`, `relayIdentity.ts` and their tests in PiCode are deleted, along with the Worker and the relay client in `PiCode-mobile`. With the tunnel on the QR is the tunnel's; if it is still preparing, the dialog says so. Details: [`MOBILE-RELE.md`](MOBILE-RELE.md).

**Addendum (2026-12-19) - no choices for the person.** *"quiero que usar el movil fuera de casa y la dirección de red y todo eso sea por defecto osea no quiero tener que elegir entre lan, red o fuera de casa"*. The *Remote Mobile* page no longer shows the network address dropdown or the away-from-home switch: when *Let my phone connect* is turned on, `chooseAddress` picks the best address on its own (real local network first, then Tailscale, then this computer; virtual adapters last) and the OpenTunnel tunnel starts by default (`picode.mobile.tunnelEnabled` becomes `true`). `picode.mobile.host` is empty by default and only serves to force an address; a configured address that disappears when changing network is replaced on its own by the best available one. With the tunnel ready the QR is `picode://pair?tunnel=…`; while it prepares (or with no internet) the QR uses the local address with its fingerprint, so pairing at home works at once. The tunnel identity is kept across starts. The Android app already accepts the tunnel link (`PiCode-mobile` 40d8d3d) and its Cloudflare relay was retired.

**Addendum 2 (2026-12-19) - one switch and the tunnel is not shown.** *"lo que digo que al permitir que mi telefono se conecte ya carge el tunel por defecto, no me hagas 2 veces de arrancarlo ni lo muestres en la config de picode pq eso puede llegar a ser una filtración de la url"*. `picode.mobile.tunnelEnabled` is removed from the configuration and from the page: the tunnel starts and stops with *Remote Mobile* (`childConfigFor` sets `tunnel: true` whenever it is on). The page loses the *Away from home* block and its *Tunnel* row: the public address is not shown in Settings or on the page; it only travels inside the QR when pairing. If the tunnel is still preparing or fails, the QR uses the local address and it retries silently.

---

## ADR-062 — The setup runs inside the editor's window, which is already open

**Date:** 2026-12-24 · **Status:** accepted · **Supersedes:** "the setup runs before the editor exists" (and, in ADR-055, "the wizard runs before the editor")

**Context:** «que abra el editor, se quede sin mostrar nada, y abra una ventana flotante que sea ese el onboarding […] Que no tenga que mandar luego todo al terminar y esperar que reinicie», «quiero que el editor cambie pero yo no lo vea hasta el final». After seeing it as a floating window: «quiero una ventana PROPIA del editor», «haz que sea a pantalla completa».

**What is decided.**
- **The editor opens first, covered.** On a first run and after a major version change, the window loads with a cover that shows only the logo. The setup fills that same window below its title bar (a view of its own, not another window), so PiCode can still be moved, resized and closed.
- **Choices are applied as they are made.** Theme, account and layout reach the open editor at once (the layout through a message from the main process, because a setting written from outside does not move a window).
- **One writer at a time.** PiCode's connector and settings sync do not start until the setup is done, so the profile, the packages and the sync account have a single writer. They then read everything that was chosen.
- **The language comes first.** It is fixed when the program starts, so on a first run the computer's language is downloaded and applied before any window opens, with a restart nobody sees. A different language picked in the setup is offered at the end with the editor's own restart question.
- **Finishing lifts the cover.** A folder chosen there opens in the same window, still covered while it loads.

**Consequences.** The very first start takes a few seconds longer to show a window when the computer is not in English (15 s at most without a network). Agent packages and queued extensions install right after finishing. A setup that crashes or fails to load still uncovers the editor. Closing PiCode halfway through a first run does not count as done: the setup is there again on the next start. Opened later from the editor, it has a × that goes back.

**Reversal.** Call the setup before `openFirstWindow` again; the cover and the waits do nothing without it.

**Addendum (2026-12-24) - what the person accepts, said as it is.** *"el usuario tiene que entender lo que va a aceptar o no"*. The permission modes now say what gentle-pi really does (`docs/permission-modes.md` in the package): *Normal* works inside the project without asking and asks before writing outside it and before delicate steps; it never asked before each change, as the setup used to say. They carry the same names as Settings. Connecting a provider says that the chat and the files read go to that service. New in the setup: the *Phone* step (Remote Mobile) and the reasoning effort. Gentle's code review is left to Settings, because it does nothing until its four reviewers have a model. Fixed: a reopened setup no longer turns *Help Improve PiCode* back on.

## ADR-063 — One tested list, one way to update, and nothing goes out without the owner

**Date:** 2026-12-30 · **Status:** accepted · replaces addenda 4 and 5 of ADR-035 where they let versions and releases go out on their own, and the "portable only, previous version only" limits of ADR-034

> *"No hay forma de que esas piezas externas tambien se actualicen asi?"*
>
> *"No esperes 24 horas […] si sale una update de la pieza, directo a probar y revisar si que hay que añadir algo […] lo trabajas y ahí esperas a que yo lo apruebe. La aprovación humana ha de existir para terminar uan release nueva. Todo esto da igual si es portable o instalado."*
>
> *"Esto incluye cualquier trabajo nuestro, vale? no solo piezas externas."*
>
> *"Añade también un paso para revisar la humanización de los textos"*

**Context.** Three things made updates bigger and less certain than they had to be:

- the packages inside a pinned piece floated, so the release, the app and the test could each install different ones, and the small update could not carry the agent because nobody knew what a person had;
- installed copies always ran a 200 MB installer, with no way back;
- new versions waited 24 hours, and then went out with nobody looking.

**Decision.**

1. **One list.** Every pinned piece has the exact versions of what it brings (`build/piece-lists.mjs`). The build, the smoke and the app install from it ([`PINS.md`](PINS.md)).
2. **One way to update.** Installed and portable copies prepare the new version on a copy, swap it when PiCode closes and go back if it doesn't start. Everything but Electron travels in the small download, and small downloads add up for people who skipped versions ([`HOTFIX.md`](HOTFIX.md)).
3. **A way back for the person's own packages**, until a chat has started with the new ones.
4. **Tested within the hour, approved by the owner.** The bot looks every hour and opens a PR; it never merges. The same goes for PiCode's own work, loose pieces and releases. `build/auto-release.mjs` refuses to prepare a release without the owner's words.
5. **Every text is read before asking for approval**, in each language, the ones a piece brings included ([`AGENTE-DIARIO.md`](AGENTE-DIARIO.md)).

**Consequences.**

- PiCode 5.1.8 and earlier download the first release with this as a whole, once.
- Without the 24 hours, a compromised version is caught only by the tests and by reading what changed. The PR lists the inner packages that are new or moved.
- A version can wait days if the owner is away. PiCode keeps working with the one it has.
- The approval is a rule for whoever works here, not a lock: anyone with write access to the repository can still merge. A required reviewer on a protected GitHub environment would make it one; that is a repository setting, and the owner's to turn on.

## ADR-064 — Running next to the clock hides the window instead of closing it

**Date:** 2026-12-31 · **Status:** accepted, waiting for the owner's yes to go out

> *"PiCode siempre a mano: bandeja, arranque con Windows y atajo de entrada rápida"*

**Context.** Chats, background tasks and scheduled messages run inside a window. On Windows, closing the last
one ends PiCode, so nothing could carry on or answer a shortcut.

**Decision.** With *Keep running in the background* on, closing the last window hides it, and starting with Windows
creates it hidden. The three settings belong to the computer and start off. Detail:
[`ALWAYS-AT-HAND.md`](ALWAYS-AT-HAND.md).

**Addendum (2027-01-01).** The owner asked for quick entry on from the start, and for the search to work from any
program too: both shortcuts start on. Running in the background and starting with Windows stay off.

**Alternatives.** Moving the chats to a process without a window would use less memory, but means taking the chat
apart from the editor. Closing the window and starting it again would lose the work in progress.

**Consequences.** PiCode uses the same memory hidden as open. Anything that asks a question on closing has to be
seen, so quitting from the icon shows the hidden windows if it takes too long.

## ADR-065 — A goal runs in the chat, and asks before publishing or deleting

**Date:** 2026-12-31 · **Status:** accepted, waiting for the owner's yes to go out

> *"Modo objetivo: límite de pasos, pausa y parada, sin publicar ni borrar solo"*

**Context.** For long work the person had to write "go on" again and again. Leaving the agent alone needs a bound
on cost and a guarantee that nothing leaves the computer or is lost.

**Decision.** `/goal` keeps the same chat request going until the model closes the goal with proof, up to a number
of steps. Publishing and deleting ask every time, even with permissions on automatic, and are refused when nobody
can be asked. Agents started by a goal cannot do either. Detail: [`GOAL-MODE.md`](GOAL-MODE.md).

**Alternatives.** Sending "go on" as new messages would fill the conversation and lose the stop button between
them. A limit in money or tokens doesn't work for subscriptions, which have no price per answer. Refusing to publish
or delete at all would leave ordinary goals half done.

**Consequences.** The guard reads commands, so a script that publishes or deletes under an ordinary name gets
through. The upstream goal banner stays unused; PiCode's bar takes its place in the chat box.

## ADR-066 — One shared auxiliary model, and tasks that stay off until chosen

**Date:** 2026-12-31 · **Status:** accepted, waiting for the owner's yes to go out

> *"pues quiero todas o.o me gustaría que pudieramos añadirlas todas"*

**Context.** Hermes lets each small task use its own model. PiCode had one cheap model for titles and summaries, and several of
those tasks didn't exist here.

**Decision.** One shared model and an optional one per task. Tasks that send more requests or data by themselves (images, memory
searches, risky actions, MCP servers, tone of voice) don't follow the shared one. Each choice does something real; where the
feature was missing, it was added. Detail: [`HELPER-MODELS.md`](HELPER-MODELS.md).

**Alternatives.** Making every task follow the shared model would be simpler, but picking a cheap model for titles would also let
MCP servers spend with it. A list without a shared model, as in Hermes, means choosing fifteen times.

**Consequences.** The check of risky actions adds questions to those Gentle AI already asks, and only for whoever turns it on. Reading aloud works in PiCode for the first time: until now its button did nothing.

## ADR-067 — A skill learned from a chat is a draft until someone saves it

**Date:** 2026-12-31 · **Status:** accepted, waiting for the owner's yes to go out

> *"Aprender una skill de un chat"*

**Context.** Hermes writes skills on its own as it works. A skill changes how PiCode works from then on, and a wrong or poisoned one is hard to notice.

**Decision.** PiCode only learns when asked (`/learn`). The chat's own model writes the draft, because it already has the whole
conversation; the person sees it, can edit it and chooses where it goes. It never replaces another skill. Detail: [`APRENDER-SKILLS.md`](APRENDER-SKILLS.md).

**Alternatives.** Learning by itself, as Hermes does, saves a step but fills the list with skills nobody read. A cheaper auxiliary model would have to be sent the conversation again.

**Consequences.** Nothing accumulates by itself. Improving a skill that exists is still done by editing it.

## ADR-068 — Imports from other agents are translated, never widened

**Date:** 2026-12-31 · **Status:** accepted, waiting for the owner's yes to go out

> *"importar desde Claude Code, Codex y Cursor"* · *"añade más importas como hermes, zed, etc no?"*

**Context.** Claude Code, Codex, Cursor, Hermes, Zed, OpenCode, Gemini CLI, Windsurf and GitHub Copilot keep the same things in different shapes, with other tool names and permissions.

**Decision.** Each thing is rewritten in PiCode's shape when it comes over. If a permission has no equivalent, the agent loses it. Their
sign-ins are never read, and what Gentle AI manages in those programs isn't offered. Detail: [`IMPORTAR.md`](IMPORTAR.md).

**Alternatives.** Reading their folders live would keep everything in step, but PiCode would depend on files another program changes.

**Consequences.** It's a copy: later changes in the other program don't arrive by themselves, and the window can be opened again to bring what's new.

## ADR-069 — An interrupted update keeps both copies of the data

**Date:** 2026-12-31 · **Status:** accepted, waiting for the owner's yes to go out

> *"arregla lo del instalador con esas correcciones"*

**Context.** An installed copy parks `data` (the agent's profile and conversations) inside the update folder `_` while it swaps versions. If that is cut short and PiCode opens before the update runs again, there are two copies: the parked one, usually the one with the conversations, and a new one. The installer refused to choose, so that copy never updated again.

**Decision.** The installer neither chooses nor deletes. It moves the parked copy to `data/recovered/<date>` and goes ahead; at the next start PiCode puts it to use (`src/vs/code/electron-main/picodeParkedData.ts`). If the current profile has no conversations, the recovered one takes its place and the new one is kept. If both have some, what is missing is copied in and what the current profile has wins. The rest of `_` is emptied before each install, never `data`.

**Alternatives.** Deleting `_` when an install starts loses the only good copy. Moving it to `%APPDATA%` can fail when PiCode is on another disk, and leaves the person to put it back by hand.

**Consequences.** Recovered copies take up space until someone deletes them. Because only what is missing is copied, two different `settings.json` are not merged: the current one stays. `build/win32/update-data.test.mjs` runs the installer's real code on every state an interrupted update can leave.

## ADR-070 — A private sign-in takes the whole browser away from the agent

**Date:** 2027-01-01 · **Status:** accepted, waiting for an independent review and the owner's yes to go out

> *"Constrúyelo"*

**Context.** Anything typed in a page the agent can reach can be read by it: the page's text, its code, its requests, a screenshot. Hiding the password from the chat changes nothing. Detail: [`INICIOS-DE-SESION.md`](INICIOS-DE-SESION.md).

**Decision.** The person signs in by hand in a fresh tab, and while it is open the agent has no browser: not that tab, nor its other pages, nor new ones. This is enforced in the main process, where the agent's connection is served, not in the tool that asks. If the tab can't be prepared, everything goes back as it was.

**Alternatives.** Withholding only the sign-in tab leaves the agent with other pages and workers of the same website, which share its session. Filling the password for the person needs a password manager and its permissions; it can be added on top.

**Consequences.** The agent's other browser work stops for that while. Once signed in, the agent acts as the person on that website, so its permissions still matter, and *Settings* offers *Sign out*.

## ADR-071 — One store for everything, with its own word on who has read each piece

**Date:** 2027-01-01 · **Status:** accepted, waiting for an independent review of the skill installer and the owner's yes to go out

> *"La store me gusta mucho, se de bien, estaría guay algo así nuestro."* · *"Constrúyela"*

**Context.** Extensions had a page, apps were in *Connectors*, skills opened a website and packages were in *Settings*. Whoever wanted PiCode to do something new had to know first which kind of thing it was. Detail: [`TIENDA.md`](TIENDA.md).

**Decision.** One page, the Store, takes the place of *Extensions* and keeps its command and shortcut. It is organized by what the person wants to do. Each piece says whether PiCode's team has read it; installing one that nobody has read asks first and lists what it will be able to do. Skills can now be installed from here, at one exact commit.

**Alternatives.** A catalogue on our server would let the front change without a release, but it adds a service that decides what people install; it can come later, signed. Ratings of our own need accounts and moderation. Blocking what is not reviewed would leave out most of Open VSX.

**Consequences.** The reviewed skills stay at the version we read until someone reads the next one. A skill is still instructions the agent follows, so the chat's permissions matter as much as before.
