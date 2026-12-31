# Your instructions (APPEND_SYSTEM.md) — inclusion plan

> Status: **F1–F4 done (2026-12-05), without commit or final build.** Order of start: «Sí, empieza» · F2: «Sí, fase 2» · F3: «Sí, fase 3» · F4: «Sí, fase 4».
> Origin: «Como podríamos incluirlo y que la gente pueda editarlo fácilmente o la propia ia de picode lo vaya editando?» · «Piensa bien como debería estar en ajustes, como debería estar en todos lados, como se debe incluir, crea un plan de inclusión» — 2026-12-05.

## What it is, in one sentence

A piece of text the person writes once («respóndeme en español», «explícalo sencillo») and PiCode keeps in mind in **every** chat. It is what ChatGPT calls *Custom instructions* and Claude *Preferencias personales*. Under the hood it is pi's `APPEND_SYSTEM.md`: it is added to the end of the default instructions, it does not replace them.

## What exists today (measured 2026-12-05)

- PiCode **does not** write or read `APPEND_SYSTEM.md` anywhere, and does not pass `appendSystemPrompt` to the chat session (`extensions/picode/src/agent.ts`; the only `systemPrompt` is Enhance's). There is no clash: the chat style rule (`chat-style.ts`) is added **after** what pi builds, so the user's instructions come before it.
- pi picks **a single** file (`resource-loader.js`, `discoverAppendSystemPromptFile`): if the project has `.pi/APPEND_SYSTEM.md`, that file **overrides** the profile's. It is a trap for the user.
- With the PATH pi as host, the chat uses `~/.pi/agent` (`runtime.ts`, `chatAgentDir()` returns `undefined`), so the PiCode profile file does not apply.
- Settings has no multiline field (`picodeSettingsRows.ts`, `textRow` is a single line and maps to a settings key). Settings search filters **pages** by `keywords`, not rows.

## Decisions (taken, to be confirmed by the owner)

1. **One home: its own page, *Agent › Instructions*, right below *Status*** (2026-12-05: «no pongas instrucciones por encima de estado ponlo debajo si quieres o en otro lado»). It sits next to *Agents* and *Skills*, which also shape the agent, and has room to write. Everywhere else there are only links to it (one fact, one home).
2. **Easy to find without searching for it** («puede ser fácil de encontrar?», «ok» — 2026-12-05). There are three entries besides the AI card:
   - a card in the empty chat;
   - the first place in the *Agent* group;
   - *Customization* in the sessions column.

   See "How it is found". What is not done is putting it in the first-run wizard.
3. **Personal and project instructions add up, they never overwrite each other.** PiCode passes pi the combined text (`appendSystemPromptOverride`): first the personal one, then the project's. That way a repository's `.pi/APPEND_SYSTEM.md` no longer silently erases what the person wrote.
4. **Project instructions are edited in `AGENTS.md`**, which pi already reads and adds, and not in a new `.pi/APPEND_SYSTEM.md`. From Settings it is a button, not a path.
5. **The AI proposes and the person decides.** It never writes to the instructions without a *Save* / *Not now* card. They change the behaviour of every chat, and a change like that cannot arrive without notice.
6. **With the PATH pi as host, the page is read-only.** It says that *the agent installed on your computer*'s instructions apply and does not write to `~/.pi` (AGENTS.md, section 4).
7. **It applies from the next message**, by restarting the session as Gentle AI already does when saving (`gentle-models-ui.ts`, `onSaved`). PiCode does not need to restart.

## How it is found

Anyone who does not know it exists has to stumble on it. There are four entries, and all lead to the same page:

1. **The empty chat.** Under the greeting robot there is a discreet card, *✨ Tell PiCode how you like to work*.
   - It only appears while there are no instructions; as soon as there is one, it stops showing.
   - It can be closed with a ✕ and does not come back.
   - It is where you look when starting.
2. **First row of *Your agent*** in *Settings*, the first page of the *Agent* group.
3. ***Customization*** in the sessions column (*Agent* layout). That link opens *Settings* at *Your agent*, which starts with *Your instructions*.
4. **The AI card** (phase 3). When the person says «a partir de ahora…», they find it without looking.

On top of that come Settings search, `/instructions` and the command palette, for someone already looking for it.

## How it looks in each place

### Settings › Your agent › Your instructions (the home)

Since 2026-12-31 it is a side panel of *Your agent*, not a page of its own ([`AJUSTES.md`](AJUSTES.md), S21); what it holds did not change. The row says how many instructions there are, so the separate row in *Chat and agent* is gone.

- **Title:** *Your instructions* · **subtitle:** «Tell PiCode how you like to work. It keeps this in mind in every chat.»
- **Large text box** that grows with the content. The placeholder text is greyed out: *Reply in Spanish. Explain things simply. Ask before deleting files.* It saves itself when you stop typing (with the *Saved* mark from the other rows).
- **One-click ideas:** three or four chips (*Reply in my language*, *Keep answers short*, *Explain simply*, *Ask before deleting*). Each chip appends its sentence to the end of the box.
- **Discreet counter:** «~120 tokens · sent with every message». Turns amber above ~1,500 tokens with a warm sentence: it is long and every message carries it.
- ***This project* block** (only with a folder open):
  - Says whether the folder has instructions of its own.
  - *Edit project instructions* button: opens `AGENTS.md` and creates it if it does not exist.
  - If it finds a `.pi/APPEND_SYSTEM.md`, it reports it in plain words: «This project adds its own instructions too».
- **At the bottom:**
  - *Open as file*, for anyone who prefers the editor.
  - The *Suggest saving preferences* switch (phase 3).
  - A line that sets it apart from memory: «Memory keeps facts PiCode looks up when needed. Instructions apply to every chat.»
- **Search:** the page's `keywords` include *instructions, custom instructions, system prompt, rules, preferences, personalize*.

### In the chat

- **`/instructions`** opens the page. It appears in the `/` menu with its description.
- ***Save to your instructions?* card** (phase 3), with the same mechanism as the permission card (`ask-permission.ts` → `ctx.ui.select` → chat card):
  - It appears when the person states a lasting preference («a partir de ahora…», «siempre…», «nunca…»).
  - It shows the exact sentence that will be added, with *Save* and *Not now*, and accepts writing another version.
  - With «olvida lo de…», the same card shows the line that is removed.
  - When saved, a discreet line: «Saved to your instructions · Edit».
  - It never appears on the first message for a one-off request, nor twice for the same preference in one conversation.

### Status › Context

Instructions have their own part in the context breakdown (*Your instructions*, with its colour and its ~tokens), separate from pi's and the project's. Clicking it opens the page.

### Command palette

*PiCode: Edit Your Instructions*.

### Cloud sync

One more row in *Account › Cloud sync › Agent*: *Your instructions*.
- `APPEND_SYSTEM.md` is added to the files that travel (`piProfileSync.ts`, `PI_PROFILE_ROOT_FILES`).
- It goes in a new part, `instructions`, inside `PI_PROFILE_PARTS`.
- It carries no secrets to strip.

### Import

In the *Import* window, the pi source gains the *Your instructions* category (`import-catalog.ts` + `IMPORT_CATEGORIES`).
- If PiCode already has instructions, it offers to **add them at the end**, not replace them («lo tuyo gana»).
- Only lines PiCode does not have yet are offered; if there are none new, the category does not appear.

### First run

It is not in the wizard: the wizard would get too crowded. It is discovered through *What's New*, the chat card and Settings search.

### What's New

One page with a demo: you write an instruction in a sample box and see how the sample answer changes. Its button opens the real page. For everyone, not Pro.

## Phases

| Phase | What goes in | Closes when |
|---|---|---|
| **F1 · The home** | Connector commands to read and write the profile's `APPEND_SYSTEM.md` and restart the session. *Agent › Instructions* page, below *Status* (box, chips, counter, project block, *Open as file*, read-only mode with the PATH pi). Link row in *Chat and agent*. `/instructions` and palette command. Empty-chat card. *Customization* opens at *Instructions*. Sum of personal and project instructions in the chat session. | Writing «Reply in Spanish» on the page makes the next message answer in Spanish. A project's `.pi/APPEND_SYSTEM.md` adds up and does not override. The empty-chat card shows without instructions and disappears once there are some. A test for each rule. |
| **F2 · It travels** | Sync part *Your instructions*. Category in *Import*. Part in *Status › Context*. | It uploads and downloads with the cloud; it imports from the PATH pi without overwriting what was there. |
| **F3 · The AI proposes** | Hidden tool `propose_instruction` with its card, the rule for when to propose and the *Suggest saving preferences* switch. | «A partir de ahora respóndeme corto» shows the card; *Save* writes the line; *Not now* touches nothing. |
| **F4 · It is told** | Texts in the 13 languages (`build/l10n.mjs`). *What's New* page. ADR-054. Entry in `AGENTS.md`. `docs/AJUSTES.md`, README and wiki. | `node build/l10n.mjs check` green; the *What's New* window shows the page. |

## Risks and how they are covered

- **Instructions that break PiCode** («no uses herramientas»): they belong to the person and are respected. The page does not validate content, it only warns about size.
- **Cost:** every token travels in every message. The counter and the amber warning cover it.
- **Clash with the project:** covered by decision 3.
- **Simultaneous edit from outside** (*Open as file* with the page open): the page re-reads the file when it receives focus.

## Record

- **2026-12-05 · F1.**
  - **Connector:**
    - `extensions/picode/src/instructions.ts` (pure) and `instructions-ui.ts`, with commands `picode.instructions.state`, `.set`, `.openFile` and `.editProject`.
    - `agent.ts` passes pi `appendSystemPrompt` with both files, the personal one first; with the PATH pi nothing is passed.
    - `/instructions` in `chat-commands.ts`.
  - **Editor:**
    - The page `settings/picodeInstructionsPage.ts`, with id `personalInstructions` in the *Agent* group (since F4, below *Status*), and the *PiCode: Edit Your Instructions* command.
    - The *Your instructions* row in *Chat and agent*.
    - *Customization* opens the page.
    - The empty-chat card (`picodeInstructionsHint.ts` + `chatViewWelcomeController.ts`).
    - The pure part goes in `picodeInstructionsData.ts`.
  - **Tests:**
    - `test/instructions.test.ts`: 9, red before the code.
    - `chat-commands.test.ts`: +1, red before the code.
    - `browser/test/picodeInstructionsData.test.ts`: 5.
    - Connector suite: 1,199 green and 0 failures.
    - `tsc` for the editor and the connector with no errors.
  - **Live with the repository's pi:** without PiCode, pi only sees «PROJECT RULE»; with PiCode, it sees `["PERSONAL RULE", "PROJECT RULE"]`.
  - **Portable build (1.148.21), over CDP:**
    - The card shows in the empty chat.
    - *PiCode: Edit Your Instructions* opens the page.
    - Two clicked ideas are saved to `data/pi-agent/APPEND_SYSTEM.md`.
  - **Fixed after seeing it:**
    - *This project* came out empty while loading; now it shows a skeleton.
    - Ideas already written still showed as a button; now they are hidden.
  - **Pending:** translate the texts (F4).

- **2026-12-05 · F2.**
  - **Cloud:** `APPEND_SYSTEM.md` travels (`piProfileSync.ts`) in the new `instructions` part (`piProfileContent.ts`), with its *Your instructions* row, the first in *Agents and chats* under *Account › Cloud sync*. An earlier version of PiCode that receives it still keeps it in the profile (it falls into the *agents* part), and pi reads it.
  - **Import:** *Your instructions* category from the computer's pi (`import-catalog.ts`, `IMPORT_CATEGORIES`), as a whole block. It only counts and brings lines PiCode does not have, and puts them after yours (`mergeInstructions` in `instructions.ts`; saved with `writeInstructions`). It also shows in the *From your terminal agent* card in *Settings › Import*.
  - **Status › Context:** pi puts what was added in the `<addendum>` section; before it counted as *Other instructions* and now it is its own row, *Your instructions* (`context-breakdown.ts`), in cyan. The row opens the page on click or Enter.
  - **Tests (red before the code):** `import-catalog.test.ts` +3, `context-breakdown.test.ts` +1, `piProfileContent.test.ts` +1 case (checked separately by compiling `piProfileContent.ts`). Connector suite: 1,203 green, 0 failures. `tsc` for the editor and the connector with no errors. ESLint is not installed in the local repository: not run.
  - **No build or live test** of this phase.
  - **Pending:** translate the new texts (F4), along with the wizard ones (`impCatInstructions`, `impHintInstructions`), which for now show in English in all languages.

- **2026-12-05 · F3.**
  - **Connector:** hidden tool `propose_instruction` (`instruction-proposal.ts`, without `vscode`), registered next to the permission one in `agent.ts`.
    - Card *Save to your instructions? “…”* with *Save* / *Not now*; whatever the person writes is saved instead of the proposed line.
    - With `remove: true`, *Remove from your instructions? “…”* shows the stored line as is and removes it.
    - It does not ask if the line is already stored, if it is removing one that is not there, twice for the same thing in one conversation, with the switch off, or with the computer's pi. In those cases pi follows the preference in the chat without writing anything.
    - After saving or removing, a line in the chat («Saved to your instructions: …») and the *Edit your instructions* button. What is discarded leaves no extra trace.
    - It does not restart the session mid-turn: the current chat already knows it from the conversation and new chats load it from the file.
  - **Editor:** setting `picode.chat.suggestInstructions` (on by default) with its *Suggest saving preferences* switch on the *Instructions* page itself (*More* group), its only home.
  - **Tests:** `test/instruction-proposal.test.ts`, 11 (written before the code, run after). Connector suite: 1,214 green, 0 failures. `tsc` for the editor and the connector with no errors.
  - **Live** with the repository's pi and `omni/deepseek/deepseek-v4-flash`, temporary profile:
    - «From now on, always answer me in one short sentence…» → the card shows and *Save* writes the line (3 of 4 attempts; the fourth returned nothing).
    - «Answer this one in one word…» → no card.
    - The language of the line varies (Spanish or English) because that pi uses the owner's Spanish settings; the rule was strengthened ("in the language of the message"). The person can always write their own version in the card.
  - **No build** of this phase.

- **2026-12-05 · F4.**
  - ***What's New*:** page *Tell PiCode how you like to work* (`since: '3.1.18'`, free) with a demo: ideas are added and the *Save* / *Not now* card is answered; the *Write your instructions* button opens the page.
  - **Languages:** 67 editor strings, 10 connector strings and 2 wizard strings, in the 13 languages. `node build/l10n.mjs check` clean. Translated by three helpers in parallel (by language), reviewed when merging.
    - Warning when merging: `merge` re-reads the old pieces in `.work/` and brought 31 strings back to an older version (the ones that said "pi" instead of PiCode). They were restored from `HEAD`; each language only gains the new lines (`git diff --numstat`: 70 / 1, same as `source.json`).
  - **Documents:** ADR-054 in `DECISIONS.md`, section and entry in `AGENTS.md`, S17/T12 in `AJUSTES.md`, one paragraph in the README.
  - **For the release:** the GitHub wiki and the web (its *What's New*) are touched when publishing, not before.
  - **Tests:** connector suite 1,214 green, editor `tsc` clean, wizard files with no syntax errors.
  - **No build** with everything together.

- **2026-12-05 · Build with everything (1.148.21) and owner correction.**
  - «no pongas instrucciones por encima de estado ponlo debajo si quieres o en otro lado»: *Instructions* moves to right below *Status* in the *Agent* group (`managementSections`). Checked in the build: *Status, Instructions, Providers and models…*.
  - The build came out in Spanish: the page, the ideas, the *Suggest saving preferences* switch and the *Your instructions* row in *Cloud sync* show translated.
  - The build's *What's New* reports 3.1.17, so the new page (3.1.18) does not show yet: it will appear when the version goes up in the release.
  - Careful: the portable build has the owner's account session and sync turned on, so it uploads and downloads with their cloud like any other computer.
  - The *Save* / *Not now* card was not tested inside the app (it needs a chat with a model); it was tested live with pi (F3).
