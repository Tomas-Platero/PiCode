# PiCode design

## ✨ Chat experience and first run

The chat shows when an image is being generated and shows the result of compatible tools. Previews are saved in a temporary location, are removed when PiCode closes or after 24 hours, and let you open the image from the chat.

> *"Quiero que cualquier generación de imagen sea con el diseño que hicimos"* — 2026-11-26

**Any tool that generates images uses that design**, regardless of the provider, the model or the tool name (`extensions/picode/src/generated-images.ts`):

- **Image inside the response**: works for any tool, including pi's code mode (`codemode`) and unknown MCPs.
- **Saved file** named in the text, even with words around it (NaN: «Image saved to C:\…\x.jpg (source URL: …)»), in a list, with spaces in the name or as `file://`.
- **Link**: downloaded only over `https`, with a maximum of 20 s and 8 MB, and only if it is a real image. If the tool also saved the file, the file is used.
- For files and links, the tool has to be for creating images: by its name (`generate_image`, `flux`, `dall-e`, `text_to_image`, `imagen`…), or because it combines something about images with something about creating.
- **Not**: tools that look at images that already existed get no preview: reading a file, browser screenshots, listings or searches.
- The same image returned twice appears once, and at most four per tool.

> *"Revisa que siempre se vea la imagen generada en su thumbnail por que cambio de sesión y deja de verse."* — 2026-11-28

**When you go back to a conversation, its images come back** with the same card, at the end of the response of their turn (`sessionReplay` in `sessions-provider.ts`). They are rebuilt from what the tool answered and was left in the transcript: the image inside the response and the saved files that are still on disk. Links are not downloaded on reopening, so opening a conversation does not wait for the network.

> *"haz que cuando hagas click en la imagen se abra su preview en un popup y puedas hacer varias cosas como aquí (ediciónes de imagenes de tamaño, etc)."* — 2026-11-28

**Clicking an image in the chat opens its preview in a window** over the darkened editor (`picodeImageViewer.ts`, command `picode.chat.openImage`; the click is wired in `chatMarkdownContentPart.ts`). Ctrl+click still opens the file in the editor.

- **View**: zoom with the wheel, the buttons or `+`/`-`; `0` fits the window and `1` shows the real size (also with double click). If the image does not fit, drag it to move it. With several images in the conversation, move from one to another with the arrows.
- **Edit**: rotate (`R`, `Shift+R`), flip (`H`, `V`), crop by dragging a box (`C`, Enter to apply) and resize (`S`) with width and height, lockable proportions and 25 %, 50 %, 75 % and 200 % shortcuts. Undo (`Ctrl+Z`) and *Back to original*.
- **Take it with you**: copy (`Ctrl+C`), *Save as…* (`Ctrl+S`; PNG, JPEG or WebP by name), *Add to chat* (attaches the image, edited or not, to the open chat to ask pi for changes), open in the editor and show in folder.
- The original is never touched: changes only come out when copying, saving or attaching.
- The arithmetic (zoom, fit, size, crop, format on save) lives separately in `picodeImageViewerData.ts`, with its tests.

> *"me gustaría que como aquí cuando el plan se desarrolla en la vista agéntica se muestre en un archivo a parte y no en mitad del chat."* · *"y que ese plan se guarde o algo no? para poder volver a revisarlo"* — 2026-11-30

**📋 Plan mode, as in Claude Code.** The *Plan* switch in the chat box (next to the reasoning level) or `/plan` turns it on for that chat; `/plan <task>` turns it on and plans the task. While it is on:

- pi **changes nothing**: `edit` and `write` are rejected and `bash` only lets read commands through (`ls`, `cat`, `grep`, `git status`, `git diff`…). The list follows pi's plan example.
- When the plan is ready, pi calls `present_plan`. The plan **is saved** with its conversation in the PiCode profile (`<profile>/plans/<session id>/`; with an external pi, in the editor's store; never in `~/.pi`) and **opens as a separate document**: in *Agent*, next to the chat. In the chat only a short card with *Open plan* remains.
- The chat asks *Approve and start* / *Keep planning*. Approving turns the mode off and pi starts in the same turn; keeping planning leaves it on and the next plan replaces the saved one (one per conversation).
- Answering in your own words also works («claro», «cambia el paso 2»): pi reads the answer and, if it is a yes, leaves plan mode (`exit_plan_mode`, which only works right after that answer) and starts.
- **The plan belongs to its session:** it is saved as `<profile>/plans/<session id>/<title>.md`, so the tab carries the plan's title. It is only visible while its session is in front: switching to another closes it and coming back reopens it. If you close the tab yourself, it does not come back by itself.
- To review it again: *Open plan* in the chat card, or right-click on the session → *Open Plan*.

Where it lives: `extensions/picode/src/plan-mode.ts` (the extension each chat carries, with its tests), `plan-mode-ui.ts` (where it is saved and how it opens) and `picodeChatPlanChip.ts` (the switch).

> *"pero no quiero una viso predeterminado quiero algo con mejor diseño algo que avise al usuario que se ha saltado esa opción del setup y para que el chat funcione necesita un proveedor y elegir modelo"* — 2026-12-03

**🚀 Prepare the chat, in the chat itself.** If a provider or a model is missing, a card floats right above the input box (in *Agent* and in *Editor*; `picodeSetupNudge.ts`). If the wizard was skipped it says so (*You skipped this part of the setup*; the wizard leaves `skipped: true` in `onboarding.json`). It has two steps, *Connect a provider* and *Choose a model*, which tick themselves as soon as they are met, wherever they are done from; *Open the full setup* opens the wizard. It takes the width of the chat box and cannot be closed: it stays there until both steps are done (*«hasta que no tengas un proveedor + modelo que siempre salga explicando que te queda»*, 2026-12-10). With both steps done it says *All set!* for a moment and leaves. No animations with *Reduce motion*.

> *"Quiero que el picode de bienvenida de sesión sea animado"* · *"y podría saludar?"* · *"mejora el saludo"* — 2026-12-03

**👋 The greeting robot is alive.** In the empty chat, the PiCode mark appears with a jump, floats, blinks and its antenna pulses. When it appears, and every time you hover over it, it waves: it takes momentum, raises its right arm and moves the hand from the elbow, with eyes in `^ ^`, the body tilted, a little antenna hop and two small lines next to the hand. At rest the drawing is the usual one. With *Reduce motion* (or the system setting) it stays still. Chat only: the *Welcome* page uses the mark without animation. Where it lives: `buildPicodeProductLogo({ animated: true })` in `picodeProductLogo.ts` (the pieces), `chatViewWelcome.css` (the movement) and `chatViewWelcomeController.ts` (when it waves).

**🏠 The Welcome page.** Under the mark and the name *PiCode*, one sentence of what it is and four cards: *Open Folder*, *Clone Repository*, *Set Up PiCode* (the setup, shown over the editor) and *Settings*. Below, *Recent*: up to five folders opened lately, each with its name and the folder it sits in, never the full path. No slogan under the name, and the long product name is not used there because it was cut off in a narrow editor. Where it lives: `gettingStarted.ts` (`welcomeCard`, `renderRecentFolders`) and `gettingStarted.css` (2026-12-24).

**✨ The *Settings* icons move, each one with its scene.** Each icon in the side menu is drawn in pieces and, on hover, does a short gesture once and only once, its own for what it represents: in *General* the little circles slide along their bars, in *Themes* the brush dips into each palette slot and colours it, in *Files* the front sheet passes and reveals the one behind, the *Chat and agent* robot blinks, the *Terminal* cursor types and blinks, the *Memory* disks light up one after another, the *Updates* arrow falls, the eye looks to the sides and blinks, the keys are pressed in order, the heart beats with its wave, the *Import* arrow enters the box, the *Account* person nods, the *Cloud sync* arrows spin, the plug connects with a spark, the shield redraws its mark, the *Status* needle sweeps, the *Providers and models* screen writes its lines, the two *Agents* robots jump in turn, the *Gentle AI* star spins and sparkles, the *Skills* bulb lights up, the *MCP servers* lights blink, the *Packages* lid opens, the *Tools* wrench tightens, the *Usage limits* bars grow and the *All settings* lines come in. *Editor* keeps its icon and stretches.

**🧩 The same at the top, on the right and in the sessions column.** The buttons in the top bar, the tabs in the right bar (and the side one in *Editor*) and the sessions column use the same drawings: the switch robot blinks and `</>` opens its brackets (also when switching layouts), the sidebars and the bottom panel slide in if they are open or peek out if they are closed, *Customize layout* rearranges its areas, the magnifier searches, the branch is redrawn, the *Problems* triangle shakes, the output raises its lines, the bug scurries, the *Extensions* piece fits in, in *New session* the speech bubble is drawn and a **+** appears inside it, the **+** of *Projects* shrinks and bounces, the *Library* books move, the gear turns, the folder shows a sheet, *Refresh* turns around and the *Filter* funnel drops a drop. In *Status* and in the chat too: the *This computer* monitor writes its lines, the two halves of *Changes* move apart, the plug connects, the database lights up its disks, the pulse is drawn; in the chat greeting the magnifier, the bug and the changes; in the input bar the **+**, the model star, the *Plan* checkboxes tick, the clock turns, the microphone picks up waves and the send arrow goes out the top; and the account gear turns. In *Editor*, the same: the left bar, the chat buttons (new, settings, "...", maximise, close), the back and forward arrows and the explorer buttons (new file, new folder, collapse); the PiCode mark in that bar is not redrawn, it jumps whole, and the account photo nods. MCP server logos are not touched: they are brands. Where it lives: all drawings in `picodeIcons.ts`, the movement in `media/picodeIcons.css`; `picodeIconSwap.ts` puts them in place of the editor icon (the button stays the same: its help text and its click do not change); in the explorer, search, source control, debug and extensions tabs, which PiCode paints with a mask and not with an editor icon, it removes the mask and the drawing takes the colour the bar gives that tab, and the *Settings* menu paints them itself (`picodeSettingsNav.ts`).

**🎛️ *Playful animations* turns them off.** In *Settings › Accessibility*, below *Reduce motion*: when off, the greeting robot and the *Settings* icons stay still, for whoever prefers calm or saving a bit of energy. *Reduce motion* still turns everything off, this included. Under the hood: the `picode.playfulAnimations` setting puts `picode-still` on each window's `body` (`picodePlayfulMotion.ts`) and the stylesheets do not animate under that class.

**📅 Send later**, with its header icon in its own box and closer texts (*Keep going*, *A fresh chat each time*, *All set! pi will get it…*).

The wizard offers providers from the start and prepares Pi in the background. If Agent is chosen, the first run shows the mark while that view is being prepared. When switching between Agent and Editor, the current view stays visible until the new one is ready and both fade into each other. The reduce motion option removes the fade.

> How the product should be, as far as we know today. The owner's sentences live in
> `AGENTS.md`; their full vision, in `docs/VISION.md`. This document says **how it all fits
> together**. The `patch` files that appear in historical documents no longer exist: the tree lives in
> the tree.

## 💡 What PiCode is, in one sentence

A **VS Code compiled from its source** where **pi is the native agent**, not an added
extension. No Copilot anywhere, and everything integrated as if the editor had always
been like this.

## 🧱 The layers

```text
  VS Code source 1.135.0   (host/upstream/stable.json — the provenance pin)
        │
        │  the own tree:   ← VSCodium's changes and ours, already inside
        │
        │  + product.json ← the product (name, icon, gallery, settings, version)
        ▼
  PiCode  ────────────────────────────────────────────────┐
        │                                                  │
        │  THE CORE                                        │  THE CONFIGURATION
        │  · Chat and Agent (the surfaces)                 │  · The own profile
        │  · Settings, PiCode node                         │    (nothing outside)
        │  · The agent host (Node process)                 │  · Providers and keys
        │                                                  │  · Skills and packages
        │  THE CONNECTOR  (extensions/picode)  ┤  · Sessions
        │  · Bridge to pi: providers, SDK, models          │
        └──────────────────────────────────────────────────┘
```

### 1. The own source and the product delta

The VS Code tree **is no longer cloned and patched on every build**: since 2026-09-27
the tree **is PiCode's source**, versioned in this repository, with VSCodium's changes
and our own already inside. The build neither downloads nor applies patches; it compiles that
tree.

The product lives in `product.json`, at the repository root: name, icon, its own data
folder, gallery and the **number** that extensions read, all versioned.
`build/distribution/` provides the first-run settings, the pinned pi and the branding.

**Provenance and number are not the same thing.** The `host/upstream/stable.json` pin records which VS
Code the tree descends from (1.135.0); the declared number (`set.version`, ahead of the pin) is raised
so that extensions asking for `engines.vscode: ^1.144.0` keep installing. It is a measured
decision, not a rebase: see ADR-016.

**Why this way and not someone else's binary:** anyone can audit and rebuild it. The installer
is still the path for whoever just wants to *use it*.

### 2. The core: the surfaces belong to the editor

What the user sees is **Chat and Agent**, and **their settings**. There is no PiCode panel, no
tab, no settings page of its own. pi's settings live in the **PiCode** node in Settings (previously "Chat").

### 3. The Host: pi

pi is the agent that executes. It has **its own loop** —its file, terminal,
search and memory tools— and its catalogue of model providers.

It lives **inside the core**, split in two for a technical reason worth not forgetting:

| Where | What it does | Why there |
| --- | --- | --- |
| `src/vs/platform/agentHost/node/pi/` | The agent host: opening a pi session and translating what it says and does into what the editor understands | It is the **core process that does have Node**, and it is the same place where VS Code puts its other agents |
| `extensions/picode/` | The **connector**: provider catalogue, models, keys, profile | It is a **core extension** — it compiles with the editor and travels in the binary. Node is here, and the bridges go here |

> **Status (2026-10-16):** today driving pi runs in the connector (`agent.ts`, in process); the `agentHost/node/pi/` host is prepared but not plugged in (`HARNESS.md`, Part 1 §5; `TAREAS.md` #3). What this section describes is the destination.

**This is not an extension next to the editor.** Everything under `extensions/`
*is* the editor: they are `git`, `github-authentication`, `markdown-language-features`… and the
connector is one more. **It draws nothing**: no chat, no modals, no settings of its own. If something
needs a surface, the surface goes to the core.

### 4. The Harness: pi's package layer

Nothing is reimplemented: pi loads **packages** from its profile, and those packages bring
skills, subagents, chains and themes.

What PiCode does is **show it**: its skills and its agents appear in the editor
because **the agent host itself discovers them on disk**, not because an extension reads them.

### 5. The configuration: the own profile

**Everything** —pi settings, credentials, models, packages, skills, MCPs and sessions— lives in
**the PiCode profile**. Nothing is read or written outside.

**Memory is the exception, and by design.** It lives in `~/.engram`, next to that of any
other agent on the machine: it belongs to the user, not the product. The profile does not store it; the profile
knows *where it is*. It is reused if it exists and created if not; never moved or overwritten. Its cost
is accepted and noted: **it does not travel** with the profile the day the cloud exists
([ADR-022](DECISIONS.md), [`ENGRAM.md`](ENGRAM.md)).

And this is not just isolation: it is **the unit that gets uploaded and downloaded** the day the
cloud is sold. A profile shared with the machine cannot be uploaded or overwritten from a
product.

### 6. Model providers

**There is no fixed model and the system does not need to be built**: pi already ships **41 providers**, eight
with an account (Claude Pro/Max, ChatGPT, Copilot, xAI, Meta, Kimi, OpenRouter, Radius) and the rest
by key.

The work is **to show it**: that models appear in the editor's model window, and that
connecting one is done **from the Chat** — with an account or with a key. No special permissions: the
editor's door for registering models is **stable**.

### 7. The external Host (optional)

By default the built-in pi is used. If the user wants, they can:

- **connect to a pi living outside** to use **its data and its settings where they are**
  (through its protocol: RPC, WebSocket or whichever it exposes), or
- **bring its settings over** to the PiCode profile, as **an opportunity that is offered**.

**The only absolute thing is the direction: nothing is written to the external pi.**

### 8. What is sold

The program is **free and complete**. What is sold is **storing all the settings in the
cloud** —PiCode's and pi's— as **a single thing**, which is exactly
the own profile.

## 📐 The design rules

1. **There is no PiCode surface of its own.** Chat, Agent and their settings.
2. **Nothing is written outside the PiCode profile** — except the user's memory (`~/.engram`),
   which is shared with other agents by design and is never moved or overwritten.
3. **What pi already brings is not reimplemented.** It is shown.
4. **A fact appears once.** If it can be read in three places, two are too many.
5. **What demands action is a button.** "Restart pi" is not information.
6. **The connector does not draw.** If it needs an interface, the interface belongs to the core.
7. **Nothing is marked as done without seeing it work.** This repository's record has
   three cases to the contrary.
8. **Loading states: skeleton, not empty or lying.** What waits for pi, engram, git or the
   cloud shows the shape of what is coming (`picodeSkeleton.ts`), not a blank area nor a
   «Nothing running» that is not known yet. Rules: only if there is nothing stored to paint (if there is,
   it is painted); with the shape and height of the real row, so nothing jumps; invisible for the first
   150 ms; no text (the area is marked busy for screen readers); the shimmer only with
   motion on; and a wait that does not end (20 s) stops painting, never keeps spinning.
   Where it already is: *Status* column (MCP, tasks, memory, branch, changes), conversation list and
   account in the sessions column, usage ring, *Library* and *Usage limits*.
   Pending: history when opening a conversation (the chat does not warn that it is loading), model
   selector, *Connectors*, *Packages* in *Settings*, *What's New*.

## 🚶 The user journey

1. **Installs PiCode and opens it.** Nothing needs configuring to start.
2. **The first-run wizard** asks what to do: use the built-in pi (the normal thing),
   connect to an external pi, or bring over the settings they already had.
3. **Connects a provider** from the Chat: chooses ChatGPT, Claude, DeepSeek… and connects it with
   their account or with a key.
4. **Talks to `@pi` in the Chat**, which is the editor's. With its tools, its memory and
   its skills.
5. **Everything stays in their profile**, ready to be uploaded when the cloud exists.

## 🗣️ The words

Everything the user reads is **in English** in the code, and PiCode carries its own translations into
**13 languages** in four places: the editor (mixed over the installed language pack), the
first-run window, and —in the connector— the string bundle and the manifest titles. The
marketplace language packs only translate stock VS Code: without this, everything of ours would
stay in English even if the editor is in Chinese.

Two files are **generated** from the code (`source.json` and `bundle.l10n.json`); the language files
are written by `build/l10n.mjs merge` from already translated pieces, and `check` counts keys,
compares `{0}` and stops CI when a language is half done. The detail, the tool and the rules for
writing new text: [`IDIOMAS.md`](IDIOMAS.md).

## 🚫 What PiCode is NOT

- A panel of its own, a tab of its own, settings of its own.
- An extension next to the editor.
- Writing to the machine's pi.
- Reimplementing providers, OAuth, skills or the orchestrator.
- Trimming features to sell the cloud.

## 🤖 The two layouts: Agent and Editor

`picode.appearance.layout` chooses how the window is divided. *Editor* is the usual VS Code and
the default value. *Agent* rearranges the same editor pieces, without opening another window (VS Code
ships a separate "Agents Window", `src/vs/sessions`, which we do not use):

| Area | In Agent |
| --- | --- |
| Left | The sessions column (`picodeAgentSessionsView.ts`), described in [The sessions column](#the-sessions-column-2027-01-01); in the secondary sidebar |
| Centre | The chat, without its sessions list inside (the bottom panel, docked to the left) |
| Next to the chat | An open file is placed to its right; with no files, the editor hides and the chat takes the space |
| Right | The main sidebar, with its views as tabs at the top. **Status** (`picodeStatusView.ts`, the `picodeAgentOverviewView.ts` panel) is the first: environment (computer, folder, branch), context used by the conversation, MCPs (pi's MCP servers, with *Sign in* if they ask for it), changes (lines added and removed without saving in git, `+N −M` as in Claude Code, with the number of files on hover and *Review*; clicking the row or *Review* opens a tab with all changed files and their collapsible diff, each with its own `+N −M` in the header (the editor's multi-file changes view, `diffEditorItemTemplate.ts`), like Claude Code's change list; when it opens the right bar narrows to a column (320 px) with Status as the open tab, and when it closes it returns to the width it had if nobody moved it meanwhile; opening or closing a file only shares the space between the chat and the file: the side columns only take their initial width when entering Agent; the connector reports it with `git diff --numstat HEAD` plus the lines of new files, `diff-stat.ts`) and **Tasks** and **Memory**: the same as the Tasks and Memory blocks of the PiCode panel show, which does not appear in Agent (its views carry `config.picode.appearance.layout != agent`). Tasks lists what is running (an agent opens its transcript; a job, its output) and *Finished* unfolds what is done; turning on `picode.chat.tasksAboveChat` in *Settings › Chat and agent* moves Tasks out of Status and draws that tray above the chat box instead; Memory gives the count with version and last write, the open folders with their memories, *Search memories…* (results appear right there and open with one click), *Check memory* and *Update* if there is a new engine. The connector gives the data with `picode.tasks.data` and `picode.memory.summary`. It is **either column or tab, never both**: with the wide bar (600 px or more) it is its own column to the left of the bar and its icon leaves the top row (the context key `picodeStatusColumnShown` hides the view; if the Status tab was open, the bar switches to the explorer). With the narrower bar the column goes away and Status returns as the first icon in the row; if Status was the open tab before widening, on narrowing it opens again (unless another was chosen by hand meanwhile). When entering Agent the bar's icons are ordered: Status, explorer, search, source control, terminal, problems, output, debug console, debug, extensions, and the rest behind (`orderReviewTabs` in `picodeLayoutStyle.ts`, which rewrites the bar's saved order). The first time, problems, output and debug console leave the row (they keep their shortcuts and right-click on the row); if the user puts them back, they stay. On opening it paints right away: environment, changes and tasks are known by the editor, and MCPs and the `+N −M` come from the last thing seen in that project (`picode.status.lastSeen`, saved with the workspace) until pi starts and refreshes them. Then files, search, changes, terminal, problems, output… |
| Outside | Icon bar and status bar |

**How it is made** (`src/vs/workbench/contrib/picode/browser/picodeLayoutStyle.ts`): with the
editor's own settings — `workbench.experimental.modernUI`, `workbench.sideBar.location: right`
(the secondary goes to the left), `workbench.activityBar.location: top` and
`workbench.statusBar.visible: false` —, the panel position on the left and moving view
containers: the chat to the panel; terminal, problems, output and debug console to the
right bar; sessions to the secondary.

**Each window has its layout** (2026-11-30): with two PiCode windows open, one can be in *Agent*
and the other in *Editor*. What belongs to *Agent* lives only in that window and never touches what the others see:

- The choice is saved per workspace (`picode.layout.window`) and fixed in memory before
  drawing the window (`PicodeWindowLayoutContribution`, *BlockStartup* phase). The user setting
  `picode.appearance.layout` only says which layout a window with no choice of its own opens with:
  the last one chosen or the wizard's.
- The four editor settings go as in-memory values for that window; the user's are not
  touched. Earlier versions wrote them to the user settings: on start the saved ones are restored
  once (`picode.layout.editorSettings`).
- View containers are moved with `setWindowViewContainerLocation`, a PiCode addition to
  `viewDescriptorService.ts`: its place is saved per workspace
  (`picode.views.windowContainerLocations`), it does not enter `views.customizations` (the registry
  shared by all windows) and it is not undone when another window changes that registry.
- Everything that changes the layout goes through `setPicodeWindowLayout`: the switch, the palette, *What's
  New* and the *Layout* row in Settings.
- Two windows with **the same folder** share a layout, because what is remembered is per folder.

The panel position is saved per workspace and *Editor* gives it back. Tweaks to the core, marked
`PiCode`: in Agent the chat does not draw its own sessions list (`chatViewPane.ts`), the editor and
the panel can hide at the same time (`layout.ts`) and the sidebar splits into two columns
when it is wide (`sidebarPart.ts`, `sidebarSideColumn.ts`), with the status panel inside its own
view so there is still somewhere to choose it even if the right part shrinks.

**The first time** a workspace enters Agent (`picode.layout.agentArranged`, cleared when
going back to Editor) the columns are arranged once only: sessions on the left, the right bar
narrow (320 px) with only *Status* open, and the chat and the Welcome page in equal parts
with what is left. Following starts touch nothing: whatever the user left stays. The row of
icons in the sessions column is not drawn (it only has one view). The Welcome page opens by
itself until the user closes it once (`picode.welcome.dismissed`, `startupPage.ts`); closing the
window does not count as closing it.

**Pending to match Claude Code's agent view:**

- A browser tab in the right bar (the integrated browser today opens as an editor).
- Reviewing the agent's changes in the right bar, with accept / discard per file.
- The agent's tasks and plan as a tab in that bar.
- A top bar with the session title instead of the search box.
- Projects as groups in the sessions list.
- In *Changes*, the lines added and removed (today only the number of files) and a button to create the PR.

**Back to factory:** the *PiCode: Reset Layout to Default* command puts each piece where VS Code
puts it (chat on the side, terminal and problems at the bottom, icon and status bars visible,
sidebar on the left), whatever the Agent layout remembered.

## 🤝 Agents, jobs and what pi does on its own, in the chat

> *"Habría también que revisar cuando lanza un nuevo agente o tarea que se vea mejor"* · *"quiero un buen diseño para que el usuario pueda verlo bien"* — 2026-12-01

- **One card per response for its agents.** The first time pi launches an agent in a response, the chat paints a card: at the top how many there are and how they are doing (*1 finished · 2 running · 1 min*) and *Open in Tasks*; below one row per agent with its task, its role (`worker`, `explore`…), what it is doing now in words (*Editing files*) or how it ended (*Finished in 66 steps*), and the time. gentle-pi calls (`subagent_run`, `subagent_wait`…) no longer appear as separate rows.
  - Under the hood: the connector writes in the response a ` ```picode-agents ` block with only the chat and the time; the rows are read live by the editor (`picode.agents.cardRows`) and it repaints when the agents change. When they all finish, the connector saves the card so a reopened chat keeps showing it (`agent-cards.ts`, `picodeChatAgentCards.ts`).
  - **What each agent did** (its page, on opening a row): the reasoning comes out open, in the same soft amber as the chat and with its line beside it; each tool folds under its name (`bash`, *tool*…) with the command and output inside, on light green if it went well and light red if it failed (`agent-transcript.ts`, 2026-12-07).
- **Every background job has its live card from the start.** When the agent leaves a long command running, the chat draws its card right there: the label, its state (*Running*, then *Done*, *Failed* or *Stopped*), its time and the output it is printing, refreshed while it runs and capped to its last lines. When it ends the same card says how it went and keeps its output, and *Show output* opens the whole log. Under the hood the connector writes a ` ```picode-job ` block with only the chat and the job, answers `picode.jobs.card` with the live row (reading the job's output file), and keeps the ending so a reopened chat still shows it (`JobCardBook`). An older block with no chat/job reference still draws its one-line finished card.
- **Shell commands also show their transcript live.** `bash` and `powershell` calls get their own card as soon as they start (` ```picode-cmd `): the command, *Running*, its clock and everything it prints, auto-following the bottom unless the reader scrolls up. When it finishes the card shows *Done* or *Failed* with the output it produced. The same live output still goes to the *PiCode Commands* output channel, and the card's ending is kept for reopened chats (`CommandCardBook`).
- **What pi does on its own, as a line, not as a message of yours.** A turn that pi launches when a background job finishes no longer appears as a bubble on the right: it is a thin centred line (*Continued on its own after "Build" finished*). Below, its steps folded under *Finished in N steps* and said in words (*Ran npm test*, *Read job-5.log*) and what it wrote; the job's own card already says how it ended.
- **The sessions list says which conversation is busy.** With agents or its own turn running, the row carries the loading indicator and *2 agents working* or *Working on its own*.
- **What is not invented:** gentle-pi does not publish each agent's result, so the finished row says how many steps it took, not a summary. There is no progress bar because the agents do not publish their progress. The reasoning fold titles ("Waiting for child") are written by the model, not by PiCode.

## The search box (2026-12-17)

> *"Quiero un buscador para todo, no solo sesiones"*

- A single centred window (`picodeAgentSearch.ts`) for *Agent* and *Editor*; it is also
  *Editor*'s chat *History*.
- Three columns: categories on the left, results in the centre and on the right the
  preview of the chosen one. With the window narrow, the preview goes away.
- Categories: *All*, *Waiting for you*, *Sessions*, *Files*, *In files*, *Commands*,
  *Settings* and *Memory* (Tab changes category). *In files* and *Memory* search from
  two letters. Where each one comes from: `picodeSearchSources.ts`.
- The robot with the magnifier lives at the bottom of the categories and goes faster while searching. Still with
  *Reduce motion* or without *Playful animations*.

## The conversation (2027-01-01)

- **Your message** is a bubble with a soft wash of the theme's accent and your photo beside it. **PiCode's answer** has its mark at the left and no name. In a chat narrower than 460 px the mark goes above the text, so the text keeps the width. An answer PiCode carries on by itself does not repeat it.
- **The files an answer made** are cards under it, with what is inside them in small, their type and size, and *Open*, which opens them as the Library does. Three at most; the rest are one click away in the Library. Code files have no card: they are in *Changed files*. Reopening a chat brings the cards back, and a file that is gone shows none.
- **The line under an answer** (listen, try again, copy, the time and the model) always shows on the last one and on hover on the others. A reopened answer has no time or model: the conversation does not keep them yet. Copying or listening leaves the cards out.
- **Windows that open over everything** (pictures, search, scheduled tasks, What's New…) go above a web page open in the browser. Each new one is added to `common/picodeOverlays.ts`; a test fails otherwise.

Where it lives: `picodeChatParts.css`, `picodeChatFileCards.ts`, `picodeArtifactOpen.ts`, and `filesBlock` in the connector's `agent-cards.ts`.

## The sessions column (2027-01-01)

> *"a la sidebar de la izq en modo agente hay que darle mejor diseño, revisa como lo tiene hermes o otros cli"*

**Hermes's design** (2027-01-01, *"quiero el diseño de hermes, algo que podamos hacer igual"*), with PiCode's mark and colours. Two columns: the menu, and a panel that stands over it.

- **The menu.** PiCode's mark and name with the magnifier on top (it opens the search window); *Sessions* and *Inbox*, which choose what the panel shows; then the pages, and the account at the foot. The row of what the panel shows has a soft background; the row of the page on screen wears the accent. *Inbox* carries the number of sessions that wait for the person.
- **The panel.** Its title, *Mark all as read*, *Refresh* and *Filter*; the *New session* button with its shortcut; and the sessions.
- **New session in…** The arrow of the button lists the open projects, a branch of its own and *Add Project…*. A chat remembers the project it was started in, and a conversation opened from the list goes on in the one it ran in (`foldersFrom` in `session-cwd.ts`, `picode.session.bindFolder`); before this, every chat worked in the first folder.
- **A card per project**, in the workspace's order: its tile (its own picture, the icon it was given, or its initial, on its colour), its name and how many sessions it holds. A click folds it, each on its own; the **+** starts a session there; the right click has what *Projects* had (Explorer, terminal, customize, move, remove). A project with no sessions still has its card. With several projects each card shows its last six and the way to the rest. What cannot be placed in an open project goes under *Other*. Dropping a folder on the panel adds it.
- **The pencil on the card** opens *Customize project*: the name, a picture (chosen or dropped on the window), or an icon; and a colour, which lights the whole card. The picture is stored as a 96 px copy in the profile, so the original can be moved or deleted. A logo with a transparent background keeps its whole shape.
- **Inbox** holds *Needs attention* and *Drafts*, which used to sit over the sessions.
- **One line per session** (34 px): its name, and its age at the end. A dot only when there is something: blue if unread, amber if it waits for the person, the loader while it works. The branch is an icon with its card; the changed lines need more than 300 px.

The column starts at 460 px, or 29 % of a smaller window. A start that finds it under 240 px, where titles and *New session* are cut, widens it again, and a window arranged when it had one column gets the new width once; any other width is the person's own and stays. Under 360 px there is no room for both and they stack in one column: the menu (with *Store*, *Memory* and *Control panel* in a small menu that *More* opens and that closes on picking one), the panel and the account. A new Agent layout starts at 460 px (or 29 % of a small window); whoever already had a width keeps it. `layoutBody` puts the `two-columns` class and `picodeAgentLayout.css` does the rest. The cards are `IAgentSessionProjectCards`, an option of the editor's own sessions list: without it the list is the one of always.

The right bar keeps its width (320 px to start with) when a page or a file opens beside the chat: the widths are noted before the editor comes back and put again after. A start that finds it under 240 px gives it the 320 back.

The *Run and Debug* icon of the right bar opens PiCode's *Debug* page here too, in the chat's place, and a second click closes it. VS Code's own view stays behind its shortcut.

The chat's two small things, changed the same day: what is attached to a message is a soft pill with the cross at the end, and a connector that isn't working is one grey line with *View connectors* (`mcp-notice.ts`), once per window. The browser's calls no longer add a row with their code name.

Questions are drawn by PiCode instead of the system's box (`picodeDialogStyle.ts`; `window.dialogStyle` changes it back). Adding a project, or changing their order, never cuts a chat that is working: the extensions then keep running through the change instead of restarting (`workspaceEditingService.ts`, `relauncher.contribution.ts`). The added folder is trusted without asking, and a chat that had already spoken goes on in its own transcript (`live-chats.ts`). What PiCode is doing always goes below the text of its answer, because its header is only the mark.

A project's card holds all of its conversations, whether they were held with the project open alone or next to others: the folder each one ran in says whose it is (`windowSessionsReport` in `sessions-provider.ts`). *Other* keeps only what this same group of projects filed for a folder that is no longer open. Before, a group listed only its own conversations, so opening a second project emptied the first one's card. The Library, the launched agents and the search in past conversations follow the same rule.

Each chat owns its task list, agents, commands and waiting messages: nothing of one chat is shown in another or dropped when another one is built again. A row whose conversation is open in this window goes back to that live chat (`picode.agent.chatOfConversation`, asked by `agentSessionsOpener.ts`); only the others are read from their transcript. The list marks every conversation that is answering or has agents out. When something only adds to a session (a project, a connector, a skill), it is built again once its own work is done. Entering a multi-project workspace carries the window's stored data over (`storageService.ts`), and commands left running hold back the restart of the extensions (`picodeAgentStatusPill.ts`).

The messages of a chat decide one by one whether its session is built again (`takeTurn` in `live-chats.ts`), and building waits for the answer in flight, so a setting changed in between never cuts it. A change of projects, connectors, plugins or skills also waits for the chat's agents and commands, and the chat says so once; a choice about what the agent may do is followed on the next message. Agents at work hold back the restart of the extensions like commands do. A conversation reopened from the list goes on in the worktree it ran in. The sessions list marks the chat in front, and none while that chat has no row yet (`picodeSessionMark.ts`). A worktree session remembers the project it was made for (`session-git.ts`), so two projects of one repository do not swap sessions. When a notebook or a file in an extension's own editor keeps the extensions from restarting after a change of projects, a notice says so and offers the restart (`picodeExtensionsKept.ts`).
