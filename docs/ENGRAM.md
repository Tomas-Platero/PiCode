# Engram — the product's memory

> **What this sheet is.** The point-by-point record of PiCode's memory. It is not a
> proposal: it is **the real state** of what is done and what is missing, with the proof next
> to it. If something here is not marked as done, it is not done, even if code exists.
>
> **The list of what remains is ruled by [`TAREAS.md`](TAREAS.md).** This sheet is the detail of one
> single thing: memory. If the two disagree, `TAREAS.md` wins, and this sheet is corrected.

> ⚠️ **2026-10-25 · Durable leaves the product ([ADR-030](DECISIONS.md)).** PiCode is pi plus
> Gentle AI: the split below comes down to **pi thinks · engram remembers what matters**, and the
> sessions are pi's transcripts. What this sheet says about durable (phases 3 and 4, the 📼 row and
> the "two engines") is history: the memory protocol is no longer written for it. The engine, the
> `~/.engram` store and the Memory panel do not change.

**Status:** phases 0–7 closed in what can be closed in code · **Last review:** 2026-10-21

**What already works, and can be checked:** the engine ships inside the product (3.5.1 pinned,
SHA-256 verified), the editor finds it, recognises the store that already exists and counts it
— `163 memories · 8 projects` in the panel. Both engines use it: the chat through the profile
declaration and a `memory` section in its prompt, and durable through the same `mcp.json` plus the
same text read from the profile. And it can be **looked at and touched without a terminal**:
projects, list, search, detail in a tab, copy, delete, conflicts and review if they exist, and
diagnostics. **Portable build** ready: `./PiCode-Win32-x64/PiCode.exe`. 44 memory tests green,
and the connector's whole suite too.

---

## 1. The split, in one sentence

**Pi thinks · Durable remembers what happened · Engram remembers what matters.**

| | What it is | What it stores | Does another agent see it? |
| --- | --- | --- | --- |
| 🧠 **Pi** | The agent | Nothing | — |
| 📼 **Durable** | Sessions, record and the long work that continues without you | Everything that was said | No |
| 📚 **Engram** | Memory | What deserves remembering | **Yes** |

The arrows go one way only: **pi writes to both**. Durable does not read memory;
engram does not read conversations. They cross only through pi, who decides.

Rules that keep this healthy:

1. **Durable is everything that was said; engram, what is worth keeping.** If engram stored every
   turn it would become a worse durable, and the idea dies.
2. **Memory is the only thing that travels.** Conversations stay in PiCode; what is learned
   can be read by another pi on the same machine.
3. **Who decides what is stored is pi**, with the protocol. Neither durable nor the database decides
   alone.
4. **The chat pi and the durable pi are not two agents.** It is the same pi; durable is where it
   points and where it sends long work.

---

## 2. What was decided, and in exchange for what

| Decision | In exchange |
| --- | --- |
| Engram **ships inside the product** (not installed separately) | One more runtime to package and update, like durable |
| ~~The `gentle-engram` pi package is **not** used~~ → **yes, it is used, pinned** (ADR-031, 2026-10-25) | Pi receives memory through its native tools and its capture; the own protocol and the MCP declaration are withdrawn |
| Memory lives in **`~/.engram`**, shared with any other agent | **It does not travel with the profile to the cloud.** Recognised debt, not hidden |
| If a store already exists, **it is reused**; if not, it is created. Never moved or overwritten | — |
| **One single declaration** in the profile serves the chat and durable | — |
| Everything engram's TUI shows **is shown in the editor**; the TUI itself is not ported | Native surface has to be built and what its API allows has to be checked |

**Assumed debt:** the cloud syncs configuration, not memory. It is resolved in its own
work, when the cloud exists.

---

## 3. Tasks, point by point

Legend: `[x]` done and checked · `[~]` done without checking · `[ ]` pending.

### Phase 0 — Decide and write · S

- [x] **Split rules** in `AGENTS.md` §9 (the three roles, shared storage, who decides what is stored)
- [x] **ADR-022** in [`DECISIONS.md`](DECISIONS.md): engram as the product's memory, and the cost of living outside the profile
- [x] **`DISENO.md`**: the rule "nothing outside the profile" qualified and the memory layer added
- [x] **This sheet** + entry in the [`README.md`](README.md) index
- [x] **`TAREAS.md`** points here as the detail of the topic
- **Done when:** no written rule remains that contradicts what was decided. ✅

### Phase 1 — Bring the binary and switch it on · 🔴 L

- [x] Binary in the product resources, **version pinned** and checksum
  (`build/distribution/engram.json`, `engram 3.5.1`, `sha256` of its release `.zip`)
- [x] Staging in the build, like `resources/durable` (`build/engram-runtime.sh`, phase 5 of
  `build.sh`): downloads, **verifies the SHA-256**, unzips, copies to `resources/memory/` and
  **starts the binary** from where it landed. Actually tested: 21 MB in place.
- [x] **Reuse what already runs:** if a server responds and **owns this store** (same
  `instance_id` as `~/.engram/.instance-id`), it hooks up and **does not restart it**. If one responds
  that serves **another** store, it is left alone and reported: `foreign`.
  *Correction to the initial idea:* a second **process** over the same store is normal
  (SQLite in WAL supports it and the owner's own external pi already does it). What is not done is
  opening a **different store** or fighting whoever already serves it.
- [x] Store: `~/.engram` if it exists, created by the engine if not; never moved or overwritten
- [x] Clear states, no jargon: *ready · empty · stopped · not found · served by another · error*
- [x] **API inventory** measured with the engine running (see §4)
- [x] Tests with a fake binary: **23 tests**, without depending on this machine
- [x] **Verified on this machine**: finds the engine, recognises the 6 MB store, the
  `instance_id` matches and it reads **163 memories in 8 projects** (`Memory: 163 memories`)
- [ ] Starting from the editor: `ensureEngramServer` is written and tested (starts once,
  does not start if another serves, respects `ENGRAM_URL`), and `startMemory` already calls it on activation
  — **not checked in the window**, because that requires reloading it
- [ ] **Verified on a clean install** (no previous store and no engram on the PATH)
- **Done when:** opening PiCode shows the memory that already exists; on a clean one, it creates it.

### Phase 2 — The chat uses it · 🟡 M

- [x] Declaration in the profile **without overwriting** what is there: added only if missing, and an entry
  that works (the owner's, another live path, or even an HTTP server) **is not touched**.
  Checked on a copy of your profile: adds `engram`, keeps the 10 servers you already
  have and a second pass rewrites nothing.
- [x] Short tool set: the `agent` profile of its engine (**22 of 26**, measured with the
  real handshake against the 3.5.2 engine on this machine). Includes session start and end,
  which is what makes it possible to tell where a memory came from. The cost is already printed by the editor when
  opening a chat.
- [x] **The chat says when it saves:** a real write to the store (`mem_save`,
  `mem_update`, and a **confirmed** consolidation) leaves a row in the conversation that names the
  memory and where it landed — `Saved "…" to memory · picode`. What only *touches* the memory (search,
  pin, judge, a preview consolidation) keeps the normal row: announcing a
  save that did not happen teaches you not to read the announcements. 11 tests on the pure part.
- [x] **Every use of memory is shown in the chat, with its 🧠 (2026-12-05):** as in the gentle-engram
  terminal, every call to memory leaves its row with the brain in front (the emoji, pink on
  Windows) and a sentence that makes sense, not the tool name: `Searching memory for
  "…"…` → `Searched memory for "…" · 8 results`, `Read recent memory`, `Opened #42 from memory`,
  `Saved a summary of this session to memory`; the rest, `Checked memory`. Saves keep
  their sentence above. The connector marks the row (`memoryTool` in the tool data) and the
  editor puts the brain (`picodeChatMemoryMark.ts`), with a small jump that *Reduce motion*
  turns off. Before, a search showed as plain `mem_search`. Texts in the 13 languages.
- [x] **Verified up to the chat door:** the declared server starts, answers
  `initialize`, lists its 19 tools and `mem_search` / `mem_context` return **your real
  memories** (project `picode`, 134 memories). Still to be seen inside a conversation.
- [ ] **Verified in the chat:** asking something stored and having it told with its own words, not made up
- **Done when:** an old memory shows up in the chat without touching anything.

### Phase 3 — Durable uses it · 🟡 M

- [x] The tools arrive through the same file, **deferred**, with the cost measured:
  `host/durable/proof-memory.js` connects the real server and checks that engram enters as
  one more. Only its 19 declared tools would be **20.9 KiB**; deferred they are **0.5 KiB**.
  With the owner's real profile: **350 tools in 1.0 KiB**.
- [ ] **Verified end to end:** delegated long work → saves → another chat finds it
- [x] Automatic test next to the ones that already exist (`proof-memory.js`, green)
- **Done when:** closing the window stops being a loss.

### Phase 4 — The protocol · 🟡 M

- [x] Memory block in the **chat** prompt: a `memory` section that is decided **before
  every turn** and only appears if the tools are really in the session (`mem_search` and
  `mem_save`), not because of a setting. Without tools, the section is **deleted**: the model is not asked for
  something it does not have.
- [x] Memory block in **durable**'s prompt: same text, read from the file the connector writes in
  the profile, and installed **only when engram is connected**.
- [x] Bounded and measured budget: the text has a ceiling in the tests (1,200 characters) and today
  takes ~800. Growing it is a decision, not a side effect.
- [ ] **Verified:** new chat, no hints, pulls out an old decision
- [ ] Compared with and without the block, to know it is not suggestion
- **Done when:** memory is used by itself. Without this it is a drawer nobody opens.

### Phase 5a — Memory in the editor: looking · 🟢 S

- [x] Memory view in the container that **already exists**: *Memory*, one more PiCode block, with
  its counter in the first row (`163 memories · 8 projects`) and no machinery.
- [x] **Memory is not listed as an MCP server.** It is declared to pi through `mcp.json` because that is how
  pi gives its tools to the model, but it is not a server the owner adds or edits: the
  **MCP servers** part of *Connectors* leaves that row out and says so in one line. Its surface is the *Memory*
  block, and there is what can be looked at and touched.
- [x] List grouped by project, 50 at a time (`Show 50 more`), read on unfolding and kept
  until the next refresh.
- [x] Search over the whole store from the block header: the answer takes the place of
  the question and is removed with **Clear search**.
- [x] Detail in an **editor tab** (`preview`): the body as it was written and, below, the
  data once — project, type, scope, dates, revisions.
- [x] "Where it came from" **inside the detail**, as *Came from: a PiCode session*; the session
  identifier is not printed and sessions remain durable's.
- [x] Conflicts and *Needs review*: they appear **only if there are any**, with the titles of both memories
  (`A ↔ B · contradicts`) instead of numbers.
- [x] *Check memory*: the engine's diagnostics in a tab; a single verdict sentence, failures
  with their why and successes counted, not listed.
- [ ] **Version history:** the HTTP API does not expose it (CLI/TUI only). Recorded as
  debt instead of offering a button that leads nowhere.
- [x] **Verified against the real database:** 163 memories in 8 projects, list of 50, search with
  results and detail of 2,168 characters, without opening a terminal.
- **Done when:** it can be searched, read in full and its origin seen without opening a terminal.

### Phase 5b — Memory in the editor: touching · 🟡 M

- [x] **Delete**, from the row, with a confirmation that names the memory and warns it affects
  all agents. The call carries `expected_project` (the engine requires it: deleting without saying
  which project a memory belongs to is rejected with 400). Tested: 200, `status: deleted`, and the row
  disappears from the list.
- [x] **Copy**: title and body, as is, to the clipboard. Button in the row.
- [ ] Pin / unpin: the write exists (`PUT`/`DELETE /observations/{id}/pin`), but the
  **read does not**: the JSON does not include `pinned` and the `?pinned=true` filter does not filter. A button with no
  visible state is a button that seems to do nothing → **not added** until there is somewhere to read it.
- [ ] "Needs review" with **mark reviewed**: the write has no HTTP route (`/review` only
  accepts GET). Left for when MCP is spoken from the editor or the engine exposes the route.
- [ ] Resolve conflict: same, no HTTP write route.
- [x] Diagnostics: state + *check* button (already in 5a)
- [x] **Verified:** deleting and copying do what they say on a database created for the test
  (never on the owner's store).

### Phase 6 — Control and terminal · 🟢 S

- [ ] **Update the engine from PiCode**: its own row with the version, *check* and *update*.
  It is not like updating pi: the store is **shared**, and a newer engine can migrate it and
  leave the other agent on the machine out. Therefore: warn first, **copy the database** before
  opening it with the new engine, start the new one, check it responds and, if it fails, go back to the
  previous one. Never automatic, never silent, and **never** touching the system engram or
  `~/.pi`. The row says **which engine it is using** (the one PiCode ships or the system one) and updates
  that one.
- [ ] Memory yes/no switch (**today it is always on**; the switch arrives here)
- [ ] One-line status: how many memories, last saved, version — **one fact, once**
- [ ] `engram` available in the integrated terminal (so typing it actually does something)
- [ ] If it does not start: clear notice and the chat keeps working
- **Done when:** it can be switched on, switched off and the status seen without explaining the machinery.

### Phase 7 — Closing · 🟢 S

- [x] `docs/MAPA.md` regenerated (`node build/docs.mjs map`): 20 folders documented.
- [x] **Portable build** (`PICODE_SKIP_INSTALLER=yes`): `./PiCode-Win32-x64/PiCode.exe`, 1.142.0, with the
  engine in `resources/memory/engram.exe` and the *Memory* block in the panel.
- [x] Closing report: what was verified and what was not (below).
- [ ] Final ADR and improved release notes — closed with the release, not with the build.

**Done when:** there is a pack that can be opened and tested. (There is one.)

---

## 4. What the engine lets you read and touch (measured)

Raised against the real store, not read in its documentation. What is not here has no route
to be done from the editor.

| What is to be shown | How it is obtained | Note |
| --- | --- | --- |
| Is it alive? version and identity | `GET /health` | `service`, `status`, `version`, `instance_id` |
| Count by project | `GET /projects` | name + memories, sessions and prompts |
| **List** memories (by project) | `GET /observations?project=…&limit=…` | **corrected on 2026-10-20**: it does exist; it returns the whole row, including the body. **Measured on 2026-11-05 (3.6.0):** `offset` is ignored, so another page is a larger `limit` |
| Filter | `type=` and `scope=` in `/search`; `scope=` in `/observations` | **Measured on 2026-11-05 (3.6.0):** `/observations` ignores `type` and neither route changes the order; the remaining filters (several types, date) are applied in the editor |
| Search | `GET /search?q=…&project=…&limit=…` | without `q` it responds 400. **Measured on 2026-11-05 (3.6.0):** 10 rows by default and 20 maximum per project, even if `limit` asks for more; project is case-insensitive |
| One whole memory | `GET /observations/{id}` | body, scope, revision, duplicates and which session it came from |
| Context for the prompt | `GET /context` | the «Memory from Previous Sessions» block |
| Conflicts | `GET /conflicts` | `relations` with `from_id`/`to_id` |
| Need review | `GET /review` | `count` + the observations |
| Diagnostics | `GET /doctor?project=…` | 10 checks; the only red one is about **cloud** (`sync_target_closed_space`) |
| Whole store | `GET /export` | heavy; **only** HTTP route for sessions and prompts |
| Cloud | `GET /sync/status` | off, and it stays that way |
| Delete | `DELETE /observations/{id}?expected_project=…` | **requires** `expected_project`; without it it responds 400. Soft delete by default (`hard_delete: false`) |
| Pin / unpin | `PUT` / `DELETE /observations/{id}/pin` | works, but **the state cannot be read**: the JSON does not include `pinned` |

**What has no HTTP route:** the session list, the prompt list, a memory's history, the loose
relations and the detail of a project. Nor **`pinned`**: pinning is touched with the MCP
tools (`mem_pin`/`mem_unpin`) and does not appear in the read JSON. Decision: what has
no route **is not offered yet**; a half screen is not invented. History remains as logged
debt and pinning as a pending decision for 5b.

**Tools for the model:** `engram mcp` accepts profiles — `agent` (19), `admin` (4) and
`all` (23) — and you can also pick them one by one. Phase 2 will declare a **short set**, not all 23.

## 5. Open risks

| Risk | What closes it |
| --- | --- |
| **Two versions, one store** (the engine PiCode ships and the one the owner already had) | The build pins the version and checks the checksum; the engine the product ships is tested **before** the PATH one. Warn and offer an update; **never** migrate by force |
| **A server serving another store** on the port | Closed: `instance_id` is compared and it is left alone (`foreign`) |
| **Unsigned binary** may raise antivirus alerts on Windows | Decide before publishing: sign or document |
| **Trademark**: Engram™ belongs to its author, the code is MIT | The engine can be used; the screen is not dressed up as their product |
| **The API does not cover the whole TUI** | Inventory done (§4). What has no route is done through the CLI or **is not offered** |

## 6. Out of scope

Engram cloud · syncing memory with the profile ·
migrating memories between stores · the TUI and its theme · its keys.

---

## 7. Log

- **2026-10-20** · Created. Phase 0 closed: rules, ADR, design, index and this record.
- **2026-10-20** · Phase 1 halfway and with proof: the engine ships in the build (3.5.1, SHA-256
  verified and started from its destination), resolution and probe are written and covered
  by 23 tests, and against the real store it says `Memory: 163 memories` in 8 projects. Still missing:
  calling startup from the editor and testing a clean install.
- **2026-10-20** · Phase 1 closed in code and phase 2 declared: `startMemory` runs on activation
  (declares the server and wakes the engine, without blocking), the declaration does not overwrite
  what works, and the MCP server answered `initialize`, listed its 19 tools and returned real
  memories with `mem_search` and `mem_context`. 25 tests. What could not be seen from here: the
  conversation inside the editor and a clean install.
- **2026-10-20** · Phases 3 and 4: the same `mcp.json` serves durable (`proof-memory.js`: connects,
  19 deferred tools in 0.5 KiB) and the memory protocol lives in a single text, injected
  into the chat prompt only when the tools are there and into durable's only when engram
  connects. 29 tests. Still to test it in a real conversation.
- **2026-10-20** · Phase 5a: **Memory** block in the panel that already exists — count, projects,
  list of 50 at a time, search, detail in a tab, conflicts and review only if there are any, and
  *Check memory*. Against the real database: 163 memories, detail of 2,168 characters. 43 tests.
  *Corrected:* `GET /observations` does exist and does list; the §4 inventory had it as absent.
  *Debt:* version history has no HTTP route, and `pinned` is not read over HTTP either.
- **2026-10-21** · Phases 6 and 7: switch `picode.memory.enabled` (off removes the declaration and the
  protocol, leaves the store intact), the engine appears in the integrated terminal's PATH when it
  ships with PiCode, and the panel row shows version + last saved. Portable build
  (`PICODE_SKIP_INSTALLER=yes`) finished: `./PiCode-Win32-x64/PiCode.exe`, with
  `resources/memory/engram.exe`. MAPA regenerated. 44 tests.
  *Left for the release:* the action to update the engine (design noted in phase 6: warning,
  database copy, startup, check, rollback) and the release notes.
- **2026-10-25** · Durable leaves the product (ADR-030): the `memory-protocol.md` file that was written for it
  stops being written; the chat still receives the same protocol in its prompt. The gentle-engram entry is left for the next step.
- **2026-10-25** · gentle-engram 0.4.2 enters as a pinned package (ADR-031): the MCP declaration of `engram`
  that the product wrote is withdrawn, the own `<memory>` prompt too, and `ENGRAM_BIN` points to the engine that
  ships with the installation before pi loads. Same `~/.engram` store, same Memory panel.
- **2026-12-05** · Engram interactions appear in the chat, as in the terminal: every call to memory
  (search, read, open, save, summarise) leaves its row with the 🧠 in front and a sentence in words,
  with how many results a search returned. 4 new tests on the pure part.

## Memory page tools (2026-12-17)

- **Tools** tab: what is stored, how to ask it to remember and what to do if it fails.
- **Backup:** `engram export <file> --all` and `engram import <file>`. Importing adds or
  updates, never deletes; repeating it does not duplicate (tested in a temporary store).
- **Context of a memory:** `GET /timeline?observation_id=&project=`, at the end of its document.
- **Same project with two names:** those that differ only in case or separators; they are joined with
  `engram projects merge --apply` after showing them.
- Pending decision: engram server (shared for a team, or seeing and restarting the local one).
