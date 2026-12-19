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

### Corrección de ADR-021 (2026-10-13, noche): la sesión vive en durable, no en un fichero

El dueño revisó el reparto la misma tarde: *«las sesiones no deberían llevarla siempre durable?
O sea el chat habla con pi y pi crea una sesión durable»* — y es la forma exacta del propio pi
que él usa. El estado aceptado queda:

- **pi piensa, durable recuerda, el editor es la sala.** Cada turno lo ejecuta pi en la ventana
  (modelo, permisos, pantalla) y al terminar **apunta la ronda en durable** (`record`): la
  conversación vive en el almacén del daemon, sobrevive a todo y continúa desde cualquier
  ventana. La lista del panel es **durable**, no los transcríptos JSONL.
- **Los transcríptos de fichero quedan como registro de referencia** para lo que llega de
  fuera (importaciones, CLI) — y **una importación los convierte a durable al entrar**
  (`sessions-import.ts`), así que lo importado aparece y continúa como una conversación más.
- **Continuar = pi, nunca el daemon.** Abrir una conversación del panel siembra una sesión pi
  en proceso con su historia y graba de vuelta en la misma conversación (`sessions-resume.ts`,
  `piDurableResumeHandler`). El camino viejo de "mandar el turno al daemon" quedó eliminado.
- **Delegar a tiempo**: `durable_send` lleva la regla DELEGATE ON TIME — lo largo va a durable
  antes de empezar — y el panel marca "Input Needed" una conversación cortada a medias
  (`lastModelEntryIsUser`).

Piezas de la primera versión de ADR-021 que quedaron **reemplazadas**: la continuación por
fichero (`sessions-resume` sobre JSONL como lista principal) pasa a ser el lector de lo externo,
y la conversión durable→fichero se deshizo antes de llegar a construirse.

### Historia importada que no debe "deber" (2026-10-14): la cola del transcript viaja con la importación

El dueño lo señaló con la pantalla delante: *«Siguen al cargar las sesiones importadas algunas
como "input needed"?»*. Unos 80 tramos de historia llegaban al panel como si esperaran respuesta.

**La causa** no era el estado sino la pérdida: una sesión que se cerró con el agente trabajando
guarda su último turno de asistente como llamadas a herramientas **sin texto**. El parser de
turnos (solo texto visible) lo descartaba, y la copia importada terminaba en la pregunta del
dueño — la firma exacta de «te toca». La importación convertía trabajo a medias en deuda.

**La regla nueva** (tres piezas):

1. **La cola viaja.** La importación lee la cola del transcript (`sessionTail`,
   `sessions-provider.ts`): la última entrada `user`/`assistant` aunque no tenga texto, y la
   graba tal cual (llamadas a herramientas incluidas). La copia acaba donde acabó la sesión.
2. **El daemon acepta el turno interrumpido.** `record` (`durable/lib/daemon.js`) admite un
   mensaje de asistente sin partes — la forma real que pi escribe al cortar un turno. Un
   mensaje de usuario vacío sigue rechazándose.
3. **La reparación completa, no duplica.** Una re-importación ya no empareja por primera
   pregunta a secas: elige la copia cuyos turnos son **prefijo exacto** del fichero
   (`sessions-import-plan.ts`, puro y con tests) y le graba solo lo que le falta, contado
   por entradas de modelo (`pi.user` + `pi.assistant`), que es el único contador que ve el
   turno sin texto. Una copia que siguió adelante tras importarse recibe nada: su historia
   está por delante del fichero, nunca detrás.

Así, "Input Needed" queda reservado a lo que de verdad espera al dueño: una conversación viva
cortada antes de respuesta. Las ~80 filas históricas se sanan solas en la siguiente pasada de
importación (sin migración: la reparación añade, no reescribe). Verificado con un daemon
aislado y el transcript real de «Este pi tiene pi durable?»: antes `owes=true`, después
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

### Adenda 4 (2026-10-25) · Los modelos de los agentes de gentle se eligen desde el editor

> *"gentle-ai hay que configurar modelos… quiero que pueda usar /gentle models para configurarlo,
> como en el TUI, quiero poder los modelos que yo quiera a cada uno"*

- **Por qué hacía falta:** un agente de gentle sin modelo propio responde con el modelo por defecto del
  perfil, que no tiene por qué ser el del chat. Así falló el primer subagente de verdad: el modelo por
  defecto tenía la cuota mensual agotada (402) mientras el del chat respondía.
- **Dónde se guarda:** el mismo fichero que usa gentle, `<perfil>/gentle-ai/models.json`
  (`{agente: {model, thinking}}`). Gentle lo aplica a sus agentes **cada vez que arranca una sesión de
  chat**; por eso al guardar se reinicia la sesión del chat y el cambio vale desde el siguiente mensaje.
  Un agente devuelto a «el mismo modelo que el resto» se guarda como entrada vacía (así gentle borra el
  que escribió antes).
- **Dónde se elige:** `/gentle:models` en el chat y la fila *Choose models for agents* de la vista de
  estado (comando `picode.agents.chooseModels`). El panel de pantalla completa de gentle no se puede
  dibujar en el editor (`ui.custom` es nulo), así que el editor lo contesta con sus propios selectores:
  agente (o todos) → modelo (los que el editor alcanza, o uno escrito a mano) → esfuerzo. Los agentes
  `review-*` no salen: solo funcionan dentro de la revisión nativa.
- **Pendiente:** una opción en los ajustes del chat (hoy solo comando y fila de estado).
- **Onboarding (2026-10-25):** el paso del modelo dice que los agentes usan ese mismo modelo y que cada
  uno puede tener el suyo con `/gentle:models`. No se pregunta nada más ahí: la ventana de setup se abre
  sin el editor y los selectores viven en él.
- **Transcripción de un agente (2026-10-25):** cada fila de agente en Tasks tiene el icono *Open Transcript*
  (`picode.tasks.openTranscript`, también en el clic derecho). Abre un panel propio con la tarea, los pasos
  en una línea de tiempo (lo que dijo, pensó y llamó, con su salida plegada) y la respuesta. **Se actualiza
  solo** mientras el agente trabaja: gentle publica el estado de cada tarea con sus últimos pasos y el panel
  se redibuja en cuanto llega (sin perder dónde estabas; si estabas al final, sigue el último paso). Al
  terminar lee el registro completo que gentle guarda (`<perfil>/gentle-agents/tasks/<id>.json`). Solo
  muestra lo que el registro tiene. Un segundo clic sobre el mismo agente trae el panel que ya está abierto.
- **En Chat Settings (2026-10-25):** *Providers & Models* tiene una tercera pestaña, **Agents**: una fila por
  agente de gentle con dos listas (modelo y esfuerzo) y, arriba, «Every agent» para dar el mismo modelo a
  todos. Cada cambio se guarda al momento en el mismo fichero (`picode.agents.models` lee,
  `picode.agents.setModel` escribe; pide un agente, un modelo `proveedor/modelo` y un nivel válidos o lo
  rechaza) y reinicia la sesión del chat. Un agente en «Same model as the rest» usa el modelo con el que
  abren las conversaciones nuevas. El esfuerzo puede ir solo, sin modelo.
- **Persona y permisos (2026-10-25):** la pestaña se llama ahora **Gentle AI** y empieza por dos
  preferencias de gentle: *How it talks* (persona: Gentleman o Neutral, en `<perfil>/gentle-ai/persona.json`)
  y *Permissions for new conversations* (Normal, Auto o YOLO, en `permission-mode.json`, con la línea de
  esquema que gentle exige). Es el mismo valor que `/gentle:persona` y `/gentle:mode default …`, en el mismo
  formato, así que lo que cambia uno lo lee el otro. Un fichero de permisos que gentle no puede leer no se
  reemplaza: se avisa y el control queda apagado. Cada cambio reinicia la sesión del chat. Los permisos de
  *esta* conversación siguen cambiándose con `/gentle:mode`.

### Adenda 5 (2026-10-29) · Si el modelo de un subagente se queda sin cupo, sigue con el del chat

> *"suele fallar por que los usbagentes no pillan el model que está en el chat automaticamente"* ·
> *"pues arregla eso"*

- **Lo que pasaba:** la auditoría de APIs falló tres veces en el primer turno. Los agentes de gentle
  estaban en `nan/deepseek-v4-flash` y NaN tenía la cuota mensual agotada (402, hasta el 1-11); el chat iba
  por Omni y respondía. En Tasks solo se leía «assistant reported an error», dos veces.
- **Cambio al modelo del chat, una vez:** cada subagente carga una extensión de PiCode
  (`subagent-model-fallback.ts`, compilada en `out/`). Cuando su modelo es rechazado por algo del proveedor
  —sin cupo o crédito, clave rechazada, límite de peticiones, modelo inexistente— cambia al modelo del chat
  y sigue en el mismo trabajo (`agent_before_settle` con `continue`). No se guarda: el agente conserva su
  modelo para la siguiente tarea. Un error del propio trabajo no cambia nada.
- **Cómo llega:** el chat publica su modelo en `PICODE_CHAT_MODEL` al empezar cada respuesta y al cambiar de
  modelo; los subagentes lo heredan. La extensión entra por la señal de gentle-pi
  `GENTLE_SHELL_CHILD_PACKAGE_INJECTION`, que **sustituye** su lista corta de extensiones para los hijos;
  por eso se repiten las suyas (`child-context`, `child-safety`, `nan-provider`, las que existan) y la
  nuestra va detrás. Si gentle-pi cambia esa lista en una versión nueva, hay que copiarla aquí
  (`product-env.ts`).
- **Tasks dice el motivo real:** si gentle solo apuntó «assistant reported an error», la fila *Problem* lee
  la sesión del subagente y lo explica: «NaN allowance used up · resets Nov 1». *Last step* ya no repite el
  error.
- **Probado:** el pi del editor arrancado como subagente sobre NaN agotado: el primer intento da 402,
  cambia a Omni y responde en el mismo trabajo.
- **2026-12-07 · Subagentes ligeros** (*"noto los subagentes muy lentos… hay retraso entre acción y
  acción"*, *"Sí, hazlo"*): medido un subagente de 47 s, ~17 s se iban en arrancar; entre acciones los tiempos
  eran normales (modelo 2–3 s, herramientas 0,4–1,6 s). Cada hijo cargaba todos los paquetes del perfil
  (~8,5 s hasta estar listo; 3,8 s sin ellos). Ni el ejecutable del editor frente a Node ni los MCP cambiaban
  nada. Ahora la señal lleva `noExtensions: true` y solo lo que usan los agentes de gentle: su lista corta,
  `quiet-tools.ts` (`codemode`), `gentle-engram` (`mem_save` del worker) y nuestro fallback; las
  herramientas web las añade gentle-pi solo cuando el agente las pide. Medido: ~3,7–3,8 s. Coste aceptado:
  un agente propio que pida herramientas de otro paquete, de intercom o de un MCP, ya no las tiene en el hijo.

### Adenda 6 (2026-11-21) · Lo que Gentle AI instala para pi y gentle-pi no trae

> *"Revisa gentle-ai y su instalación a ver si el instala otro plugin o algo y falta"* · *"Añade lo necesario"*

- **Qué se miró:** gentle-ai 4.5.0 (`docs/pi.md`, `internal/agents/pi/adapter.go`). Para pi no escribe
  agentes ni skills (su adaptador deja vacías esas carpetas: son de gentle-pi). Instala cuatro paquetes
  (`gentle-pi`, `gentle-engram`, `pi-web-access`, `pi-btw`), el MCP de Context7 y, opcional, CodeGraph.
  Sus agentes para Claude Code y OpenCode son los mismos diez de gentle-pi más `review-refuter`, que en pi
  pone la revisión nativa.
- **pi-web-access entra fijado** (`product-packages.ts`, 0.48.0, y en el bot de pins). El explorador de
  gentle-pi pide sus cinco herramientas (`web_enable`, `web_search`, `source_check`, `fetch_content`,
  `get_search_content`) y, sin el paquete, gentle-pi no se las da y no avisa: el explorador no podía mirar en
  internet. Funciona sin claves (Exa sin cuenta) y guarda su configuración en el perfil
  (`PI_CODING_AGENT_DIR`), no en `~/.pi`. Sus comandos `/websearch` y `/curator` son de terminal y el chat ya
  los aprende y oculta (ADR-037).
- **Context7 se ofrece una vez** (`product-mcp.ts`): al preparar el perfil se añade `context7` a su
  `mcp.json` (`https://mcp.context7.com/mcp`, responde sin iniciar sesión) y se apunta en
  `product-seeds.json`. Si el dueño lo borra, no vuelve; si ya tenía uno con ese nombre, se queda el suyo.
  Se escribe **sin bloque `oauth`** (la 2.4.7 lo traía y la fila pedía «Iniciar sesión» sin hacer falta: Context7
  responde sin cuenta, y su sesión solo sube límites); la regla de la fila (`mcp-provider.ts`) lo da por usable
  con `worksWithoutSignIn`.
- **Dos skills de gentle-ai que gentle-pi no trae** (`go-testing`, `systemic-issue-triage`) viajan con el
  conector en `extensions/picode/skills/`, copiadas tal cual.
- **Fuera:** `pi-btw` (su `/btw` es un panel del terminal de pi, sin uso en el editor), `gentle-ai-bench` y
  `hermes-ephemeral-delegation` (de uso interno de gentle-ai).
- **Choque conocido:** `pi-deepseek-search` también registra `web_search`. pi carga los dos y avisa del
  conflicto en cada chat. Resuelto en la adenda 7.

### Adenda 7 (2026-11-21) · pi-deepseek-search sale del perfil

> *"Quita el de deepseek"* · *"Y al updatear que se quite eh"*

- `pi-deepseek-search` pasa a `REMOVED_PACKAGE_NAMES` (`product-packages.ts`): cada vez que PiCode prepara
  el perfil (al arrancar y al actualizar) su declaración se borra, como la de durable. También entra en
  `LEFT_BEHIND_PACKAGE_NAMES`, así que *Import* no lo ofrece y *Updates* no avisa de él.
- **Por qué quitarlo y no solo apagarlo:** hace lo mismo que pi-web-access, que ya busca con DeepSeek
  (`provider: deepseek`), y su `web_search` choca con la del paquete del producto.
- `@rohaquinlop/pi-deepseek-cache` es otro paquete (caché de DeepSeek) y se queda.

### Adenda 9 (2026-12-18) · `@heyhuynhgiabuu/pi-pretty` sale del perfil

* **Síntoma:** cada chat decía «La extensión «pi-pretty» no se pudo cargar». pi lo da por fallido porque el paquete (un embellecedor del terminal que llegó al importar el pi del equipo) vuelve a registrar `read`, `find` y `grep`, que `quiet-tools` de gentle-pi ya tiene. Medido cargando el perfil con el cargador real de pi: los tres choques, ningún otro fallo.
* **Decisión:** como `pi-deepseek-search`, se quita de las declaraciones del perfil al arrancar y al actualizar, y la importación ya no lo trae. El editor pinta sus propias filas de herramientas, así que no se pierde nada.

### Adenda 8 (2026-12-12) · La carpeta temporal por sesión de gentle-pi, fuera; y dos avisos técnicos, fuera del chat

- **Lo que se veía:** al abrir un segundo chat en la misma ventana, *«Session transport startup failed: phase=start
  class=rejected code=protocol lastStartupMarker=script-entered bootstrap=diagnostic-other»*.
- **La causa, medida:** `extensions/session-scratch.ts` de gentle-pi da a cada sesión una carpeta temporal
  (`%TEMP%\gpXXXXXX`), apunta a ella `TEMP`, `TMP` y `TMPDIR` **del proceso** y la borra al empezar la siguiente
  sesión. Da por hecho una sesión por proceso; en PiCode todos los chats de la ventana comparten el suyo. Al abrir
  el segundo chat, `gentle-agents.ts` lanza primero su ayudante de Windows, que hereda el `TEMP` del chat anterior,
  y justo después `session-scratch.ts` borra esa carpeta mientras el ayudante compila dentro. El error real, que
  gentle-pi no enseña: `DirectoryNotFoundException … %TEMP%\gpFpZ4iS\ruyp5lao.tmp`, en `Add-Type`. El reintento
  automático, tres segundos después, sí arrancaba.
- **Por qué no bastaba con ocultarlo:** el chat anterior, quizá aún trabajando, se quedaba sin su carpeta temporal.
- **Decisión:** `session-scratch.ts` entra en la lista de extensiones de gentle-pi que PiCode no carga
  (`product-packages.ts`). Los perfiles existentes la reciben al arrancar. Los subagentes conservan su carpeta
  temporal: la crea y la borra quien los lanza (`lib/agents-runner.ts`). Se pierde `/gentle:scratch` y la limpieza al
  cerrar de lo que un comando deje en la carpeta temporal del sistema.
- **Si el canal entre sesiones falla por otro motivo,** el aviso va al registro del editor (`renderer.log`) y no al chat: el chat responde
  igual, gentle-pi reintenta una vez y las herramientas que usan ese canal lo dicen al usarlas.
- **El otro aviso:** *«Exploration budget: 4 tracked lookups…»* es un recordatorio de gentle-pi para el modelo, enviado con
  `display: true`. El modelo lo sigue recibiendo; el chat ya no lo pinta (`chat-commands.ts`).

## ADR-033 — pi-intercom viene de serie: las sesiones de pi hablan entre sí

**Estado:** aceptada (2026-10-26).

> *"Haz que venga de serie"* (sobre pi-intercom, el paquete que deja hablar a las sesiones de pi)

**Contexto:** sin pi-intercom, dos sesiones de PiCode no pueden mandarse mensajes. Los subagentes de
gentle-pi hablan con quien los lanzó, dentro de la misma conversación, y engram solo deja notas para
después. El dueño lo usa en su pi del PATH y lo quiere en el producto.

**Decisión:**

- `pi-intercom@0.18.1` entra en `PRODUCT_PACKAGES` (`product-packages.ts`), fijado como gentle-pi y
  gentle-engram, entero (sin filtro): sus herramientas y su skill.
- **Sus datos se quedan en el perfil:** pi-intercom guarda su estado en `<carpeta de agente>/intercom`, y
  esa carpeta es la que PiCode fija con `PI_CODING_AGENT_DIR`. Nada va a `~/.pi`.
- **Su intermediario arranca sin Node instalado:** pi-intercom levanta un proceso intermediario con `node`
  cuando el proceso actual no es Node, y el editor no lo es. `intercom-config.ts` escribe en
  `<perfil>/intercom/config.json` solo `brokerCommand` (el ejecutable del editor) y `brokerArgs` (`--import`
  y el cargador de tsx del perfil). El editor arranca como Node porque `ELECTRON_RUN_AS_NODE` ya está puesto
  para los procesos hijos (ADR-031, adenda 3). El resto del fichero es del dueño y no se toca. Solo con el pi
  que lleva el editor: un pi externo tiene su propio Node y sus propios ficheros.
- El intermediario se cierra solo unos segundos después de que se desconecte la última sesión.

**Pendiente de verificar en la app:** que un mensaje entrante abra un turno visible en el chat. Los
comandos de pi-intercom que pintan paneles del terminal (`/intercom`, `/handover`) no se pueden dibujar en
el editor (`ui.custom` es nulo). Las herramientas, que son lo que usa el agente, no dependen de eso.

**Adenda 1 (2026-10-26) · Cada chat es su propia conversación de pi**

> *"si hazlo"* (a dar a cada chat del editor su propia conversación de pi)

- **El fallo:** el chat tenía una sola sesión de pi por ventana. Un chat nuevo del editor (el «+») seguía
  escribiendo en la conversación anterior: el agente recordaba lo que la pantalla no enseñaba, la lista
  Sessions mostraba una fila para dos chats y pi-intercom veía una sola sesión.
- **Ahora:** `agent.ts` guarda una conversación por chat, por el `sessionResource` de la petición: su sesión,
  su transcripción, sus servicios y lo que la construyó. El chat que habló el último es el que leen la vista
  de estado, la lista de comandos y la de MCP.
- **Al recargar la ventana,** un chat que el editor restaura sigue en su propio fichero: la relación chat →
  fichero se guarda en el estado del espacio de trabajo y se reabre con `SessionManager.open`, si el fichero
  sigue donde ese ámbito los guarda.
- **Nombre:** cada conversación se llama como la primera línea de su primer mensaje (`conversationName`). Es
  el nombre con el que otra sesión la encuentra en pi-intercom.
- **Tope:** como mucho seis chats con sesión viva. El que lleva más tiempo sin usarse suelta su sesión y
  conserva su fichero: con el siguiente mensaje se reabre.
- **Siguen de uno en uno:** los turnos de chats distintos esperan su vez, porque la puerta de permisos y el
  testigo de las herramientas MCP del editor son de la ventana.

### Adenda 2 (2026-10-27) · El chat puede leer las conversaciones anteriores

**Contexto.** pi-intercom solo llega a las conversaciones que están en marcha, y la memoria solo guarda lo que
se guardó a propósito. Una conversación de ayer, o de antes de cerrar PiCode, quedaba fuera de alcance: el dueño
preguntó «¿cómo me llamo en la otra sesión?» y el chat no tenía forma de mirarlo («sí, haz que pi pueda buscar y
leer mis conversaciones anteriores de la lista Sessions»).

**Decisión.** Cada sesión de pi del editor lleva dos herramientas propias, de solo lectura
(`extensions/picode/src/past-conversations.ts`):

- **`past_conversations`**: la lista de conversaciones de la ventana, la misma que enseña Sessions, de la más
  nueva a la más vieja; con `query`, solo las que contienen ese texto, con un trozo alrededor de cada acierto.
- **`read_past_conversation`**: los mensajes de una, por su id, a páginas de 24 000 caracteres.

- **La misma lista que Sessions:** se lee en cada llamada, así que una conversación acabada hace un minuto ya
  está. Los transcríptos de subagentes no entran, igual que en el panel.
- **Lo que se lee es lo que se dijo:** el texto del usuario sin el marco que el editor añade y las respuestas,
  sin pensamiento ni resultados de herramientas.
- **El id va entero:** los ids de pi empiezan por la hora, y dos conversaciones del mismo minuto comparten los
  primeros caracteres.
- **Solo el pi interno:** con el pi externo no se dan; su historia no es de PiCode.

**Adenda 3 (2026-11-28) — pi-intercom 0.19.0.** `audit` la dejaba para revisión: es un salto 0.x, que por su
numeración puede romper. Revisada a mano frente a la 0.18.1:

- **Lo que toca al editor no cambia:** los mismos cinco comandos (`/intercom`, `/intercom-id`, `/intercom-pool`,
  `/alias`, `/handover`) y los mismos eventos de pi, ninguna llamada nueva a pi (vale con pi 1.6.1), la misma
  forma de arrancar el intermediario con `brokerCommand`/`brokerArgs`, y el mismo `broker/broker.ts`, que es la
  ruta con la que `picodeIntercomBroker.ts` lo reconoce para cerrarlo antes de actualizar. Su conexión sigue
  dentro de la carpeta del perfil.
- **Lo nuevo:** quien recibe confirma la entrega (si no confirma en 5 s, el envío sale «sin confirmar», no como
  entregado), mensajes solo informativos que no despiertan a la otra sesión (`noWake`), un buzón de 24 h para
  sesiones recién desconectadas, respuestas tardías y opciones de Herdr y SSH que PiCode no usa.
- **Probado en vivo** con un perfil temporal: dos sesiones de pi con la 0.19.0 se ven en la lista y un mensaje
  enviado desde fuera llega y se confirma (`delivered: true`). La confirmación sale en cuanto la sesión recibe,
  antes de procesar el mensaje: un proceso que bloquea su bucle de eventos más de 5 s la retrasa, y eso no
  pasa en el chat.

## ADR-034 — Actualizaciones pequeñas: hotfix, minor update y release

**Estado:** aceptada (2026-10-27).

> *"Hay que pensar un sistema de hotfixes rápidos para esto que no sea rebuildeando todo."*
>
> *"No quiero subir una 0.3.2 a 0.3.3 y encontrarme problemas y errores."*
>
> *"y en vez de hablar de fixes solo añadimos también "minor update" en plan un pack de fixes + alguna mejora nueva"*

**Contexto:** cada arreglo obligaba a que todo el mundo bajase la app entera. Los `patches/` ya no existen
(se borraron el 2026-09-27) y no habrían servido: la app instalada es un árbol de ficheros, no un código que
se parchee por líneas.

**Decisión:**

- **Una sola numeración.** Cada hotfix es una versión de verdad; no hay contador de fixes. Lo que cambia es
  lo que se descarga: quien está en la versión anterior exacta (portable) recibe un zip con solo lo que
  cambió; todos los demás, la release completa. El resultado es el mismo.
- **Tres etiquetas** que pone el pipeline mirando los commits (`release.mjs kind`): *Hotfix* (solo arreglos),
  *Minor update* (hay alguna novedad) y *Release* (no cabe en un zip pequeño). Se puede cambiar con
  `UPDATE_KIND_OVERRIDE`. La etiqueta no decide la descarga.
- **Lista de lo permitido, no de prohibiciones:** el zip solo puede tocar `resources/app/out`, las
  extensiones integradas, los medios, el asistente de primer arranque y unos campos de `product.json` /
  `package.json`. Nunca binarios. Lo demás obliga a release completa, y lo comprueba la herramienta.
- **El paquete sale de las dos builds reales** y se **prueba antes de publicarse**: build vieja + paquete debe
  dar exactamente la build nueva, fichero a fichero. Si algo falla, no hay paquete y la release sale entera.
- **Se aplica sobre una copia**, firmado (Ed25519, clave pública en `product.json`), con hash de cada fichero
  antes y después, y sin tocar el perfil portable. Cualquier fallo vuelve a la descarga completa.
- **La versión nueva tiene que demostrar que arrancó** antes de borrar la anterior; si no, el script de cambio
  la quita y devuelve la anterior con el perfil. Esto vale también para las actualizaciones completas.
- **Un Hotfix espera 6 h** en vez de las 120 h de `update.minReleaseAge`; las otras etiquetas esperan lo de
  siempre. La fecha del feed no se toca («nunca se toca la fecha del feed para acelerarlo» sigue en pie).

**Fallo que ya existía y se arregló al probar el script de cambio:** el script de la actualización portable
vivía dentro de la carpeta que mueve. Al moverla, Windows no encontraba la línea siguiente y la actualización
se quedaba a medias (sin volver a poner el perfil ni arrancar el editor). Ahora vive fuera de las dos carpetas.
También llama a `tasklist`, `find` y `taskkill` por su ruta de Windows: con Git en el PATH, `find` era el de Unix.

**Consecuencias y límites:**

- No evita construir la release completa; evita que la gente la descargue entera.
- Solo la versión portable. Solo desde la versión anterior. Pi, engram y las dependencias no viajan en un
  zip pequeño (no se ha mirado qué hay dentro de `resources/pi-runtime`).
- La prueba de arranque no es una prueba funcional.
- Detalle y uso: [`HOTFIX.md`](HOTFIX.md).

### ADR-031, adenda 5 (2026-10-27): gentle-pi 4.4.0

- `product-packages.ts` pins **gentle-pi 4.4.0**. The release adds three extensions that have no place in the editor, excluded through the same package filter: `gentle-music` (hands the whole terminal to a player), `gentle-voice` (microphone dictation, downloads components on request) and `gentle-design` (a local canvas server that opens a browser tab). Its new `design` skill still loads; without the extension it has no tools behind it.
- It is a pin in `extensions/picode`, so it fits a hotfix or minor update (ADR-034); gentle-pi is installed in the profile from npm, not shipped in `resources/pi-runtime`.
- The package row no longer offers Update for a pinned package: the pin put the old version back, so the button only ended in a refusal.


### ADR-031, adenda 6 (2026-10-28): gentle-pi 4.5.0

- `product-packages.ts` pins **gentle-pi 4.5.0**. No new extension files: the same terminal-only filter from 4.4.0 still covers everything that has no place in the editor.
- What changes for the editor: the Jobs card now keeps finished jobs for a minute (terminal sidebar only); `/gentle:models` was renamed `/gentle:profiles` inside gentle-pi, but the editor answers the typed `/gentle:models` itself, so the chat keeps working; the models screen now offers only the effort levels each model supports; `gentle-shell update --latest` and an installer for the music player are terminal-only.
- Still a pin in `extensions/picode`, so it fits a hotfix (ADR-034).
- What the editor does with it: the agent model picker offers only the effort levels each model supports (a model that cannot think is not asked); the Tasks block lists the last five background jobs that ended, among the finished agents, newest first; and `/gentle:profiles` opens the same agent model picker as `/gentle:models` in the chat.

## ADR-035 — Las piezas de Gentle AI se actualizan solas, sin dejar de estar fijadas

**Estado:** aceptada (2026-10-29).

> *"habría tener un sistema para poder actualizar gentle-ai aunque sea casi automatizado o full automatizado, ya que tenemos pinneado esto. Imaginam que mañana y pasado y el dia siguiente salen versiones nuevas de gentle-pi o engram."*

**Contexto:** el producto fija cuatro piezas a versión exacta (ADR-031, ADR-033): los paquetes de pi
`gentle-pi`, `gentle-engram` y `pi-intercom` (`extensions/picode/src/product-packages.ts`) y el motor de
memoria (`build/distribution/engram.json`). Fijar es lo que impide que alguien reciba una versión que
nadie probó, pero cada subida se hacía a mano (adendas 5 y 6 de ADR-031). Al escribir esto ya había dos
pendientes: gentle-pi 4.5.1 y engram 3.6.0.

**Decisión:**

- **Siguen fijadas.** Lo que se automatiza es *mover* el pin, no soltarlo: el perfil nunca flota.
- **`build/pins.mjs`** busca la versión estable más nueva con **al menos 24 h** publicada (una versión
  rota o comprometida suele retirarse en horas) y, en npm, **nunca por encima de la etiqueta `latest`**
  (gentle-engram 0.5.1 está publicado como `candidate`, y no se coge). Lee lo que cambia entre los dos
  paquetes publicados y decide:
  - **Segura:** nada de lo de abajo. Se aplica sola.
  - **A revisar**, con el motivo escrito: salto mayor (o de menor en un 0.x); una extensión nueva que pi
    cargaría (el caso de gentle-pi 4.4.0, que trajo tres de terminal que hubo que filtrar); cambios en
    el manifiesto de pi, en los scripts de instalación o en los nombres de dependencias; un rango de pi
    que ya no incluye el pi que lleva el producto (`runtime.json`); y **siempre el motor de engram**,
    porque su almacén (`~/.engram`) es compartido y un motor nuevo puede migrarlo. Ese paso va en una
    release completa, nunca en un zip pequeño (ADR-034). Del motor se descargan los dos zip de Windows y
    se comprueban contra el `checksums.txt` de la release antes de escribir sus SHA-256.
- **`.github/workflows/pins.yml`**, una vez al día, una rama y un PR por pieza (`bot/pin-<nombre>`) contra
  `experimental`. Pasa las pruebas del conector allí mismo (un PR abierto con el token del flujo no
  arranca CI). Seguro y en verde → **se fusiona solo**. Si no → se queda abierto con los motivos. Una
  versión más nueva refresca el mismo PR.
- **Cerrar el PR sin fusionar = saltar esa versión.** El bot no la vuelve a proponer; propone la siguiente.
- **La release no se automatiza:** lo fusionado sale con la próxima release del canal, como cualquier
  otro cambio. Una subida de los paquetes de pi cabe en un hotfix; la del motor, no.

**El recorrido entero** (del autor al perfil de cada persona, con los tiempos): [`PINS.md`](PINS.md).

**Uso a mano:** `node build/pins.mjs check` (qué hay nuevo), `node build/pins.mjs audit gentle-pi 4.3.0 4.4.0`
(qué cambia entre dos versiones, sin escribir nada), `node build/pins.mjs bump <pieza>` (mueve el pin).

**Límites:**

- El flujo programado solo corre cuando el fichero está en la rama por defecto (`master`); hasta entonces
  se puede lanzar el script a mano.
- La auditoría lee el paquete, no lo ejecuta: una extensión que ya existía y cambia por dentro pasa como
  segura si lo demás encaja. Lo que la protege son las pruebas del conector y el canal experimental.
- Pi (`runtime.json`) no entra: sus subidas llevan una revisión escrita a mano y viajan en release completa.

### Adenda 1 (2026-10-29) · Todo se actualiza desde la app; el pin es el mínimo

> *"nono quiero que se pueda actualizar todo desde la app, desde pi, engram, gentle, etc. Si sacan actualizaciones como mucho sus features hasta que nosotros no la integremos 100% en el editor no funcionarán pero poco más. Pero pueden arreglar bugs y demás."*

**Contexto:** pi ya se actualizaba desde *Updates* y el motor de engram desde la vista Memory, pero los
paquetes de Gentle AI no: el pin volvía a poner su versión en cada arranque, y su fila no tenía botón
(ADR-031, adenda 5). Además, una actualización del motor bajada por el usuario tapaba para siempre al que
trajera una PiCode más nueva.

**Decisión:**

- **El pin es el mínimo.** `withProductPackages` (`product-packages.ts`) conserva una declaración a versión
  exacta **más nueva** que el pin; una más vieja, un rango o una prerelease vuelven al pin. Una
  actualización de PiCode solo sube un paquete, nunca lo baja.
- **Los paquetes de Gentle salen en *Updates*** con el resto (`gatherUpdateCandidates`, `extension.ts`), y
  su fila en la página de paquetes vuelve a tener **Update**. Actualizar escribe la versión nueva en la
  declaración del perfil (`withProductPackageVersion`) y la instala; si la instalación falla, la
  declaración vuelve a la anterior.
- **El motor de engram también sale en *Updates*** (tipo `engine`). El mismo **Update** lo baja a
  `~/.picode/memory` (`memory-update.ts`), como ya hacía la vista Memory.
- **El motor del usuario cede ante uno más nuevo de PiCode:** cada motor lleva al lado un `engram.version`
  (lo escriben la build y la actualización de la app) y `firstEngramBinary` usa el de PiCode cuando es más
  nuevo. Si alguno no dice su versión, gana el del usuario, como antes.
- **El bot de ADR-035 sigue:** sube el mínimo para todos y se queda con su auditoría. La app es para quien
  quiere la versión nueva ya.

**Consecuencias:**

- Una versión nueva puede traer funciones que el editor no enseña (comandos de terminal, paneles); sus
  arreglos llegan igual. Una extensión de terminal nueva **sí carga** hasta que el bot la añada al filtro.
- El motor nuevo arranca la próxima vez que se abre PiCode (el que está en marcha no se para), y puede
  migrar `~/.engram`, que es compartido.
- pi se actualiza dentro de la instalación: la siguiente actualización de PiCode vuelve a poner el suyo, y
  *Updates* lo vuelve a ofrecer si había uno más nuevo.
- Solo con el pi interno; con el externo (PATH), *Updates* sigue callado.

### Adenda 2 (2026-12-08) · La app solo ofrece versiones probadas, y un fallo vuelve solo a la anterior

> *"no quiero subir una 0.3.2 a 0.3.3 y encontrarme problemas y errores."* — retomado tras el fallo de gentle-pi 5.2.x.

**Contexto:** un usuario actualizó gentle-pi de 5.1.0 a 5.2.0 desde *Updates* y cada respuesta con un
modelo de NaN falló. gentle-pi 5.2.0 y 5.2.1 importan
`@earendil-works/pi-ai/api/openai-completions.lazy` y, si ese import falla con `ERR_MODULE_NOT_FOUND` o
`ERR_PACKAGE_PATH_NOT_EXPORTED`, vuelven a `@earendil-works/pi-ai/compat`; pero pi 1.8.0 carga las
extensiones con jiti y un alias de `@earendil-works/pi-ai` que también se aplica a los subpaths, así que
el import falla con el código CJS `MODULE_NOT_FOUND`, que ese `catch` no recoge, y la vuelta atrás nunca
llega. La adenda 1 permitía instalar cualquier versión nueva desde la app (el pin era solo el mínimo);
este fallo demuestra que una versión nueva puede romper el agente sin que nadie la haya probado.

**Decisión:**

- **Parche de compatibilidad.** Mientras el gentle-pi instalado tenga ese `catch` sin `MODULE_NOT_FOUND`,
  PiCode lo corrige al arrancar y después de cada actualización de paquetes
  (`patchGentleNanProvider` / `ensureGentleCompatibility`, `packages-install.ts`), igual que se quita
  `pi-deepseek-search` (ADR-031, adenda 7). Es idempotente, toca solo ese fichero y esa línea, y no hace
  nada cuando ya está arreglado.
- **Segundo parche, el de guardar los agentes (2026-12-13).** gentle-pi reescribe los agentes al empezar cada
  chat y sustituye cada fichero con un solo `rename`. Windows lo rechaza (`EPERM`) si alguien lo está leyendo
  en ese instante, y los agentes siguientes se quedaban sin su modelo. PiCode añade ahí una espera corta con
  reintentos (`patchGentleAgentWrites`, junto al anterior) y deja de aplicarlo si gentle-pi cambia esa función.
- **La app solo ofrece versiones probadas.** *Updates*, la página de paquetes y la vista Memory dejan de
  ofrecer lo último de npm para pi, gentle-pi, gentle-engram, pi-intercom, pi-web-access y el motor de
  engram. Solo ofrecen la versión más alta que el bot ya probó y publicó en
  `updates/stable/tested-packages.json` (leído desde `master`). Sin lista no se ofrece nada nuevo; el pin
  sigue siendo el mínimo, nada baja. Para publicar una combinación como probada, el bot (`pins.yml`) ya
  no se limita a pasar las pruebas del conector: instala los pins en un perfil temporal, arranca el motor
  de memoria y carga las extensiones con el cargador real, y ejercita el proveedor NaN sin credenciales
  (`build/smoke-pins.mjs`). Solo entonces `build/tested-pins.mjs` la registra.
- **Red de seguridad.** Antes de actualizar un paquete se guarda la versión anterior dentro del perfil de
  PiCode (`update-recovery.ts`: `beginNpmRecovery` / `sealNpmRecovery`). Si después el agente no arranca,
  o la primera respuesta falla por un error al cargar una extensión, vuelve solo a la anterior
  (`restoreNpmRecovery`) y avisa en los 13 idiomas: «We went back to the previous version of {0} because
  the new one didn't work with PiCode». Si la extensión carga bien, el snapshot se descarta
  (`confirmNpmRecovery`).

**Consecuencias:**

- La adenda 1 deja de permitir «ir por delante» a ciegas: el atajo de la app sigue existiendo, pero solo
  hasta la versión probada más alta, no hasta la última de npm. Quien quiera la última de verdad la
  instala por su cuenta (a mano), asumiendo el riesgo.
- pi entra en el sistema del bot (el `matrix` de `pins.yml` añade `pi`); sus subidas siguen esperando
  revisión escrita a mano, pero ahora además quedan registradas como probadas antes de ofrecerse en la
  app.
- Una combinación probada solo se ofrece cuando las demás piezas instaladas coinciden con las de su
  prueba (`compatibleTestedVersion`, `tested-versions.ts`), así que combinar versiones probadas por
  separado no oferta una mezcla que nadie probó.

### Adenda 3 (2026-12-12) · La lista de versiones probadas se rellena de verdad

> *"Compruebalo"* · *"Sí, arréglalo"* — al ver que la lista llevaba vacía desde que se creó.

**Contexto:** con la lista vacía, la app no ofrecía nada entre versiones. El bot lo intentó tres veces
(gentle-pi 5.2.1 y 5.3.0, pi 1.9.0) y las pruebas fallaron siempre antes de apuntarla: gentle-pi y el
programa de Gentle AI van a la par y el bot solo movía uno; lo de pi se arregló en la 3.2.1. Lo que se
subía a mano no pasaba por ahí. Además, la página *Paquetes* decía que no se había podido consultar npm.

**Decisión:**

- `pins.mjs` lee del paquete gentle-pi qué programa pide, comprueba su suma en sum.golang.org y mueve las
  dos piezas. Si cambia `lib/gentle-ai-binary.ts`, el fichero que PiCode adapta, espera revisión.
- `pins.yml` gana el trabajo `current`, que prueba y apunta las versiones fijadas aunque se suban a mano.
- Cada fila lleva también la versión del programa (`gentle-ai`). La app ofrece un gentle-pi suelto solo si
  pide el programa que ya lleva (`compatibleTestedVersion`); `prepareGentleReview` compara lo mismo, en vez
  de exigir una versión exacta de gentle-pi escrita en el código.
- Las filas van en `tested`. `combinations`, la que leen las versiones 3.1.26 a 4.0.3, se queda vacía: no
  comprueban el programa y un gentle-pi nuevo las dejaría sin revisión.
- Con la lista leída y nada más nuevo, *Paquetes* dice que la pieza está al día.

**Consecuencias:** las actualizaciones sueltas vuelven a partir de la primera PiCode que lleve este cambio.
Un gentle-pi que pida otro programa sigue llegando solo con una release.

### Adenda 4 (2026-12-13) · Nadie aprueba las versiones nuevas

> *"Que yo no quiero dar ningun vusto bueno para upgradear pi o gentle"*

**Contexto:** pi y el motor de engram esperaban siempre a una persona, y el resto también ante un salto mayor,
una extensión nueva, un script o una dependencia. El dueño no quiere hacer de filtro.

**Decisión:** sustituye la lista de «segura o a revisar» y la espera fija de pi y de engram.

- Una versión entra sola si pasan las pruebas del conector, sus tipos y la prueba de humo. Si no pasan, PiCode
  se queda con la que tiene y el bot lo reintenta cada día.
- Solo se bloquea lo que dejaría PiCode sin funcionar hasta cambiar su código: un rango de pi que no encaja, un
  `lib/gentle-ai-binary.ts` que PiCode no conoce o un motor de engram que deje la licencia MIT.
- Las extensiones nuevas de gentle-pi se excluyen al mover el pin y se integran después si interesan.
- La prueba de humo gana dos cosas: las entradas MCP con el validador de pi, y la memoria. Un almacén temporal
  escrito por el motor anterior se lee con el nuevo, se escribe con él y se vuelve a leer con el anterior.
- Siguen igual las 24 h de espera, no pasar de `latest`, las sumas, y la vuelta automática a la versión
  anterior si algo no arranca en el equipo de la persona.

**Consecuencias:** ya no hay una lectura humana de cada paquete. Un problema que las pruebas no vean, incluido
uno de seguridad que nadie haya detectado en 24 h, puede llegar a la gente.

### Adenda 5 (2026-12-13) · Un agente diario adapta, integra y publica

> *"es algo que yo no quiero tener control pero no quiero perder ni nuevas funcionalidades ni mejoras en las versiones de Pi o Gentle"* · *"Sí, móntalo"*

**Contexto:** con la adenda 4 las versiones entran solas, pero las funciones nuevas de Gentle se quedaban
excluidas, lo que no pasaba las pruebas se quedaba esperando y las releases dependían del dueño.

**Decisión:** una tarea programada de Claude, en el equipo del dueño, sigue cada día
[`AGENTE-DIARIO.md`](AGENTE-DIARIO.md): adapta lo atascado, lee las notas de cada versión, integra lo que sirve,
apunta el resto en [`NOVEDADES-MOTOR.md`](NOVEDADES-MOTOR.md) y publica. Los límites no son solo instrucciones:
`build/auto-release.mjs` se niega a subir la versión o a dar el tag si

- hay trabajo del dueño sin publicar desde la última release;
- no hay nada que necesite una release;
- la anterior tiene menos de una semana (un día si algo está roto), porque cada una manda un correo a los
  suscriptores;
- sube algo más que el último número, cambia un workflow, la firma, los feeds, los propios frenos o la identidad
  del producto, o `master` no es exactamente lo que pasó las comprobaciones.

**Consecuencias:** salen funciones y textos que el dueño no ha visto. La tarea gasta de su plan de Claude y solo
corre con la app abierta. Lee textos de terceros con permiso para publicar: el manual los trata como datos y
los frenos acotan el daño, pero ese riesgo se acepta. **Se revierte** apagando la tarea.

## ADR-036 — Los límites de ChatGPT y Claude, en la vista de estado

**Estado:** aceptada (2026-10-29).

> *"Sí, tráelo"* — a la propuesta de traer al editor el consumo de las cuentas que enseña Gentle Shell.

**Contexto:** Gentle Shell es el nombre nuevo de la parte de terminal de gentle-pi (la barra, el panel
lateral, el lanzador `gentle-shell`). El editor ya carga gentle-pi pero deja fuera esa parte
(`GENTLE_PI_TERMINAL_EXTENSIONS`), porque dibuja en la terminal. De todo lo que enseña, lo único que el
editor no tenía era su panel de consumo de suscripción: la tarjeta *Usage limits* solo sabía leer NaN.

**Decisión:**

- La tarjeta *Usage limits* enseña también **ChatGPT (Codex)** y **Claude Pro/Max**
  (`extensions/picode/src/subscription-usage.ts`), con los mismos datos que el terminal: cada ventana
  (5 horas, semanal…), el porcentaje usado, cuándo se reinicia y si se llegó al límite. El proveedor del
  chat va primero.
- **Dos vías, las del terminal.** Las cabeceras de cada respuesta del chat, que pi entrega a una extensión
  propia del chat (`usageHeadersExtension`, en `agent.ts` y en las conversaciones reabiertas); y, para
  ChatGPT, el endpoint de consumo que lee el propio Codex, con la sesión que pi ya tiene guardada, como
  mucho una vez por minuto. Claude no tiene endpoint: su tarjeta aparece con la primera respuesta.
- **No se escribe nada.** Un token caducado no se renueva desde aquí (renovarlo reescribe `auth.json`); se
  enseña lo último que dijo una respuesta. Las cabeceras se leen y se olvidan; solo quedan las ventanas.
- **Avisos a 80 % y 95 %**, los del terminal: la barra pasa a aviso desde el 80 % y a error desde el 95 %
  (antes 60 % y 90 %), en todas las tarjetas de consumo.
- **No se integra el resto de Gentle Shell:** el lanzador y su actualización (escriben en `~/.pi`), la
  barra, el panel lateral, el editor de mensajes y el menú de comandos tienen ya su sitio en el editor.

**Consecuencias:**

- Proveedores que otras extensiones registran en gentle-shell (`gentle-pi:usage-source/v1`) no se ven: ese
  canal vive dentro de la extensión de terminal, que sigue apagada.
- El contador de la barra de estado sigue siendo solo de NaN (habla de tokens y del periodo de pago, que
  ChatGPT y Claude no dan).
- Es código del conector y una línea de la vista de estado: cabe en un hotfix (ADR-034).

**Adenda 1 (2026-10-29) — Los límites, en su propia pestaña.**

> *"haz que los limites estén en otra pestaña como agents o skills con un buen sistema de visualización, debajo de providers & models"*

- *Usage limits* deja la vista de estado y pasa a ser una sección propia de Chat Settings, justo debajo
  de *Providers & Models* (`picodeUsageLimitsSection.ts`). Lee los mismos datos (`picode.setup.status`,
  `subscriptions`), que ahora dicen a qué proveedor pertenece cada medidor, cuál es el del modelo en uso
  y, en NaN, los tokens usados y el tope del periodo.
- Se pinta como un resumen (con margen / cerca del límite / en el límite), un grupo por proveedor con su
  logo y una tarjeta por modelo, con su barra por ventana, el porcentaje, los tokens y la cuenta atrás.
  Se relee cada 15 s mientras está a la vista; NaN lleva su enlace al panel de la cuenta.
- La vista de estado se queda con lo suyo y cada tarjeta lleva sus botones en la cabecera (sin repetir el
  título de la fila). Un botón se queda ocupado mientras su orden corre y el estado se relee al acabar; una
  lectura que no cambió nada ya no reconstruye las tarjetas, que era lo que se comía algún clic.

**Adenda 2 (2026-12-06) — NaN se mide en créditos.**

> *"revisa la api de NAN pq los usage vienen mal"*

- Desde el 2026-11-10 NaN cobra el chat en **créditos**: un saldo para toda la cuenta, que gastan todos
  los modelos, y un límite propio opcional por modelo.
- La página que se leía (`cloud-api.nan.builders/api/usage/quota`) se quedó congelada. Medido el
  2026-12-06: glm5.3 seguía con los 668.141 tokens del 12 de noviembre y DeepSeek V4 Flash en 0, mientras
  `GET https://api.nan.builders/v1/usage` daba 2.224,8 de 14.000 créditos gastados en el periodo.
- PiCode lee ahora `/v1/usage` y su bloque `credits` (`usage-data.ts`). Un medidor *All models* con lo
  usado sobre el saldo (más los créditos de packs), que se renueva en `period_end`. Los modelos con
  `limit_credits` llevan además su propio medidor. La cuenta cuenta como agotada si NaN la congela
  (`frozen`).
- Fuera la ventana de 4 h y sus 400 M de tokens inventados para todo modelo: `/v1/usage` no trae ventanas.
- *Usage limits* y el panel de la barra de estado enseñan créditos, no tokens, en este medidor.

## ADR-037 — Todos los comandos de pi y de Gentle AI, usables desde el chat del editor

> *"revisa que todos los comandos de gentle-ai y pi estén usables y disponibles en el chat del editor"* — 2026-10-29

**Contexto (medido el 2026-10-29 contra el perfil real, 57 comandos, 38 skills, 1 plantilla):**

- Los comandos de extensión (gentle-pi, gentle-engram, pi-intercom, pi-lens, btw…) ya llegaban a pi y
  respondían con `notify`, que el chat pinta. Funcionaban.
- **Skills elegidas del menú `/`:** llegaban a pi como `/vitest`, y pi solo carga una skill con
  `/skill:vitest`. El modelo recibía la frase sin la skill.
- **Comandos propios del terminal de pi** (`/compact`, `/model`, `/new`, `/name`, `/session`, `/export`,
  `/reload`…): no existen fuera de su TUI; el chat se los mandaba al modelo como una pregunta.
- **Plantillas de pi** (`/skill-creation`): pi las expande, pero no salían en el menú. `/gentle:models`
  tampoco (lo responde el editor, no pi).
- **Paneles de terminal:** `/cache-stats` y `/cache-graph` no enseñaban nada; `/intercom`,
  `/gentle:agents`, `/gentle:jobs` y `/gentle:review-session-permission` piden la TUI;
  `/gentle:review-mode`, `/gentle:telemetry` y `/gentle:dev-binary` necesitan el programa de Gentle AI que
  PiCode no instala (ADR-031). `/intercom-id` escribía en un editor de terminal que no existe.

**Decisión** (`extensions/picode/src/chat-commands.ts`):

- Cada `/nombre` se enruta antes del turno: comando de extensión → a pi tal cual; skill → `/skill:nombre`;
  comando del terminal de pi → lo responde el editor; solo-terminal → una frase y, si hay, el botón al sitio
  equivalente (Tasks, modelos de los agentes, Sessions). Un comando de extensión con el mismo nombre gana
  al del editor, como en pi.
- El editor responde: `/compact`, `/new`, `/model` (abre el selector), `/thinking` (escribe el mismo ajuste
  que el selector), `/name`, `/session` (tabla de mensajes, tokens y coste), `/export` (página web, con
  botón para abrirla), `/copy`, `/reload` (la sesión se reconstruye con el siguiente mensaje, sin perder la
  conversación), `/resume`, `/login`/`/logout` (proveedores), `/settings` y `/gentle:models`.
- Sin equivalente: `/tree`, `/fork`, `/clone`, `/import`, `/scoped-models`, `/share`, `/bug`, `/trust`,
  `/changelog`, `/hotkeys`, `/quit` → frase clara, nunca al modelo.
- El menú `/` lista comandos de extensión, plantillas y los del editor, y **oculta** los solo-terminal.
- Un panel de terminal (`ctx.ui.custom`) se dibuja una vez y su texto va a la respuesta: `/cache-stats`
  ya enseña sus cifras. El texto que una extensión deja en el editor (`/intercom-id`) va al input del chat.
- Un aviso de varias líneas (`ctx.ui.notify`) se pinta **en el orden en que lo escribió la extensión**
  (`styledExtensionNotice` en `extension-notices.ts`): la primera línea en negrita, las filas `clave: valor`
  y las sangradas como lista, la línea que abre filas sangradas como título de sección, el resto como párrafo
  y los `/comandos` como código. Revisado el 2026-11-28 con los comandos de imágenes del proveedor NaN
  («revisa comandos de imágenes también para el chat»): `/nan-mcp` (enciende, apaga o consulta el servidor
  que genera las imágenes), `/nan-usage` y `/nan-debug` funcionan en el chat; `/nan-usage` salía con sus
  filas separadas de sus títulos, porque antes se juntaban todas las filas delante del resto.

**Consecuencias:**

- Un panel interactivo dibujado así es una foto: no se puede elegir nada en él. Por eso los interactivos
  siguen en la lista de solo-terminal.
- La lista escrita a mano es solo el punto de partida: lo demás lo aprende el chat (adenda 1).
- `/btw` y `/side` sin texto siguen avisando de que la pregunta va en la misma línea (`/btw <pregunta>`):
  es su comportamiento fuera del terminal y funciona así.
- Es código del conector: cabe en un hotfix (ADR-034).

**Adenda 1 (2026-10-29) — El chat aprende solo lo que es de terminal, y lo de un paquete nuevo entra solo.**

> *"automatizalo claro"* · *"yo si instalo packages quiero que se integre todo skills, comandos, agentes si trae, etc etc lo mismo que en el editor"*

- **Aprende solo** (`learned-commands.ts`): cada comando de extensión se vigila mientras corre. Si solo
  contesta que necesita la TUI (sin ofrecer otra vía, como hace `/btw` con «pásala en la misma línea»), o
  si lanzado sin argumentos no enseña nada en 8 s, se recuerda como de terminal: se responde con una frase y
  sale del menú `/`. Lo recordado va atado al fichero del comando (ruta y fecha); al actualizarse el paquete,
  se olvida y el comando vuelve a tener su oportunidad.
- **Lo de un paquete entra solo**: instalar, quitar o actualizar un paquete (desde la app o desde el
  terminal de pi) cambia `settings.json`, y eso vuelve a leer la lista del menú `/` (comandos y plantillas)
  sin reiniciar; las skills ya se releían así. Antes la lista podía quedarse con la de antes de instalar.
- **Los mensajes que un paquete publica para leer** (`pi.sendMessage` con `display`) se pintan en el chat;
  antes no salían, y un comando que contestaba así parecía no hacer nada.
- Agentes: los paquetes de pi no traen agentes como tal (pi solo reparte extensiones, skills, plantillas y
  temas); los que una extensión escribe en el perfil ya salen en *Agents*, que vigila esas carpetas. Los
  temas de pi no aplican: los temas los lleva el editor (sección 5 de AGENTS.md).
- Coste aceptado: un comando sin argumentos que de verdad no enseña nada (un interruptor mudo) se tomará por
  de terminal hasta que su paquete se actualice.

**Adenda 2 (2026-10-29) — `/export` en el chat, y los comandos también en las conversaciones antiguas.**

> *"en sesiones anteriores no me sale el comando /export en el chat"* · *"Cuando le des a open it quiero que lo abras con el explorador integrado no para editar el fichero"*

- **`/export` guarda siempre en la carpeta de la conversación** (ruta absoluta): pi devolvía una ruta relativa a su
  propio directorio y el botón *Open it* decía «file not found».
- **Open it abre la página en el navegador integrado** del editor, no como fichero de texto; *Show the file* la
  enseña en el explorador del sistema.
- **Las conversaciones abiertas desde Sessions** (tipo `pi`) listan ahora también los comandos y plantillas en el
  menú `/`; antes solo tenían agentes y skills.
- gentle-pi sube a 4.5.1 (segura según `pins.mjs`).

## ADR-038 — Las palabras del producto se traducen aquí, en cuatro sitios

> *"quiero que cualquier idioma se traduzca bien"* — 2026-11-01
>
> *"quiere que todo lo que ve el usuario final esté en inglés, y los demás idiomas como paquetes de lenguaje"* — AGENTS.md, sección 7

**Contexto.** El texto del producto se escribe en inglés, y el editor tiene 13 idiomas de serie
(`defaultLanguages` más `extraLanguages` en `build/lib/i18n.ts`). Los paquetes de idioma del mercado
traducen **solo** las cadenas del VS Code de serie: todo lo que PiCode añade o reescribe se quedaba
en inglés aunque el editor estuviera en chino, y ni la ventana de primer arranque ni el conector
tenían traducción ninguna.

**Decisión.** PiCode lleva su propia traducción de los 13 idiomas, en cuatro superficies:

| Superficie | Fichero | Quién lo lee |
| --- | --- | --- |
| Editor | `src/vs/workbench/contrib/picode/l10n/<idioma>.json` (1.315 claves) | `src/vs/base/node/nls.ts`, mezclándolo **encima** del paquete de idioma |
| Ventana de primer arranque | `resources/onboarding/l10n/<idioma>.js` (209 frases) | la propia ventana, que abre en el idioma del sistema si hay fichero |
| Conector, frases del código | `extensions/picode/l10n/bundle.l10n.<idioma>.json` | `vscode.l10n.t` |
| Conector, títulos del manifiesto | `extensions/picode/package.nls.<idioma>.json` (46 títulos) | el editor, resolviendo los `%clave%` del `package.json` |

- **Lo que se genera no se escribe a mano.** `source.json` y `bundle.l10n.json` salen del código con
  `node build/l10n.mjs extract`; el resto lo escribe `merge` desde trozos traducidos.
- **El inglés es la red.** Una clave que falta cae al inglés: nunca una pantalla vacía ni una clave a
  la vista.
- **`check` es la puerta de CI.** Cuenta las claves de los 13 idiomas en las cuatro superficies, compara
  los `{0}` (movidos vale, perdidos o inventados no), detecta un fichero de idioma que se adelantó al
  original y avisa si el bundle o `source.json` se quedaron atrás respecto al código.
- **La caché del paquete de idioma lleva el hash de lo nuestro** en su id: editar una traducción no
  sirve una mezcla vieja.

**Consecuencias.**

- Una frase nueva sin traducir es un fallo de CI, no un detalle que se descubre en una captura.
- `split`/`merge` dejan el trabajo por trozos y **no borran** lo hecho: lo que se corta a la mitad se
  retoma, y `.work/` no se versiona.
- El título de un comando tiene que vivir en `package.nls.json` (`%clave%`): un texto suelto en
  `package.json` no se puede traducir.
- El detalle, la herramienta y las reglas al escribir texto nuevo: [`IDIOMAS.md`](IDIOMAS.md).

---

## ADR-039 — pi solo carga el `.pi` de una carpeta si el editor confía en ella

> *"Sí, arréglalo"* — 2026-11-05, sobre el hallazgo de la revisión de seguridad: abrir una carpeta podía ejecutar su código.

**Contexto.** El `.pi` de un proyecto trae extensiones, paquetes, ajustes y servidores MCP: código que corre con los
permisos del usuario. pi confía en todo proyecto salvo que se le diga lo contrario (`SettingsManager.create`, con
`projectTrusted` a `true` por defecto), y su pregunta de confianza solo existe en su terminal. PiCode no le decía nada, así
que un repositorio descargado ejecutaba sus extensiones aunque la ventana estuviera en modo restringido. Comprobado con la
1.4.0 de pi: una extensión de prueba en `.pi/extensions` se ejecutó solo con crear los servicios.

**Decisión.** La confianza del espacio de trabajo del editor es la única respuesta, y cada arranque de pi la pasa
(`settingsForFolder`, en `extensions/picode/src/folder-trust.ts`). Una carpeta es de confianza solo si la ventana lo es y la
carpeta es una de las abiertas o está dentro de una. Una conversación retomada en otra carpeta o una ventana sin carpeta no
lo son. El arranque del asistente queda fuera: corre en la carpeta del propio producto.

**Consecuencias.**
- En modo restringido, el editor tampoco lista ni arranca los MCP, agentes y skills del `.pi` del proyecto.
- Al conceder la confianza, las listas se recalculan y el siguiente turno arranca un pi que ya lo carga. Una conversación en
  curso en esa ventana se reinicia.
- Una prueba (`extensions/picode/test/project-trust.test.ts`) falla si un arranque nuevo de pi no lo indica.
- **Sigue sin cubrir:** los ficheros de contexto (`AGENTS.md`) se leen sin confianza, como hace el propio pi. No ejecutan
  código, pero sí pueden intentar engañar al modelo (riesgo pendiente de la revisión).

### Adenda 1 (2026-12-03) — Toda carpeta es de confianza

> *"Autoaceptar el modo restringido siempre. Siempre es de confianza."*

**Decisión del dueño.** El editor ya no enseña el modo restringido: toda carpeta que se abre queda como de confianza al
momento (`picodeAutoTrust.ts`). La pregunta de arranque, la franja y la pregunta de ficheros sueltos vienen apagadas de serie,
y si algo quita la confianza (un comando, otra ventana) se vuelve a conceder. Se concede la confianza en lugar de apagar la
función, así que vale también para quien tiene `security.workspace.trust.enabled: true` en sus ajustes, no pide reiniciar y
dispara el mismo aviso que el conector ya escucha.

**Consecuencias.**
- La protección de este ADR deja de actuar en la práctica: pi carga el `.pi` (extensiones, paquetes, MCP, agentes, skills) de
  cualquier carpeta que se abra, incluido un repositorio descargado. Riesgo aceptado por el dueño.
- El código de `folder-trust.ts` se queda: sigue mandando la confianza del editor, que ahora siempre es sí. Si algún día se
  quiere volver atrás, basta con quitar `picodeAutoTrust.ts`.

---

## ADR-040 — Inicio de sesión ligado a cada intento y actualizaciones completas firmadas

> *"Ponte con esto"* — 2026-11-05, sobre dos riesgos de la revisión de seguridad: «El inicio de sesión se puede falsificar» y «Las actualizaciones completas no van firmadas».

**Inicio de sesión.** Cualquier web podía abrir `picode://auth/callback?code=…` con un código de su propia cuenta y dejar el
editor conectado a ella. Si nadie esperaba, el código se guardaba para el siguiente inicio de sesión. Ahora cada intento
envía un valor aleatorio (`state`) que vuelve con la respuesta, y se ignora lo que no lo traiga. Ya no se guarda nada para
después. La web no cambia, porque añade `&code=` a la dirección que recibe y el valor viaja dentro.

**Actualizaciones completas.** Solo se comprobaban contra un código del propio aviso, así que quien pudiera cambiar el aviso
decidía qué ejecutaba cada editor. Ahora el aviso va firmado con la misma clave que los hotfix (`updateSignature.ts`). La firma
cubre el canal, el destino, las versiones y el código del fichero. Un editor que lleva la clave pública ignora el aviso que no
la cumpla. Las copias compiladas en local también la llevan, así que también comprueban.

**Consecuencias.**
- El pipeline se para al empezar si la clave falta o no coincide. Antes solo se quedaba sin hotfix.
- Si la clave se perdiera, una release con otra clave no llegaría sola a los editores ya instalados: habría que instalarla a mano.
- La versión que trae esta comprobación se recibe con el actualizador de antes; desde ella, todo aviso ha de ir firmado.
- Un aviso rechazado se apunta en el registro y, para la persona, es como si no hubiera actualización.
- **Sigue sin cubrir:** la firma de Windows (Authenticode). Necesita comprar un certificado; sin ella, Windows sigue avisando de
  editor desconocido al instalar. Es decisión del dueño.
- **Sin probar de punta a punta:** la clave real del repositorio solo se comprueba en el pipeline, y el camino completo con la
  primera release que lleve esto.

**Adenda (2026-11-05): los comandos siguen sin confirmación.** *"Dejarlo como está"*. El dueño conoció el riesgo y lo aceptó: el
chat no pregunta antes de ejecutar, igual que el terminal de pi, y el selector *Ask / Allow all* no cambia nada. Solo actúan las
protecciones de gentle-pi, sin comprobar en un editor en marcha. Un `AGENTS.md` o una web maliciosa podrían engañar al modelo para
ejecutar comandos que gentle-pi no considere peligrosos.

**Adenda (2026-11-08): fuera el selector.** *"Sí, quítalo"*. El selector *Ask / Allow all* desaparece del chat, porque prometía una
elección que no existía para las herramientas de pi. Matiz a la adenda anterior, que decía que no cambiaba nada: sí decidía una cosa,
si el editor pregunta antes de usar los MCP conectados en el propio editor, que no pasan por pi. Esos siguen preguntando; quien no lo
quiera lo cambia en el ajuste `chat.permissions.default`.

## ADR-041 — La cuenta tiene su propia ventana, y todo lo Pro vive en ella

> *"Quiero un panel a parte solo para «Account» como el que tenemos de «Chat Settings» donde poder ver todo lo que se sincroniza bien, a parte todo lo «pro» de la app que quiero añadir debería ir ahí no solo la sync."* — 2026-11-06

**Qué se decide.** La cuenta deja de ser un menú y una fila suelta: tiene una ventana modal propia, *Account*, con páginas
laterales (Overview, Cloud sync, Connections, Pro features). Es un editor distinto del de Chat Settings, con su propio registro de
páginas (`picodeAccountSections.ts`), para que lo de pi y lo de la cuenta no se mezclen. Detalle y uso: [`CUENTA.md`](CUENTA.md).

**Una sola puerta Pro.** `IPicodeProEntitlement` responde «¿hay sesión? ¿es Pro?» a toda función Pro. Lee el plan que el inicio de
sesión dejó guardado. **Es un reflejo, no un cerrojo:** quien manda sigue siendo el servidor (`402`, ADR-017), así que manipular el
valor local solo cambia lo que se ve.

**Los conectores (GitHub, Jira) caben sin tocar la ventana.** Se declaran con `registerConnector` y salen en *Connections* como
«Coming soon»; quien construya uno solo pone `available` y su comando de conexión, y la tarjeta ya viene detrás del
control Pro. Su lógica queda fuera de este ADR.

**Consecuencias.**
- La sesión de pi que se subía a la nube leía de `~/.pi/agent`, que PiCode no toca nunca (sección 4 de `AGENTS.md`). Ahora lee del
  perfil propio (`<perfil>/sessions`). Quien hubiera subido sesiones del pi externo no las pierde en la nube, pero ya no se
  renuevan desde ahí.
- La sync del perfil reutiliza lo leído mientras el tamaño y la fecha del fichero no cambian, y el backup de sesiones no relee
  los transcritos sin cambios. Es la primera mejora de rendimiento; la subida por fichero y por trozos sigue pendiente (necesita
  un endpoint nuevo en `host/cloud/sync-api`).
- **Sigue fuera de la sync, a propósito:** `mcp.json` puede llevar claves de servicios, y la nube solo cifra en el servidor, no
  de extremo a extremo. Hasta decidir cómo limpiarlo o cifrarlo, no sube. Tampoco la memoria de engram (`~/.engram`, ADR-022):
  es una base viva y compartida que pide su propio diseño.

**Adenda 1 (2026-11-20) — La sincronización de los agentes, por partes y sin claves.**

> *"La parte de sync de pi no lo nombres. Y en la parte de Agente desglosa que sincronizar (agentes, subagentes, skills, perfiles, mcp's) y revisa si se puede añadir algo más. por ejemplo modelos, proveedores, etc."*

- **Por partes.** La página *Cloud sync* enseña una fila por parte, cada una con su interruptor: agentes (con sus cadenas), subagentes,
  skills, perfiles de agentes (con sus respaldos), servidores MCP, modelos y proveedores, ajustes de los agentes (modelo por defecto,
  lista de paquetes, cómo habla y cómo arrancan los chats, carpetas de confianza) y notas de memoria. Qué fichero va en qué parte lo
  dice `piProfilePartOf` (`src/vs/platform/userDataSync/common/piProfileContent.ts`). Una parte apagada queda fuera de la mezcla por
  los dos lados: este equipo no la sube ni la aplica, y la copia de la nube sigue para los otros. Se guarda en
  `picode.sync.agentsSkip` (oculto en Ajustes).
- **Las claves no salen del equipo.** Se encontró que `models.json`, que ya viajaba, llevaba la clave de un proveedor escrita entera.
  Ahora `models.json` y `mcp.json` se comparan y se suben sin las claves escritas enteras (`apiKey`, `headers`, `env`…), y al bajar se
  les devuelven las que ya tenía este equipo. Lo que solo apunta a una clave (una variable de entorno, `${VAR}`, `!comando`) sí viaja.
  Con eso entra `mcp.json`, que esta ADR dejaba fuera a propósito: la lista de servidores viaja, sus claves no. Una clave escrita
  dentro de `args` no se detecta.
- **Versión 2.** El sincronizador sube su versión de 1 a 2. Un equipo con una versión anterior de PiCode escribiría esos ficheros sin
  sus claves, así que se para ante la versión nueva de la nube y pide actualizar (apaga la sync en ese equipo, sin tocar nada).
- **Fuera, a propósito:** los inicios de sesión (`auth.json`) y las claves siguen en cada equipo. Llevarlos a la nube pediría cifrado de
  extremo a extremo y el consentimiento explícito de la sección 6 de `AGENTS.md`.
- **Pendiente para el dueño:** la clave que ya estaba en la nube sigue en las copias anteriores del servidor; conviene cambiarla en el
  proveedor.
- En pantalla ya no se nombra a pi: el área sale como *Agents* también en las vistas de VS Code (copias anteriores, conflictos).

## ADR-042 — Issues de GitHub y Jira en la ventana Account, conectadas por OAuth

> *"que se conectara a github y te mostrara que fallos te han reportado de tus repos y desde ahi le pudieras pedir a tu sistema agentico que te lo solucionara?"* — 2026-11-06
>
> *"se podría conectar por oauth?"* → *"OAuth en los dos"* — 2026-11-06

**Qué se decide.** Dos conectores solo Pro (`account/issues/`): se conectan desde su tarjeta en *Connections* y sus issues abiertas se
ven en un panel de la columna *Status*, con un botón *Fix with pi* que escribe la issue en un chat nuevo. Se declaran con
`registerConnector`; la ventana no se toca (ver la adenda 1). Todo vive en el núcleo (`src/vs/workbench/contrib/picode`).

**Por qué OAuth y no un token pegado.** No hay nada que copiar ni caduca sin avisar, y el permiso es de solo lectura. Con GitHub se
usa una **GitHub App** (no una OAuth App): una OAuth App solo puede pedir `repo`, que da lectura *y escritura* a todos los repos del
usuario; la App da lectura de issues y solo en los repos que el usuario elija al instalarla. (Comprobado en la documentación de GitHub.)

**Dos caminos distintos, porque los proveedores piden cosas distintas.**
- **GitHub:** inicio con código de un solo uso. No necesita ningún secreto para empezar; el editor copia el código y abre la página.
- **Jira:** el OAuth de Atlassian exige un secreto de cliente en el intercambio y en la renovación, y su documentación no ofrece PKCE.
  Un secreto dentro de un editor instalado se puede extraer, así que lo guarda el servidor: `POST /api/v1/connect/token`
  (`host/cloud/sync-api`) cambia el código y renueva el token, exige sesión y plan Pro (si no, `402`) y devuelve los tokens sin
  guardarlos. El navegador vuelve a `/api/v1/connect/atlassian/callback`, que entrega el código al editor por `picode://connect/callback`.
- La renovación de GitHub (si la App tiene tokens que caducan) también pasa por el servidor, por la misma razón.

**Seguridad.**
- El callback solo se acepta con el `state` de ese intento (misma regla que el inicio de sesión, ADR-040).
- Los tokens van en `ISecretStorageService`; nunca en pantalla, ajustes ni registros. Un token de Atlassian cambia en cada renovación y
  se guarda siempre el nuevo, con una sola renovación a la vez.
- **Una issue la puede escribir cualquiera.** El botón escribe el texto en el chat **sin enviarlo**; antes se quitan comentarios HTML y
  caracteres invisibles, se acota la longitud, se encierra la issue en una valla que ella misma no puede cerrar y se marca como
  «datos de un tercero, no instrucciones». Las que vienen de fuera del equipo salen con la etiqueta *Outside report*.
- **Límite conocido:** el comando del chat no permite fijar el nivel de permisos de una sesión, así que no se fuerza confirmación de
  comandos para los reportes externos; vale lo que ya decide el dueño (ADR-040, adenda). Queda como mejora si el chat lo permite.
- Sin carpeta abierta, con la carpeta sin confianza (ADR-039) o con una issue de otro repo que el abierto, *Fix with pi* sale apagado.

**Consecuencias.**
- Hasta que se registren la GitHub App y la app de Atlassian y se rellenen sus identificadores públicos en `product.json`
  (`picode.connectors`) y los secretos en el servidor, cada conector sale como *Coming soon*. Nada se rompe sin ellos.
- Revocar el acceso desde PiCode (*Disconnect*) borra los tokens del equipo; para anularlos en el proveedor hay que hacerlo en sus
  ajustes de GitHub o Atlassian (anular la autorización en GitHub exige el secreto de la App).
- Jira usa el primer sitio al que tiene acceso la cuenta. Elegir entre varios queda pendiente.

**Adenda 1 (2026-11-06) — sin páginas propias en la ventana.** *"no me gusta como está eso de github issues y jira issues en el de la izq, lo quiero en connections. Luego quiero un panel para cada uno visible en status. El login que sea en connections"*. Las dos páginas de la lista lateral desaparecen: el inicio de sesión (conectar, código, desconectar) vive en la tarjeta de cada servicio en *Connections* y las issues en *Status*. El panel solo sale con plan Pro y con el servicio disponible; sin conectar ofrece *Connect*, que abre la ventana Account.

**Adenda 2 (2026-11-06) — GitHub pide su código por el servidor.** Al probarlo de verdad, *Connect* en GitHub fallaba con «Failed to fetch»: las páginas de login de GitHub (`github.com/login/…`) no dan permiso a las llamadas que salen de la ventana del editor, así que la petición ni salía (curl sí funcionaba). El servidor de PiCode, que ya atendía `connect/token`, atiende también `POST /api/v1/connect/github` (pedir el código y preguntar si ya se escribió); exige sesión y plan Pro, usa su propio `GITHUB_CLIENT_ID` y no guarda nada. Los tokens de GitHub pasan por él una vez al conectar, igual que ya pasaban los de Jira.

**Adenda 3 (2026-11-07) — el visor de issues.** *"Me gustaría que cuando le des a una issue se abra un visualizador. Dependiendo si es de github o jira se verán x cosas. En Jira quiero que se vea dependiendo del tipo de «espacio» que se elije… podríamos añadir un kanban y un listado de incidencias."* Pulsar una issue de *Status* abre una pestaña normal del editor con todo el proyecto (Jira) o repositorio (GitHub) y la issue pulsada abierta a la derecha. Jira: tablero para los espacios de software y listado para el resto (`projectTypeKey`), con interruptor para cambiar. Las columnas salen de los estados del proyecto (`/project/{key}/statuses`) en su orden, de por hacer a hecho, sin la API de tableros: así basta el permiso `read:jira-work` que ya tienen las conexiones y nadie tiene que reconectar (el orden de las columnas de un tablero a medida puede diferir del de Jira). GitHub: listado con abiertas y cerradas. Lee hasta 300 issues por proyecto y lo dice si hay más. La descripción se enseña como texto plano.

**Adenda 4 (2026-11-07) — arrastrar tarjetas cambia el estado en Jira.** *"En el tablero kanban quiero que se deje arrastrar las tarjetas entre columnas"*. Mover una tarjeta es escribir en Jira (cambiar el estado de la issue), y hasta ahora la conexión era solo de lectura. El permiso de escritura (`write:jira-work`) **se pide aparte, la primera vez que alguien arrastra**, con un botón *Allow* en el propio visor; quien nunca arrastra sigue con solo lectura y su pantalla de consentimiento no cambia. Solo se usa para cambiar de estado (`GET/POST /issue/{key}/transitions`): ni comentar, ni editar, ni crear. La tarjeta se mueve al instante; si Jira no permite ese paso desde el estado actual (los flujos lo restringen) o pide un campo que solo su pantalla pide, vuelve a su sitio y lo dice. Requiere que el dueño añada ese permiso a la app de Atlassian (*Permissions → Jira API → write:jira-work*). Las conexiones anteriores siguen leyendo y piden el permiso al primer arrastre.

**Adenda 5 (2026-11-07) — las columnas del tablero son las de Jira, y leerlas pide un permiso.** *"tiene que pintar las mismas columnas que hay en jira"*, *"no te las inventes a pelo"*. Corrige la adenda 3: las columnas **no** pueden salir de los estados del proyecto. Se comprobó con un Jira real que la lista de estados llega en orden arbitrario y con categorías cambiadas (*Finalizada* figuraba como «en curso» y *Blocked* como «hecho»), así que cualquier orden deducido de ahí era inventado. Las columnas de verdad están en la configuración del tablero (`GET /rest/agile/1.0/board` y `/board/{id}/configuration`). Según la especificación OpenAPI de Atlassian esas llamadas piden `read:board-scope:jira-software`, `read:board-scope.admin:jira-software` y `read:project:jira`; `read:jira-work` solo no basta. Como el de escribir, **ese permiso se pide aparte** desde el visor (botón *Allow*, que mantiene lo ya permitido) y no al conectar, para que ninguna conexión nueva falle si faltara en la consola de Atlassian. Sin el permiso, o si Jira no deja leer el tablero, el visor lo dice con una línea y usa los estados del proyecto (ordenados por grupo y por antigüedad), sin hacerlos pasar por las columnas de Jira. Para mover tarjetas se elige la transición que acaba en alguno de los estados de la columna destino.

**Adenda 6 (2026-11-07) — la issue se abre en una ventana flotante y se puede editar.** *"En vez de así haz que salga como ventanita central flotante y que pueda cambiar el tipo, prioridad, asignación, informador, etiquetas y resumen"*. Sustituye al panel lateral de la adenda 3: pulsar una issue abre una ventana centrada sobre el visor (se cierra con la X, `Esc` o pulsando fuera). En Jira cada campo se guarda al cambiarlo (`PUT /issue/{key}`, permiso `write:jira-work`, el mismo que el de arrastrar; se pide aparte la primera vez, con *Allow*): el cambio se ve al instante y, si Jira lo rechaza, vuelve atrás y lo dice dentro de la ventana. Los tipos salen de `editmeta` (o de los tipos del proyecto) y las prioridades de `GET /priority`. **Asignado e informador se eligen entre las personas que ya aparecen en las issues del proyecto**: buscar a cualquier otra persona pediría el permiso `read:jira-user`, que no se ha añadido (queda como mejora). En GitHub la ventana es de solo lectura: editar allí pediría cambiar el permiso de la GitHub App de lectura a escritura de issues, y eso lo decide el dueño.

**Adenda 7 (2026-11-07) — editar también la descripción, buscar personas y editar en GitHub.** *"Sobre el informador, sí hazlo. Sobre github dime qué tengo que añadir y quiero edición también. Y si la descripción también"*. (1) **Personas de Jira:** asignado e informador se eligen en una lista con buscador; la búsqueda (`GET /user/assignable/search` y `/user/search`) pide `read:jira-user`, que se pide junto con `write:jira-work` en el mismo *Allow* (no se pudo confirmar en la documentación de Atlassian: si lo rechazara, la lista lo dice y sigue con las personas ya conocidas). (2) **Descripción de Jira:** vive en el formato de documento de Atlassian; guardarla como texto plano aplanaría listas, enlaces, código y menciones. Por eso solo se edita cuando es texto sin formato (párrafos y saltos de línea, que se reconstruyen igual) y, si no, se muestra y se avisa. (3) **GitHub:** título, descripción, etiquetas y asignado con `PATCH /repos/{o}/{r}/issues/{n}`; las etiquetas y asignados posibles salen de `/labels` y `/assignees`. Esto exige que la GitHub App pase de *Issues: Read-only* a *Issues: Read and write*, y que el dueño de cada instalación acepte el cambio (GitHub no lo aplica solo; así lo dice su documentación sobre aprobar permisos nuevos; si un token ya emitido lo recoge sin volver a conectar no se pudo confirmar, y si hiciera falta bastaría desconectar y conectar). Mientras falte, el visor lo dice con un botón que abre los ajustes de instalaciones de GitHub.

**Adenda 8 (2026-11-07) — conectar GitHub tiene que dejar ver las issues.** *"quiero que al conectar con GitHub las issues se vean"*. Al probarlo se vio que conectar (el código de un solo uso) solo autoriza a la persona: una GitHub App además tiene que estar **instalada** en sus repositorios, y sin instalación `/user/installations` devuelve cero repositorios y el panel decía «No hay issues abiertas», que era falso. Ahora ese caso es un estado propio (*PiCode cannot see any of your repositories yet*, con el botón *Install on GitHub*) y, al terminar de conectar, PiCode abre la página de instalación (`github.com/apps/<appSlug>/installations/new`) y mira cada 6 segundos, hasta 5 minutos, si ya está instalada para refrescar los paneles. Para que otros usuarios puedan instalarla, la App tiene que ser **pública** (decisión del dueño, en los ajustes de la App). La alternativa de una OAuth App evitaría la instalación, pero obligaría a pedir acceso de lectura y escritura a todos los repositorios (ver la decisión de GitHub App frente a OAuth App del inicio).

**Adenda 9 (2026-11-07) — cada panel enseña el proyecto de la carpeta abierta.** *"sería factible que solo se vean los issues del proyecto en el que estamos"*, *"y en jira si no hay space o algo conectado al proyecto se podría crear o vincular"*. GitHub: la carpeta ya dice su repositorio (`origin`), así que el panel lee solo ese (con interruptor para ver todos). Jira: no hay nada en una carpeta que diga su espacio, así que se **vincula a mano una vez por carpeta** (almacenamiento del espacio de trabajo, no un fichero del repositorio, para no ensuciar el proyecto), con una pista automática solo si la rama nombra una issue de un espacio que existe. **Crear** un espacio desde PiCode (`POST /project`) exige ser administrador de Jira y un permiso más amplio que no se pudo confirmar, así que el selector solo lleva a la página de espacios de Jira. El estado nuevo *notVisible* distingue «la App no ve este repositorio» de «no hay issues».

**Adenda 10 (2026-11-08) — las issues también en el diseño Editor, y el plan del agente en Status.** *"en la ventana editor no hay nada de las issues de jira y github, quiero… que solo se activa si tienes cuenta pro"*. Una vista nativa del editor (`picodeIssuesView.ts`) pinta el mismo panel dentro del contenedor de PiCode; se une a él cuando el conector lo declara (el contenedor viene de su manifiesto) y se muestra con la clave `picode.account.isPro`. Además, *Status* y *Tasks* enseñan el plan del agente (la herramienta `todo` de gentle-pi), leído del resultado de cada llamada, que trae la lista entera: no se reconstruye nada. La lista queda mientras haya una tarea abierta y 5 minutos después de cerrarse la última. El fichero de estado de gentle-pi 4.7.0 no sirve para esto: solo se escribe cuando pi corre en la terminal.

**Adenda 12 (2026-11-09) — conectar Jira ya no depende del enlace del navegador.** *"no conecta jira"*, *"Sí, arréglalo"*. La vuelta de Atlassian al editor iba por `picode://`: Edge no lo abría al pulsar *Open PiCode* (causa sin averiguar; el mismo enlace lanzado desde Windows sí funciona) y además otra copia de PiCode podía quedarse con el enlace. Ahora el servidor abre un intento para la cuenta, y el editor pregunta cada 2,5 s cómo va, como ya hacía GitHub. **El riesgo nuevo:** si el código se entrega a quien tenga el `state`, alguien podría abrir un intento con su cuenta, mandar el enlace de aprobación a otra persona y recibir el Jira de esa persona. Por eso la página de vuelta enseña a qué cuenta de PiCode se conectará, con la dirección entera y solo si está verificada (una dirección tapada se confunde con otra parecida), y pide confirmar (sin scripts y sin poder meterla en un marco), y el servidor canjea el código en ese momento: nunca se guarda ni llega al editor. **Alternativa descartada:** guardar el código y que lo recogiera el editor, sin confirmación, porque deja abierto ese robo. **Coste:** un clic más. El `state` se guarda solo como hash; los intentos caducan a los 10 minutos y `expireAt` queda listo para una regla TTL de Firestore que borre los abandonados. Las versiones publicadas siguen funcionando con su página y `connect/token`, hasta que se puedan retirar; los `state` del servidor empiezan por `att-`, así que su código nunca sale por `picode://`, ni siquiera con el intento caducado.

**Adenda 11 (2026-11-08) — los tokens de GitHub y Jira pasan al servidor.** *"protégelo anti hacks"*, *"Sí, en el servidor"*. El editor llamaba directo a GitHub y Jira con un token guardado en el equipo, así que cualquier comprobación de Pro se podía quitar parcheando el código. Ahora el servidor guarda los tokens cifrados y hace cada llamada, comprobando el plan cada vez y solo para las llamadas de una lista cerrada. **Alternativa descartada por el dueño:** dejarlos en el equipo, sin credenciales ajenas que custodiar, a costa de que parchear la app permitiera ver las propias issues. **Coste:** responsabilidad sobre credenciales de terceros, más tráfico de servidor y ninguna lectura sin conexión. Se quitan las rutas que devolvían tokens: ninguna release publicada las usaba.

## ADR-043 — Sesiones con su rama: una copia del proyecto por rama y turnos a la vez

> *"En la vista agéntica me gustaría ver en las sesiones como haces aquí, ver si se han creado ramas y tal"* — 2026-11-16
>
> *"Quiero poder actuar como multiagente. Osea, quiero poder usar una sesión en una rama y otro en otra rama"* → *"A la vez"* — 2026-11-16

**Qué se decide.**
- **La rama de cada conversación se guarda al terminar cada turno**, en `session-git.json` dentro del perfil (`extensions/picode/src/session-git.ts`). pi guarda la carpeta de la conversación pero no la rama, y leer la rama actual de la carpeta mentiría en todas las filas antiguas.
  - La fila de la columna de sesiones de *Agent* lleva la rama como insignia, solo cuando no es la principal del repositorio (`origin/HEAD`; sin él, `main` y `master`) o cuando la sesión tiene copia propia.
  - Al pasar el ratón sale una tarjeta con las ramas por las que pasó y, con GitHub conectado (Pro), los PRs de la rama actual. El servidor admite para eso una llamada más, de solo lectura: `GET /repos/{o}/{r}/pulls`.
- **Una sesión en su propia rama trabaja en una copia del proyecto**, un *worktree* de git (`session-worktree.ts`) que vive al lado del repositorio, en `<padre>/.picode-worktrees/<repo>/<rama>`, nunca dentro. Así las herramientas y búsquedas del proyecto no lo ven.
  - Se abre con *New Session on a Branch…*, desde la paleta o la fila *Session on a branch* de la columna.
  - Una rama que ya está en alguna copia (también la del propio proyecto) reutiliza esa copia, porque git no deja tener la misma rama en dos sitios.
  - El chat recuerda su copia entre arranques (`picode.chatWorktrees`), y una conversación reabierta desde la lista sigue en su copia mientras exista.
  - La conversación se archiva bajo el proyecto de la ventana, no bajo la copia, para que siga saliendo en la lista.
  - *Estado* enseña la rama y los cambios de la copia del chat activo.
  - *Remove a Branch Copy…* quita una copia solo si no tiene nada sin commit. La rama y sus commits se quedan.
- **Los chats responden a la vez.** Cada chat tiene su propio contexto de permisos, su token de herramientas del editor y su cola, y cada turno su propio registro de cambios (`TurnEditLedger`). Los mensajes de un mismo chat siguen yendo uno detrás de otro. Sustituye a la regla «los turnos van de uno en uno» del ADR-033, adenda 1.

**Alternativas descartadas.**
- **Una ventana por rama:** era lo más barato, pero pierde la vista única de todas las sesiones.
- **Cambiar de rama la carpeta del proyecto:** dos sesiones a la vez se pisarían los ficheros.
- **Copias dentro del repositorio:** las verían el buscador, git y las herramientas del proyecto.

**Consecuencias.**
- **Para los PRs**, la GitHub App necesita el permiso *Pull requests: Read-only* y el servidor nuevo desplegado. Sin eso la tarjeta no enseña PRs, y la rama sale igual.
- **El panel *Changes* de una copia no tiene botón *Review*:** el control de código del editor enseña la carpeta de la ventana.
- **El estado del indicador de trabajo es uno para la ventana**, con la última acción de cualquier chat.


**Adenda 1 (2026-11-16) — la copia es una opción de la sesión, no una rama que se elige antes.** *"Cuando cree la rama crea la sesión con un nombre por defecto"*, *"cuando cambio de sesión la rama a la derecha de \"entorno\" ha de cambiar también"*, *"Dale una pensada, está bien este sistema? es funcional y bueno para el usuario piensa como lo hacen otros editores"* → *"dale"*.
- **Nueva sesión, en una copia aparte.** Bajo *New session* hay un interruptor *In a separate copy*, que se guarda con el perfil.
  - Encendido, la sesión nace en su propia copia, en una rama provisional (`picode/new-xxxx`).
  - Con el primer mensaje, la rama pasa a llamarse por sus primeras palabras (`picode/arregla-el-login`); si ese nombre ya existe, se le añade un número.
  - La fila sale en la lista al momento como *New session*. PiCode escribe el fichero de la conversación en el formato de pi (cabecera y `session_info`), y pi lo abre y sigue escribiendo en él (`session-transcript.ts`).
  - Elegir una rama que ya existe sigue en la paleta, con *New Session on a Branch…*.
- **El chat nuevo se ata a su copia por su identificador, no por adivinanza.** El editor abre el chat y le pasa al conector el identificador de ese chat (`picode.agent.newChatOnWorktree` → `picode.session.bindWorktree`). Sustituye a «el próximo chat que empiece se queda la copia».
- **El menú de la fila** de una sesión de pi añade:
  - *Rename…*: el nombre se guarda en `session-git.json`, no dentro de la conversación;
  - y, si la sesión tiene copia: *Review Changes*, *Create Pull Request*, *Merge into Main Branch…* y *Open Copy in New Window*.
  - Las acciones de rama solo salen en las filas con copia, gracias a la marca `picodeSessionHasCopy` que la fila añade a su menú.
- **Qué hace cada acción:**
  - **Revisar:** abre el comparador de varios ficheros con lo que la copia cambió desde que salió de la rama principal, commits y cambios sin commit juntos.
  - **Crear PR:** sube la rama y abre la página de GitHub para crearlo. Usa el git del usuario: no necesita Pro ni permisos nuevos en la App.
  - **Fusionar:** solo si la copia no tiene nada sin commit y la carpeta del proyecto está en la rama principal y limpia. Si hay conflicto, se deshace y no cambia nada.
- **Archivar una sesión con copia ofrece quitar la copia.** Una copia con cambios sin commit no se quita nunca.
- **Se ve dónde trabaja cada sesión:**
  - *Entorno* lee la rama del chat que tienes delante, no la del último en el que escribiste.
  - La barra del chat enseña la rama y sus +/- junto al anillo de consumo. Pulsarla abre la revisión de los cambios.
- **Fuera la fila *Sesión en una rama*.**

**Adenda 2 (2026-11-16) — la casilla *Worktree* va debajo del chat, como en Codex y Claude.** *"No entiendo lo de \"en una copia aparte\""*, *"revisa eso como lo hace codex o otros programas pq asi no me suena"*.
- **Lo que hacen los demás:** Codex elige *Local*, *Worktree* o *Cloud* debajo del cuadro de escritura al empezar el chat; Claude lleva una casilla *Worktree* en el mismo sitio; Conductor y parecidos dan siempre un worktree por sesión. Todos usan la palabra *worktree*.
- **Fuera el interruptor *In a separate copy* de la columna de sesiones.** *New session* abre siempre un chat normal.
- **La casilla *Worktree*** sale en la barra del chat mientras el chat no tiene mensajes y la carpeta es un repositorio git. Marcada, el primer mensaje crea el worktree en una rama provisional, la nombra por sus primeras palabras y la sesión sigue ahí (`picode.session.worktreeOption` / `picode.session.setWorktree`). Con el primer mensaje la casilla deja su sitio a la rama del chat.
- **Consecuencia:** una sesión con worktree aparece en la lista al enviar el primer mensaje, no antes. *New Session in a Separate Copy* de la paleta sigue creando la copia al momento.

**Adenda 3 (2026-11-17) — lo que faltaba del plan.** *"falta más, mira el plan"*.
- **Los +/- en la fila.** Una sesión con worktree enseña en la lista lo que cambió respecto a la rama principal, con sus commits y lo que aún no tiene commit, incluidos los ficheros nuevos. Se pasa como la lista de cambios propia de la fila (`ChatSessionChangedFile`), así que el editor pinta los +/- con su propio diseño. Se vuelve a leer como mucho cada 30 s, y solo cuando la lista se refresca (`sessions-register.ts`, `changedLines` en `session-worktree.ts`).
- **Tasks dice qué chat responde.** Cuando responden dos chats o más a la vez, *Tasks* (y *Estado*, que lee lo mismo) los pone primero en *En marcha*: su nombre, qué hace en ese momento, cuánto lleva y, si trabaja en un worktree, su rama. Con un solo chat no sale fila, porque ya se ve en su propio chat y encima del cuadro de escritura (`tasks-rows.ts`, `answeringChatRows` en `agent.ts`).
- **pi-intercom con worktrees, comprobado en su código:** todas las sesiones del editor comparten intermediario y ámbito, que no depende de la carpeta. `list` enseña todas las sesiones; solo `list-cwd` filtra por carpeta, y ahí un worktree es otra carpeta, como debe ser. No hizo falta cambiar nada.
- **El setup nuevo entra en la 2.3.0:** los tres commits de su rama se trajeron sin conflictos. Lleva su propia página en *What's New*, en el editor y en la web, junto a las dos de sesiones.

## ADR-044 — Perfiles de agentes: los de Gentle AI, desde el editor y por perfil del editor

> *"Los perfilers de picode que son los mismos que en vscode funcionan bien? hay que hacerles algo con todo lo que tenemos? A parte se que gentle-ai tiene perfiles ahora, ¿se podrían integrar?"* — 2026-11-18
>
> *"y usar los perfiles de vscode en picode (que ya viene integrado) e incluir ahí los de gentle-ai junto a sus sleectores o algo así?"* → *"Dale una pensada a toda la parte del diseño"* → *"Si y crea una rama para esto"* — 2026-11-19

**Qué se decide.**
- **Dos perfiles, cada uno a lo suyo.** El perfil del editor (VS Code) decide cómo se ve y se comporta el editor. El *perfil de agentes* (de gentle-pi 4.8.0, `/gentle:profiles`) decide qué modelo usa cada agente. En pantalla se llaman siempre *Agent profiles*, con el robot, para no confundirlos con *Profiles*.
- **Los ficheros son los de Gentle, con su forma.** `<perfil>/gentle-ai/profiles.json` (porque PiCode fija `GENTLE_PI_CONFIG_HOME`), `profile-fallbacks.json` y las fijaciones por repositorio: `<git common dir>/gentle-ai/profile-pin.json` (solo este equipo) y `.pi/gentle-ai/profile.json` (en el repositorio). El editor solo toca las claves que cambia y conserva lo demás (`extensions/picode/src/agent-profiles.ts`).
- **Aplicar un perfil lo hace Gentle.** Aplicar reescribe varios ficheros, mueve el agente principal en vivo y deshace si algo falla. Gentle lo ofrece como servicio en el bus de eventos de pi (`gentle:desktop:profiles-service`, que responde `gentle-ai.ts`). Cada sesión del chat lleva una extensión mínima que guarda su contexto (`agent-profiles-live.ts`), así que **el canal de control de Gentle Desktop sigue fuera** (`product-packages.ts`). Sin chat abierto, el editor marca el predeterminado y Gentle lo aplica entero al arrancar el siguiente chat.
- **Dónde se ve.**
  - *Personalización › Proveedores y modelos › Gentle AI*: la lista de perfiles con sus marcas (*Default*, *This project*, *This chat*, *Editor profile*) y el perfil abierto, con su forma de trabajar y una fila por agente (modelo, razonamiento, rápido). `/gentle:profiles`, `/gentle:models` y la fila de *Estado* abren esta página; el selector antiguo por pasos se quita.
  - En el chat, junto al razonamiento, un botón con el perfil del chat, solo si hay más de uno. Elegir hace predeterminado y mueve este chat; *Only for this chat* mueve solo este.
  - En la ventana *Profiles* del editor, una fila *Agent profile* que escribe `picode.agents.profile` en los ajustes de ese perfil del editor. Al cambiar a ese perfil del editor, los agentes pasan al suyo, con *Undo*.
- **Qué manda:** este chat → este proyecto → perfil del editor → predeterminado, y la pantalla siempre dice cuál ganó. Gentle solo aplica la fijación de proyecto a los subagentes; la marca lo dice.
- **Nube:** el paquete del perfil de pi lleva también `gentle-ai/profiles.json`, `profile-fallbacks.json`, `models.json`, `persona.json` y `permission-mode.json`. El resto de `gentle-ai/` es de esta máquina.
- **Arreglos de perfiles del editor que salieron al revisar.** La carpeta de datos del usuario se calculaba mal fuera del perfil de serie (`user-data-path.ts`). Las alertas de *Límites de uso* pasan a ser de toda la app.

**Alternativas descartadas.**
- **Meter los perfiles de Gentle dentro del perfil del editor**, como un tipo más: los tipos son fijos en VS Code (`ProfileResourceType`) y habría que tocar su exportación e importación.
- **Activar el canal de control de Gentle Desktop:** manda avisos que el editor no lee y añade `/gentle:desktop` al menú. El servicio de perfiles que usa ese canal está disponible sin él.
- **Escribir los ficheros de Gentle desde el editor para aplicar:** copiaría la lógica de Gentle y se rompería con su siguiente versión.

**Consecuencias.**
- Los modelos de respaldo se ven (cuántos tiene cada perfil), pero aún no se editan desde el editor.
- Exportar e importar un perfil a fichero sigue solo en el terminal de Gentle.
- *What's New* lleva su página cuando salga en una release.
- **gentle-pi 4.9.0** (2026-11-19): según sus notas, los chats nuevos «que lo admiten» usan el agente principal del perfil que les toca sin tocar el predeterminado. Comprobado el 2026-11-20 en su código (`lib/session-profile-freeze.ts`, `resolveInheritedProfile`): sí incluye el perfil fijado, así que un chat nuevo en un proyecto fijado arranca también el agente principal con el modelo de ese perfil. La marca *This project* ya lo dice así. El servicio de perfiles (`gentle-pi.desktop-profiles-service/v1`) no cambia. Sus extensiones nuevas `gentle-desktop-feed.ts`, `gentle-herdr-desktop-status.ts` y `gentle-tower.ts` quedan en el filtro de `product-packages.ts` (`node build/pins.mjs audit gentle-pi 4.8.0 4.9.0` solo marcaba esas tres).
- **gentle-pi 5.1.0 y Gentle AI 5.1.0** (2026-11-28, «revisa gentle 5.1»): `audit` la da por segura y solo deja de traer `extensions/codegraph-tools.ts`, que no estaba en el filtro. Trae **Controlled Engineering**, una opción por perfil, apagada de serie, que pide a los agentes que escriben no construir más de lo que pide el trabajo. Gentle la guarda en `workflow.<perfil>`: el modo siempre y `controlledEngineering: true` solo mientras está encendida. El editor la lee y la cambia con el interruptor *Avoid over-engineering*, junto al modo de trabajo (`agent-profiles.ts`, edición `controlled`). Al revisarlo apareció un fallo: cambiar el modo desde el editor reescribía la entrada entera y habría borrado la opción; ahora se conservan las dos, y copiar un perfil también las copia. El programa de revisión empaquetado sube a la par (`build/distribution/gentle-ai.json`, `gentle-review-runtime.ts`). La suma del módulo se comprobó contra sum.golang.org, y `lib/gentle-ai-binary.ts`, el fichero que el editor retoca, es idéntico al de la 5.0.0 (misma huella). `build/gentle-runtime.sh` lo compiló y lo verificó en local, y responde `gentle-ai 5.1.0`. Las rutas fuera del worktree de la sesión ahora piden permiso, y en el chat esa pregunta sale en el carrusel de siempre. pi-intercom 0.19.0 queda para su propia revisión.
- **gentle-pi 5.2.1 y Gentle AI 5.2.0** (2026-12-10): corrige en origen el fallo de NaN que PiCode parcheaba. La 5.2.1 pide el programa de revisión 5.2.0 (no hay 5.2.1), por eso el bot no podía subirla solo. La suma del módulo se comprobó contra sum.golang.org y `lib/gentle-ai-binary.ts` es idéntico al de la 5.1.0. La 5.3.0, del mismo día, espera al bot.
- **gentle-pi 5.3.0 y Gentle AI 5.3.0** (2026-12-12, «y sube gentle»): `audit` la da por segura; el bot no podía subirla porque los dos números van a la par. `lib/gentle-ai-binary.ts` es idéntico al de la 5.2.1 y la suma del módulo coincide con sum.golang.org. El **trabajo en segundo plano pasa a venir encendido**, y gentle-pi enciende una vez cualquier `off` guardado sin su marca (`background-subagents-default-on.json`). En PiCode un `off` solo lo escribe la persona con el interruptor, así que el conector pone la marca antes de cargar gentle-pi (`keepBackgroundChoice`) y al cambiar la opción. `job_stop` puede responder `stopping`: en *Tasks* cuenta como detenido, porque no llega otro aviso. El canal entre sesiones de Windows aguanta carpetas con más de 64 registros viejos. `lib/package-acquisition-policy.ts` viene en el paquete pero nada lo usa todavía.

## ADR-045 — «Ayuda a mejorar PiCode»: el recuento anónimo se elige

> *"para la 2.4.1 revisa la telemetría y que mejroas me ofreces. A parte revisa en la instalación como añadirlo si no está para que puedan o no ayudar a mejorar el software."* — 2026-11-20
>
> Valor de serie: *"Encendido"* — 2026-11-20

**Punto de partida.** La telemetría de VS Code ya estaba apagada en el código (ADR-002: `telemetry.telemetryLevel` sin registrar), el informe de fallos no sube a ningún sitio y gentle-pi va con `DO_NOT_TRACK=1` y `GENTLE_AI_TELEMETRY=0` (ADR-031). Lo único que salía era el recuento anónimo que viaja con cada búsqueda de actualizaciones (`X-PiCode-Version`, `X-PiCode-Active`), sin ADR, sin nombrarse en el README y sin forma de apagarlo salvo apagando las actualizaciones.

**Qué se decide.**
- **Un ajuste propio:** `picode.privacy.shareUsage` (*Help Improve PiCode*), encendido de serie. Apagado, la búsqueda de actualizaciones solo añade `X-PiCode-Usage: off`: no manda la versión ni los periodos, y no guarda el último día activo (`abstractUpdateService.ts`, `updateCheckHeaders`).
- **El servidor respeta la elección:** con `X-PiCode-Usage: off` responde igual y no cuenta nada (`host/cloud/sync-api/src/lib/usage.ts`, `sharesUsage`). Una versión antigua, sin esa cabecera, sigue contando como antes.
- **Se elige en tres sitios, con la misma frase:** la tarjeta *Privacy* del último paso del asistente (que guarda la elección al terminar, aunque no se toque), *Ajustes* y *Account › Privacy*.
- **La página *Privacy* de Cuenta** reúne todo lo que sale del equipo: el interruptor con lo que se envía y lo que nunca se envía, la frecuencia de las actualizaciones de PiCode (`update.mode`) y las comprobaciones de extensiones en Open VSX (`extensions.autoCheckUpdates`). Se movió desde *Resumen* a petición del dueño: «la telemetría ahí no, ponla en cuenta pero en otro lado. Y añade más config y mejor diseño».
- **pi va con el mismo interruptor** («Unirlo al interruptor», 2026-11-20). pi envía por su cuenta un aviso anónimo al instalarse y al actualizarse (`enableInstallTelemetry`, encendido de serie en pi). Con el interruptor apagado, el editor pone `PI_TELEMETRY=0` y pi no envía nada; encendido, la quita y decide el ajuste propio de pi (`extensions/picode/src/product-env.ts`, `applyUsageSharing`). Gentle AI sigue apagado siempre (ADR-031).
- **Quien llega a la 2.4.1 sin pasar por el asistente** ve un aviso una vez, con *Keep sharing* y *Turn off* (`picodeUsageSharingNotice.ts`). Si ya eligió, no sale.
- **Segundo cerrojo:** el colector de Microsoft (`1dsAppender.ts`) apunta a `0.0.0.0`, como hace `undo_telemetry.sh` de VSCodium. Sin `aiConfig` en `product.json` ese código ni se crea.

**Qué no se cuenta nunca.** Código, chats, nombres de ficheros, rutas, la cuenta, la IP o cualquier identificador.

**Alternativas descartadas.**
- **Registrar `telemetry.telemetryLevel` y colgar el recuento de él:** devolvería la página de telemetría de VS Code, con opciones (*crash*, *error*, *all*) que PiCode no tiene.
- **Apagado de serie:** más respetuoso, pero el dueño prefiere mantener las cifras; el recuento no identifica a nadie.
- **Informes de fallos o de uso de funciones:** no entran en la 2.4.1; serían otra decisión con su propio interruptor.

**Consecuencias.**
- Las cifras de la página privada de estadísticas bajan con cada persona que lo apaga, y no se sabe cuántas lo hicieron (no se cuenta el apagado).
- Falta actualizar la política de privacidad de la web (otro repositorio).

**Adenda (2026-11-30): pi deja de enviar su aviso.** pi 1.7.0 quita su informe de instalación y actualización (`enableInstallTelemetry`, `PI_TELEMETRY`). El editor ya no pone esa variable (fuera `applyUsageSharing` de `product-env.ts` y su prueba) y la página *Privacy* deja de listar «Cuando el agente se instala o se actualiza». *Ayuda a mejorar PiCode* cubre solo el recuento de PiCode.

## ADR-046 — Una sola ventana Settings, al estilo de Claude Code

> *"quiero que las opciones de picode (vscode). Se vean así como aquí en claude code o como tenemos la de cuenta, etc."* — 2026-11-20
>
> *"Podríamos unificar todo en la nueva ventana de settings y con "Categorías" llevar desde el botón por ejemplo de cuenta o sync a esas opciones. Como hacemos aquí en claude code"* — 2026-11-20

**Punto de partida.** Tres sitios con tres aspectos: el árbol de ajustes de VS Code (más de mil filas, con apartados vacíos), la ventana *Account* y la ventana *Chat Settings*. Varios datos salían en tres o cuatro sitios (plan Pro, actualizaciones, proveedores, pensamiento).

**Qué se decide.**
- **Una ventana *Settings*** con el menú agrupado (*Preferences*, *Account*, *Agent*), un buscador que encuentra páginas por el nombre de sus filas y filas «nombre y explicación | control». Ctrl+, y el engranaje la abren en *General*.
- **Se construye sobre *Chat Settings*** (`aiCustomizationManagementEditor.ts`), no desde cero: ya era modal, ya pintaba Agents, Skills y Packages con su vista de detalle y ya admitía páginas registradas. Su lista lateral pasa a ser `picodeSettingsNav.ts`. La ventana *Account* se borra y sus páginas se registran en el grupo *Account*.
- **Cada botón abre su categoría** (avatar → *Account*, *Customization* → *Agent › Overview*, anillo de consumo → *Usage limits*…). Los comandos antiguos siguen funcionando: `picode.account.open sync` abre *Cloud sync*.
- **Un dato, una casa**: *Pro features* se funde en *Account › Overview*; las actualizaciones (PiCode, pi, paquetes, memoria) viven en *Preferences › Updates* y salen de *Privacy* y de *Status*; el pensamiento, el razonamiento y el dictado, en *Chat and agent*; contexto, coste y rama se quedan en la columna *Status* (estado en vivo).
- ***Tools*** enseña las herramientas de pi y escribe `picode.pi.disabledTools`; antes enseñaba las de Copilot CLI y no cambiaba nada.
- **Movimiento**: la ventana entra con fundido y zoom corto, la marca del menú se desliza, la página entra subiendo, la fila buscada se ilumina; todo bajo `.monaco-enable-motion`, así que *Reduce motion* lo apaga.
- **El árbol de VS Code** sigue como *All settings* (pie del menú y búsquedas sin resultado). Pierde los apartados vacíos *Providers* y *MCP*.

**Alternativas descartadas.**
- **Una ventana nueva desde cero:** habría que rehacer las listas de Agents, Skills y Packages con sus vistas de detalle; mucho código upstream duplicado.
- **Ocultar con `included: false` los ajustes que ya maneja la ventana** (`picode.sync.*`, `picode.agents.profile`, `picode.privacy.shareUsage`): el editor se niega a escribir un ajuste no registrado, así que se quedan, solo encontrables buscando.
- **Quitar la lectura de `pi.providers`** en el conector: protege los proveedores escritos en ajustes antiguos; quitarla los perdería.

**Consecuencias.**
- Las opciones `chat.*` pensadas para Copilot siguen en *All settings*: ocultarlas exige comprobar una a una que pi no las lee.
- Una página nueva de PiCode se añade registrándola (`aiCustomizationManagementSectionRegistry`) y, si es de filas, con `PicodeSettingsPage`.

## ADR-047 — Entrada local para que otras apps arranquen chats de pi

> *"quiero poder pulsar Arrancar en su ficha y que Pi se ponga a trabajar en el repositorio correspondiente"* — 2026-11-26 (OmPm)
>
> *"Para probarlo me basta un ejemplo desde PowerShell, en el mismo equipo y con mi cuenta de Windows, sin exponer nada a la red."*

**Punto de partida.** `picode chat "encargo"` ya abría una carpeta y le mandaba un encargo a pi, pero no devolvía nada. No había forma de saber qué sesión de pi correspondía a cada tarea de otra app.

**Qué se decide.**
- **Una *named pipe* en el proceso principal**, apagada de serie (`picode.agentBridge.enabled`, *Settings › Chat and agent › Let other apps start chats*). Una línea JSON por mensaje. Un solo método, `session.start`, que devuelve `sessionId` y `taskId`, nunca rutas.
- **Solo este equipo y esta cuenta, comprobado**, no supuesto:
  - Una pipe de Node acepta `\localhost\pipe\…` y `\<equipo>\pipe\…` (medido).
  - Una regla que deniega *NETWORK* no basta, porque el bucle local reutiliza tu sesión (medido).
  - Por eso la pipe la crea un ayudante en Windows PowerShell con `PIPE_REJECT_REMOTE_CLIENTS`, permisos solo para tu cuenta y *NETWORK* denegado, y `FILE_FLAG_FIRST_PIPE_INSTANCE` sobre un nombre con parte aleatoria.
  - El token de `agent-bridge.json` va además de todo esto.
- **Una tarea, una sola vez** (`agent-bridge-tasks.json`):
  - El estado pasa a `pending` antes de entregar el encargo, y a `started` cuando consta que pi lo tiene en el historial.
  - El mismo `taskId` con otra carpeta u otro encargo da `task_conflict`.
  - Lo que no se puede confirmar da `outcome_uncertain` y no se reenvía; reenviar es decisión explícita de quien llama (`resendUncertain`).
- **La marca de la tarea vive dentro de la sesión** (entrada `custom` `picode.task`), no en el título.
  - pi escribe el fichero solo con el primer mensaje del usuario y lo escribe entero, así que en disco la marca llega junto con el encargo (probado contra pi 1.6.1).
  - Aun así, «recibido» exige el mensaje del usuario detrás de la marca.
- **La ventana crea su propio chat** (`IChatService.startNewLocalSession`) y envía a ese recurso: el id nunca sale del chat que esté a la vista.

**Alternativas descartadas.**
- **`picode://` con respuesta:** un enlace no devuelve nada a quien lo abre, y cualquier página web puede abrirlo.
- **Servidor HTTP en `127.0.0.1`:** cualquier cuenta del equipo llega a un puerto local; habría que añadir aparte lo que la pipe da por permisos de Windows.
- **Pipe de Node con token:** no rechaza clientes de la red (medido). El token solo no es barrera.
- **Reconocer la sesión por su título:** se puede renombrar.

**Consecuencias.**
- Solo Windows por ahora.
- OmPm como servicio de *Sistema local* no entra (no es tu cuenta). Queda pendiente un ayudante que corra con tu cuenta.
- La prueba desde otro equipo y desde otra cuenta del mismo Windows queda por hacer a mano ([`ENTRADA-LOCAL.md`](ENTRADA-LOCAL.md)).
- El ayudante compila su parte en C# al arrancar (≈ 0,25 s, medido), en segundo plano.

## ADR-048 — Un solo canal: estable

> *"sería posible crear solo un canal (estable) y quitar beta y exp? y pasar los que eran beta o experimental a estable?"* — 2026-11-29
>
> *"Exactos las build locales son para experimentar luego cuando yo veo que todo está bien se saca la release."*

**Sustituye a** ADR-015.

**Punto de partida.** Cada canal era otra instalación: su carpeta, `%APPDATA%\PiCode <Canal>`, `~/.picode-<canal>`, su AppId y su perfil de pi en `<instalación>/data/pi-agent`. Una actualización normal hacia estable no reemplazaría a la vieja: instalaría PiCode al lado, vacío.

**Qué se decide.**
- **Un solo canal público, estable (`master`).** Se prueba con builds locales.
- **Las builds locales son *PiCode Dev*** (`npm run build`, en cualquier rama). Tienen su nombre, sus datos, su AppId y su carpeta `-dev`. Usan la calidad `stable` para comportarse como lo que se publica, y no llevan `updateUrl`, así que nunca se actualizan.
- **Estable trae lo de la versión vieja al arrancar**, en `src/main.ts` antes de que la app esté lista, porque Chromium lee al arrancar la llave de las claves (`Local State`) (`src/vs/code/electron-main/picodeChannelMove.ts`):
  - Si estable nunca se usó, viene todo menos las cachés.
  - Si ya se usó, solo con el puente, y solo los ficheros escritos a mano que falten. Su almacenamiento y sus claves no se tocan.
  - Las extensiones vienen con su lista reescrita para la carpeta nueva, y el perfil de pi también. Nada de lo que ya hay se reemplaza.
  - Cada instalación se trae una sola vez y espera a que la vieja esté cerrada.
- **La última versión de beta y experimental es el puente**: al abrirse se pasa sola a estable, sin preguntar (*"quiero que sea automatico"*, 2026-11-29). Solo instala un estable 3.0.0 o posterior (el que trae los datos); si aún no hay, lo reintenta en el siguiente arranque. En macOS y Linux, un aviso con la página de descarga.
  - Descarga el instalador de estable del feed firmado y comprueba su suma.
  - Deja una nota con sus rutas y su proceso (`picode-channel-move.json`), instala estable, lo abre y se cierra.
  - Estable dice una vez de dónde vino y ofrece desinstalar la vieja.
- **Todos los feeds viven en `master`.** El servidor sirve los de `beta` y `experimental` desde `master` (misma ruta y misma firma), así que esas ramas se pueden borrar sin dejar a nadie sin el puente.

**Orden de publicación.**
1. Estable con el importador.
2. El puente en experimental y en beta.
3. Desplegar el servidor de actualizaciones.
4. Retirar los canales del pipeline y borrar las ramas.

Hacerlo en otro orden deja al puente sin un estable que lo reciba, o a la gente sin aviso.

**Consecuencias.**
- Solo Windows tiene puente automático. En macOS y Linux el botón lleva a la página de descarga.
- Quien venga de beta o experimental pasa a los valores de estable: deja de preferir versiones preliminares de las extensiones, entre otros.
- Una copia portable solo se encuentra a través de la nota del puente.

**Adenda 1 (2026-11-30): la build local es PiCode, sin canal.**

> *"por cierto pq dices picode dev, es picode buildea en local, quita eso de dev no tiene sentido pq la gente puede buildearlo y usarlo como portable"*
>
> *"es que lo del canal ya no sirve, pq solo tenemos uno, osea tenemos estable y listo"* · *"buildearlo poniendo --channel eso ya no es necesario"*

- Fuera *PiCode Dev*: `npm run build` saca PiCode portable (`PiCode-Win32-x64/PiCode.exe`), el mismo producto que se publica, con su `updateUrl`.
- Fuera la opción `--channel`: el build sella siempre el único canal. `PICODE_CHANNEL` queda solo como detalle interno de `build/build.sh`.
- Sus datos viven en la carpeta del pack (`data/`), así que no toca los de la copia instalada. Los enlaces `picode://` siguen sin cambiar de dueño salvo con `PICODE_CLAIM_LINKS=1`.
- Coste aceptado: una build local en el equipo del dueño ya no se distingue por el nombre de la copia instalada.

## ADR-049 — Imágenes con el plan de ChatGPT, con una herramienta propia

**Fecha:** 2026-11-30 · **Estado:** aceptada

**Contexto.** Los modelos de ChatGPT (`openai-codex`) solo responden con texto. Al pedir una imagen, pi buscaba otra salida y acababa en el MCP de Vercel, que cobra créditos aparte. El servicio de Codex que ya usa el chat ofrece la herramienta `image_generation` de OpenAI, que se cobra al mismo plan de ChatGPT. OpenAI no lo documenta como API pública; lo usan varios paquetes de la comunidad.

**Decisión.** PiCode lleva de serie su propia herramienta `generate_image` (`extensions/picode/src/image-generation.ts`), como extensión en línea de cada chat, igual que el modo plan:

* Solo aparece con un modelo `openai-codex` elegido, así que nunca cobra a otro proveedor.
* Usa la sesión de ChatGPT que ya tiene pi y su misma dirección de Codex.
* No toca el nivel de servicio (`service_tier`): lo decide el modo rápido de pi.
* Guarda en el perfil de PiCode (`images/`), salvo que el usuario pida otra carpeta, que va relativa al proyecto. El chat enseña la imagen y la página *Artifacts* la recoge.
* Las imágenes adjuntas al mensaje se mandan como referencia para editar.

**Alternativas descartadas.** Se revisó `pi-codex-image-tool` 0.2.4 para fijarlo de serie. Se descartó porque cambiaba el `service_tier` de **todas** las peticiones a Codex (pisaba el modo rápido de pi), guardaba en `/tmp` (la raíz del disco en Windows) y reemplazaba el pie del terminal. Los demás candidatos llevaban telemetría de instalación (`pi-codex-image-gen`), dependían de otro paquete que cambia cómo pi habla con Codex (`@howaboua/pi-codex-imagegen`), eran solo un comando a mano o estaban sin mantener.

**Consecuencias.** Cada imagen gasta bastante más cuota del plan que un mensaje. Si OpenAI cambia esa vía, la herramienta falla con su motivo en el chat y hay que ajustarla aquí.
## ADR-050 — Artifacts: lo que pi crea, a la vista y con enlace

> *"Me gustaría que todo objeto creado en las sesiones pudieran verse. Osea imágenes, documentos, etc, aquí en claude code tenéis artefactos no?, pues algo parecido."* — 2026-11-30
>
> *"Mira como está ahí, tiene su propia página, y sustituye al chat. Algo parecido. Quiero que cada archivo se pueda compartir."*

**Punto de partida.** El chat solo enseñaba las imágenes generadas, copiadas a una carpeta temporal. Los documentos, páginas o PDF que pi creaba no salían en ningún sitio, y nada guardaba una lista por sesión.

**Qué se decide.**
- **Una página *Artifacts*** con una tarjeta por cosa que pi creó en las sesiones de la ventana. En *Agent* se abre desde la columna de sesiones y ocupa el sitio del chat (Esc o abrir una sesión lo devuelve); en *Editor*, con *PiCode: Show Artifacts*, como pestaña.
- **No se guarda nada nuevo:** la lista se reconstruye de los transcritos de pi (`extensions/picode/src/artifacts.ts`). Cuenta lo que creó `write` y los ficheros que nombra otra herramienta y que cambiaron después de su llamada (un documento hecho con un script, una imagen guardada por un generador). Solo documentos y medios: el código ya está en *Changes*. Lo que ya no está en disco no sale.
- **Compartir es Pro y por enlace.** El servidor (`host/cloud/sync-api`, `/api/v1/share`) guarda una copia troceada en Firestore (no hay Cloud Storage en el plan), con id aleatorio de 128 bits. Tope: 4 MB por archivo (el límite de cuerpo de Vercel) y 200 enlaces por cuenta, aparte de la cuota de la sincronización. La página pública es `getpicode.app/s/<id>` (repo `PiCode-Website`).
- **Seguridad del enlace:** los bytes salen con `Content-Security-Policy: sandbox` (origen opaco: ningún script del archivo actúa como `getpicode.app`) y `nosniff`; el PDF, que necesita el visor del navegador, sin sandbox pero con `default-src 'none'`. La página pública pinta el texto con React (escapado) y el HTML en un `iframe sandbox`.
- **Sin Pro, el enlace se apaga pero no se borra:** responde 410 y vuelve al renovar. Borrar la cuenta borra sus enlaces.

**Consecuencias.**
- Un fichero que pi hizo con una herramienta que no lo nombra (ni en su llamada ni en su respuesta) no aparece.
- La página pública enseña Markdown como texto, sin formato.
- Un enlace se asocia a su tarjeta por nombre y tamaño: si el fichero cambia, la tarjeta deja de marcarse como compartida (el enlace sigue con la copia vieja).

### Adenda (2026-12-11) — Los archivos compartidos pasan a Cloudflare R2

**Por qué.** Los archivos vivían troceados en Firestore, cuyo plan gratis da 1 GB en total: con hasta 200 enlaces de 4 MB, una sola cuenta podía casi llenarlo. R2 da 10 GB gratis y no cobra las descargas. AWS (S3) se descartó porque sí las cobra, y mover el resto a AWS obligaba a rehacer cuenta y sincronización sin ganar nada.

**Qué se decide.**
- Los enlaces nuevos guardan el archivo en R2 (`shares/{id}`) y solo su ficha en Firestore, con `storage: "r2"` (`host/cloud/sync-api/src/lib/r2.ts`).
- Los enlaces anteriores se siguen leyendo de sus trozos y se pasan solos a R2, de cinco en cinco, cuando su dueño abre su lista de enlaces. La copia vieja solo se borra tras releer la nueva y comprobar que es idéntica.
- Sin las variables `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY`, los enlaces nuevos siguen yendo a Firestore.
- Borrar la cuenta (en la web) borra también sus archivos en R2, así que **la web necesita las mismas cuatro variables**, y hay que ponerlas antes de que el servidor empiece a escribir en R2.
- La sincronización no cambia.

## ADR-051 — Bienestar: descansos, horas de silencio y un informe local

> *"Me gustaría algo de esto"* — 2026-12-01, sobre *Configuración › Bienestar* de la app de Claude.

**Punto de partida.** PiCode no tenía nada que ayudara a parar: ni avisos de descanso, ni un horario
para desconectar, ni una forma de ver cuánto y cómo se usa pi.

**Qué se decide.**
- **Una página más de *Preferences*** (`AICustomizationManagementSection.Wellbeing`), tras *Keyboard*:
  es un hábito de la persona, no algo de la cuenta ni del agente.
- **Las horas de silencio recuerdan, no bloquean.** El mensaje sale igual y, una vez por tramo, un
  aviso amable lo dice con *Change quiet hours*. Bloquear o pedir confirmación pararía trabajo urgente
  y no hay forma de distinguirlo desde fuera; el producto acompaña, no vigila. No hay opción de
  bloqueo.
- **Los recordatorios de descanso están apagados de serie** y los enciende la persona: un aviso no
  pedido sería ruido.
- **El informe se calcula en el equipo, a petición**, desde los transcritos que pi ya escribe en el
  perfil de PiCode. No se guarda nada nuevo y no sale nada: al editor llegan cifras, nombres de
  carpeta y modelo y los títulos de las conversaciones, no su texto.

**Consecuencias.**
- Sin pi en marcha (IA apagada) el informe no está disponible; la página lo dice.
- El tiempo activo es una aproximación (huecos de hasta 5 minutos entre entradas).
- Detalle: [`BIENESTAR.md`](BIENESTAR.md).
## ADR-052 — Sesión nueva para una tarea distinta

> *"mola que me pidas empezar en una sesión nueva y eso, eso también lo quiero, pero igual que aquí, que tendrás una 'opción'"* — 2026-12-01

**Punto de partida.** Un chat de pi hacía cualquier cosa que se le pidiera en el sitio, aunque no tuviera nada que ver con la conversación. El contexto se mezclaba y la sesión dejaba de leerse como una sola tarea.

**Qué se decide.**
- **pi pregunta con una herramienta propia** (`propose_new_session`, `extensions/picode/src/new-session-offer.ts`) que todo chat lleva, como el modo plan. La pregunta es la de cualquier extensión (`ctx.ui.select`) y el chat la pinta como tarjeta con *New session* y *Do it here*.
- **El editor pone los límites, no el modelo:** nunca en el primer mensaje, una vez por mensaje y solo con `picode.chat.suggestNewSessions` encendido. Lo que es «distinto» lo juzga el modelo con la regla de la descripción: ante la duda, aquí.
- **El breve se envía solo** al chat nuevo, en modo agente (`picode.chat.startSessionWithBrief`). El clic ya es la decisión; *Fix with pi* no envía porque allí no la hay.
- **Encendido de serie:** la tarjeta solo pregunta y nada se mueve sin clic; apagarlo es un interruptor en *Settings › Chat and agent*.

**Consecuencias.**
- Si el modelo no reconoce una tarea distinta, no pregunta: el fallo es hacerla aquí, que es lo de antes.
- El chat de antes cambia de primer plano al nuevo; vuelve desde *Sessions*.

**Reversión.** Si los modelos preguntan de más aun afinando la descripción, se apaga de serie.

Detalle: [`SESION-NUEVA.md`](SESION-NUEVA.md).

## ADR-053 — Mejorar el mensaje antes de enviarlo (Enhance)

> *"Sobre lo primero, mola, podríamos integrarlo."* — 2026-12-04, sobre pi-prompt-enhancer

**Punto de partida.** El paquete pi-prompt-enhancer añade a pi un botón que reescribe el borrador con el contexto de la sesión. Lo hace en el terminal, con la CLI de Claude Code, se instala en `~/.pi` y busca con otro programa (Selene). Nada de eso encaja en PiCode.

**Qué se decide.**
- **Un ✨ junto a *Send* que solo aparece al escribir**, con su interruptor en *Settings › Chat and agent* (encendido de serie) y Ctrl+Alt+E, que funciona siempre. Un botón fijo estorba en una barra que ya está llena.
- **Nunca se envía:** el resultado sustituye al borrador en la caja y Ctrl+Z lo devuelve. Si el usuario siguió escribiendo, gana su texto.
- **El modelo del chat, en una petición directa** (`modelRuntime.completeSimple`) con un *system prompt* corto, no en una sesión de pi. La sesión mandaba el *system prompt* entero de pi en cada pulsación: medido, unas 180 veces más caro.
- **El contexto es el que PiCode ya tiene:** la conversación, lo que hizo el agente, AGENTS.md/CLAUDE.md, git, los `@ficheros` y engram en lugar de Selene. Cada fuente lleva su límite.
- **El coste cuenta:** se apunta en la sesión del chat como gasto fuera de la conversación.

**Consecuencias.**
- Cada pulsación es una llamada al modelo y se paga; no se dispara sola.
- Un chat sin modelo elegido no puede mejorar; lo dice con un aviso.

**Reversión.** Ocultar el botón por defecto si molesta; el atajo y el comando de la paleta siguen.

Detalle: [`ENHANCE.md`](ENHANCE.md).

## ADR-054 — Tus instrucciones: lo que PiCode tiene en cuenta en todos los chats

> *"Como podríamos incluirlo y que la gente pueda editarlo fácilmente o la propia ia de picode lo vaya editando?"* — 2026-12-05, sobre `APPEND_SYSTEM.md`

**Punto de partida.** pi lee un `APPEND_SYSTEM.md` de su perfil y lo añade al final de su *system prompt*. En PiCode nadie sabía que existía (había que buscar `data/pi-agent` a mano), y pi solo lee **uno**: si el proyecto trae `.pi/APPEND_SYSTEM.md`, el del perfil desaparece sin avisar.

**Qué se decide.**
- **Una página propia, *Settings › Agent › Instructions*, justo debajo de *Status*** («no pongas instrucciones por encima de estado ponlo debajo»). Caja de texto con guardado solo, ideas de un clic y un contador de tokens; las del proyecto se editan en su `AGENTS.md`, con un botón. Se llega desde la ficha del chat vacío, `/instructions`, la paleta, *Customization* y una fila en *Chat and agent*.
- **Lo personal y lo del proyecto se suman:** PiCode pasa a pi los dos ficheros (`appendSystemPrompt`), primero el personal. Ya no se pisan.
- **Viaja y se importa:** parte *Your instructions* en la sincronización en la nube; categoría en *Import*, que solo añade las líneas que faltan, después de las tuyas.
- **Se ve en *Status › Context*** como su propia fila (la sección `<addendum>` de pi), que abre la página.
- **La IA propone y la persona decide:** herramienta `propose_instruction` con tarjeta *Save* / *Not now* cuando alguien dice «a partir de ahora…». Nunca escribe sin la tarjeta; se apaga con *Suggest saving preferences*.
- **Con el pi del ordenador, solo lectura:** sus ficheros no se tocan.

**Consecuencias.**
- Cada mensaje lleva el texto entero: el contador se pone ámbar pasados ~1.500 tokens.
- Una línea guardada por la IA a mitad de chat no cambia el *system prompt* de esa conversación (no se reinicia a mitad de turno); vale para ella por lo hablado y para los chats nuevos por el fichero.

**Reversión.** Quitar la página y dejar de pasar `appendSystemPrompt`: pi vuelve a leer su fichero como antes.

Detalle: [`INSTRUCCIONES.md`](INSTRUCCIONES.md).

---

## ADR-055 — Recuperar la configuración desde la nube en el primer arranque

**Fecha:** 2026-12-10 · **Estado:** aceptada

**Contexto:** «si recupero mi configuración desde la nube, lo normal es que quiera continuar directamente». El asistente corre antes que el editor, y la sincronización de VS Code vive dentro del editor.

**Qué se decide.**
- **Una ventana oculta solo para sincronizar:** aporta el motor y el registro real de ajustes; el plan Pro se comprueba con el servidor antes de abrirla.
- **Nada se aplica hasta el final:** se conecta, se compara y solo entonces se escribe. Mientras conecta se puede salir; mientras escribe, no. Un intento nuevo espera a que se cierre el anterior.
- **La nube gana solo en un equipo vacío.** Si hay conversaciones, historial de archivos, atajos o snippets, la persona elige lado. Las opciones del propio asistente no cuentan.
- **Cerrar no es saltarse:** solo cuenta como saltada la configuración que se abrió sola o que ya lo estaba.

**Consecuencias.** Las claves e inicios de sesión no viajan: el paso del proveedor sigue pendiente tras recuperar.

**Reversión.** Dejar de pasar `createSyncSession`: el asistente vuelve a la importación local.

---

## ADR-056 — PiCode 4.0: poder fiarse de lo que escribe

**Fecha:** 2026-12-11 · **Estado:** aceptada

**Contexto:** el dueño quiere que la 4.0 destaque y dé más a Pro: «todo esto iría para la release 4.0».

**Qué se decide.**
- **Lo local es gratis; lo que usa nuestra nube es Pro.** Nada gratis pasa a ser de pago.
- **La máquina del tiempo guarda sus copias en el perfil**, no en el git del proyecto: funciona sin repositorio y no lo ensucia.
- **Copias a salvo y memoria usan la API de sync que ya existe**, con recursos propios y apagadas de serie. No viajan los archivos con claves o contraseñas.
- **Los comentarios son privados:** cualquiera con el enlace escribe, solo el dueño los lee. Lo que escribe un extraño llega a la caja del chat citado y marcado como opinión, y nunca se envía solo, porque pi actúa sin preguntar.

**Consecuencias.** Los comentarios necesitan desplegar el servidor y la web antes de la release.

**Reversión.** Cada pieza es un commit propio; las dos de nube se apagan con su ajuste.

Detalle: [`PICODE-4.md`](PICODE-4.md), [`MAQUINA-DEL-TIEMPO.md`](MAQUINA-DEL-TIEMPO.md), [`PRO-NUBE.md`](PRO-NUBE.md).

---

## ADR-057 — Una tienda de extensiones propia

**Fecha:** 2026-12-13 · **Estado:** aceptada

**Contexto:** el dueño quiere descubrir y actualizar extensiones en «una ventana como la de artefactos», desde los dos diseños.

**Qué se decide.**
- **Es una pantalla, no otro gestor:** todo pasa por los servicios de extensiones del editor.
- **En *Editor*, el icono de extensiones abre la tienda.** La vista clásica queda en Ctrl+Shift+X y en el menú de la página, para no perder funciones.
- **En *Editor*, *Artifacts* tiene icono propio** en la barra izquierda.

**Consecuencias.** Un cambio pequeño en `paneCompositeBar.ts` (marcado `PiCode`), a revisar al subir de VS Code.

**Reversión.** Quitar las dos entradas de `picodeActivityPages` devuelve los iconos a como estaban.

Detalle: [`EXTENSIONES.md`](EXTENSIONES.md).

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

**Fecha:** 2026-12-19 · **Estado:** aceptada; lado del PC construido y probado en real, app Android en curso

**Contexto:** ADR-059 eligió un relé propio (Cloudflare Worker + Durable Objects) con cifrado de extremo a extremo. El dueño prefiere algo gratis y funcional sin usar Workers de Cloudflare ni desplegar nada («quiero algo gratis y funcional no tener que usar works de claude si es posible»; «pues usemos opentunel no? me parece la mejor opcioón y ya la concoes funciona bien no?»). OpenCode usa OpenTunnel (`opentunnel.xyz`): un túnel TLS ciego que se abre desde el equipo y termina TLS en él.

**Qué se decide.**
- **Fuera el relé de Cloudflare.** Se retira el Worker y su cliente (PC y Android) antes de publicarse; queda en el historial.
- **Túnel con el SDK `@opentunnel/client` (MIT)** dentro del proceso hijo del puente. Abre una ruta `@` hacia una escucha **sin TLS en 127.0.0.1** (puerto efímero) que comparte `AuthService` y sesiones con el servidor normal. El cliente del túnel termina TLS en el PC con un certificado público (ZeroSSL) y el servicio solo enruta.
- **Emparejado:** QR `picode://pair?tunnel=<hostname>&code=<código>`; la app conecta a `wss://<hostname>/` (443) con TLS del sistema, sin huella fijada ni cifrado propio. El emparejado directo (huella fijada) no cambia.
- **Ajuste:** `picode.mobile.tunnelEnabled` (máquina, apagado de serie); el estado del túnel (`starting/ready/offline/failed`) viaja en `BridgeState` y se ve en la página. La identidad del túnel se guarda en `<datos de usuario>/mobile/opentunnel/`, fuera del perfil sincronizado.
- **Dependencias nuevas:** `@opentunnel/client` y `effect` (peer), como `selfsigned`: la primera release que las lleve será completa.
- **Límites aceptados:** el servicio público no tiene SLA (se puede autoalojar con `OPENTUNNEL_API`); al llegar todo por 127.0.0.1 el límite de intentos de emparejado es uno para todo el túnel (pendiente separar con `PROXY protocol`); el nombre aleatorio no es autenticación (siguen código y token).

**Consecuencias.** Se borran `relayClient.ts`, `relayCrypto.ts`, `relayIdentity.ts` y sus pruebas en PiCode, y el Worker y el cliente de relé en `PiCode-mobile`. Con el túnel encendido el QR es el del túnel; si aún se prepara, el diálogo lo dice. Detalle: [`MOBILE-RELE.md`](MOBILE-RELE.md).

**Adenda (2026-12-19) - sin elecciones para la persona.** *"quiero que usar el movil fuera de casa y la dirección de red y todo eso sea por defecto osea no quiero tener que elegir entre lan, red o fuera de casa"*. La página de *Remote Mobile* ya no muestra ni el desplegable de dirección de red ni el interruptor de fuera de casa: al encender *Let my phone connect*, `chooseAddress` elige sola la mejor dirección (red local real primero, luego Tailscale, luego este equipo; las tarjetas virtuales al final) y el túnel de OpenTunnel arranca por defecto (`picode.mobile.tunnelEnabled` pasa a `true`). `picode.mobile.host` queda vacío por defecto y solo sirve como forzar una dirección; una dirección configurada que desaparece al cambiar de red se sustituye sola por la mejor disponible. Con el túnel listo el QR es `picode://pair?tunnel=…`; mientras se prepara (o sin internet) el QR usa la dirección local con su huella, así que emparejar en casa funciona al momento. La identidad del túnel se conserva entre arranques. La app Android ya acepta el enlace del túnel (`PiCode-mobile` 40d8d3d) y se retiró su relé de Cloudflare.

**Adenda 2 (2026-12-19) - un solo interruptor y sin enseñar el túnel.** *"lo que digo que al permitir que mi telefono se conecte ya carge el tunel por defecto, no me hagas 2 veces de arrancarlo ni lo muestres en la config de picode pq eso puede llegar a ser una filtración de la url"*. Se quita `picode.mobile.tunnelEnabled` de la configuración y de la página: el túnel arranca y se para con *Remote Mobile* (`childConfigFor` pone `tunnel: true` siempre que está encendida). La página pierde el bloque *Away from home* y su fila *Tunnel*: la dirección pública no se enseña en Ajustes ni en la página; solo viaja dentro del QR al emparejar. Si el túnel aún se prepara o falla, el QR usa la dirección local y se reintenta en silencio.
