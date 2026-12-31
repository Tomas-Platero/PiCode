# resources/onboarding/ — 🧭 The setup

What PiCode shows **inside its own window, over the editor that is already open underneath**: the account, the
layout, the model pi uses, the theme and where to start. On a first run and on an update the editor
is covered (only the logo) until the setup is done, each choice is applied as it is made, and nothing
restarts at the end (ADR-062 in `docs/DECISIONS.md`). The same page serves four situations; [`onboarding.js`](onboarding.js) reads
`mode` and starts from what is already configured instead of asking again:

| `mode` | When |
| --- | --- |
| `first-run` | there is no `onboarding.json` for this installation |
| `update` | the stored `onboardingVersion` or the product's major version changed |
| `setup` | `PiCode: Setup` from the command palette, with the editor already open |
| `import` | `PiCode: Import from Pi or VS Code`: the same window, only with the Import view |

## 🗺️ The five steps (2.3.0)

| Step | What it decides | What it writes |
| --- | --- | --- |
| **Welcome** | the PiCode account (optional); without an account, import from Pi, VS Code, VSCodium, Claude Code, Codex, Cursor or another agent on this computer, or start from scratch | nothing; import has its own view and scans the computer only when you continue |
| **Layout** | *Agent* or *Editor*, with an SVG drawing of each | `setLayout` |
| **Agent** | the model for new conversations, in **one list with a search box**: providers ready to use, subscriptions (browser sign-in) and API keys (OpenRouter, DeepSeek, Groq or another address). The bundled pi is the default and appears collapsed in one line; the computer's pi lives under *Advanced* | `setModel`, `addProvider`, `setRuntime` |
| **Look** | the theme, with a **preview beside it** (editor and chat in the theme's colours) | `setTheme` |
| **Phone** (Windows only) | Remote Mobile: what the phone may do, the switch, the app's QR and a one-time pairing code | `setExtras` (`mobile`), `phone.state`, `phone.pair` |
| **Ready** | the summary with a *Change* per row, where to start (folder, clone, blank) and a collapsed *Advanced* block: MCP, dictation, chat context, Gentle's tone and permissions | `setExtras`, `setContextMode`, `setGentle` |

No step is mandatory. Without a model, the Agent step says so, the rail
marks it with **!** and the summary paints it orange, but it does not block.

## 🧩 What is here

| File | Its only job |
| --- | --- |
| [`index.html`](index.html) | the skeleton: rail, five empty sections and footer. The content is painted from data. |
| [`onboarding.js`](onboarding.js) | everything the page decides: which step, what it shows and which commands it calls. |
| [`onboarding.css`](onboarding.css) | the look, with the product's **fixed** palette (canvas `#0B0F19`, rail `#111625`, card `#182030`, blue `#2563EB`, green `#10B981`). |
| [`import.js`](import.js) · [`import.css`](import.css) | the Import view: sources, collapsible categories and one checkbox per item. In `import` mode it fills the whole window. |
| [`flags.js`](flags.js) | the 14 flags of the language picker, as vectors (on Windows emoji flags render as letters). |
| [`l10n/`](l10n/) | the texts, one file per language (English plus 13). See its README. |
| [`preload.cjs`](preload.cjs) | the only bridge to the main process: named operations, no generic `invoke`. |
| [`host.cjs`](host.cjs) | the backend: loads `onboarding-host` from the connector and answers one command per process. |
| `media/picode.svg` | the mark, **copied verbatim** from `extensions/picode/media/picode.svg`. |

## ⚙️ How it paints

- **A single `render()`.** Every state change builds the step again as ordinary elements
  (`el()`) and `patch()` **fits them over what is already there**: nodes that stay are kept
  (by `key` or by order and tag), only what changed is touched. That way an input does not lose focus or
  the cursor while typing (the provider search filters as you type), a list does not jump
  and loaded logos do not flicker. It is still dependency-free JavaScript.
- **Handlers travel with the node.** `el()` stores each `on…` on the node itself and a single
  listener per type calls it; when a node is reused, `patch()` passes it the new handlers.
- **When the step changes** the page scrolls back to the top and focus moves to the step title (for screen
  readers and keyboards). Changes inside a step move nothing.
- **The rail shows each step's state**: number, ✓ if it has been seen, **!** if it needs attention, and
  below it what it has now (account, layout, model, theme). You can jump to any step.
- **The window does not repaint with the themes.** Hovering (or focusing) a theme only changes
  the preview; the window keeps the product palette.
- **Short motion** (≈200 ms) and **none** if the system asks for less motion
  (`prefers-reduced-motion`, at the end of `onboarding.css`).

## 🤖 What PiCode says

The bubble at the top (`COACH_SCENES`) is one short sentence per screen and, if it helps, a quieter
second one. Both are there from the start and stay: nothing changes on its own while it is being read.
Doing something gets a short reply in the same bubble. PiCode talks like a person beside you: everyday words
(«an AI», not «a provider»), no explanation of how things work inside, and no nudging people to hurry or
skip. The step itself has the details.

## ⌨️ Keys and buttons with a single meaning

- **Skip setup** = open the editor now, keeping what has been chosen so far. It is on every step
  except the last one and always means that.
- **Escape** closes whatever is on top (the Import view, a notice, the language list). It **no longer**
  skips the whole setup.

## 🔑 Things worth knowing

- **It writes nothing on its own.** Every write is a named command that goes through
  `host.cjs` → `extensions/picode/src/onboarding-host.ts`, and every answer brings the fresh state
  from disk, which is what gets painted again.
- **Testing a key does not save it.** *Test connection* (`testProvider`) asks the address
  which models it has and how long it takes; only *Connect* (`addProvider`) saves it, and the backend
  rejects it if the address does not list models. (Until 2.2 that tab called functions that no longer
  existed; the redesign fixed it.)
- **Subscriptions are listed by pi**, not by a list of our own. Its sign-in runs in a child
  process with the PiCode profile; messages are marked with `##picode##` because that
  output is shared with npm, and each attempt carries its number to ignore events from a
  cancelled one.
- **Credentials are never checked by default** when importing, and the window does not say they are
  encrypted because `auth.json` is not.
- **The editor is always uncovered.** Crashing or failing to load counts as "skip". Closing PiCode
  halfway through a first run does not: the setup comes back on the next start.
- **While the setup is up, only the setup writes.** The connector waits on
  `_picode.setup.whenDone` before it activates, and settings sync waits too. Anything new that
  writes the profile or talks to the person at start-up must wait with `whenPicodeSetupDone`.
- **The editor language** cannot be changed live: on a first run the computer's language is applied
  before any window opens; another one picked here is offered at the end with a restart question.
  See `docs/IDIOMAS.md`.
- **First time:** *Agent* is selected and saved from the start, and so is the PiCode Dark
  theme; a later setup respects what the person already has.

## 🧪 How to test it

**Without building the editor:** serving this folder and replacing `window.picode` with a mock before
`flags.js` lets you walk through the five steps in any browser (`?mode=first-run|setup`,
simulated system language). That is how 2.3.0 was verified in English and Spanish: focus in the
search box, Escape, Skip, theme preview and the API key flow.

**In the real window:** start the editor with `--remote-debugging-port=9222`, first delete
`<data>/onboarding.json` so it appears, and evaluate clicks inside the page over the
DevTools protocol (look for the target whose URL contains `onboarding/index.html`). The three checks that
matter:

1. **Skip**, and the **×** it has when opened from the editor, always end with the editor uncovered and `onboarding.json` written.
2. Without the file, the window appears again; with it, nothing new is created.
3. `PICODE_ONBOARDING_CONNECTOR=<connector>/out … host.cjs state` answers JSON with the pi
   version: the backend working without the editor.

Clicks sent over DevTools skip Windows, so also click **with the real mouse**: a drag region in the page
underneath (`-webkit-app-region: drag`) takes every click on the setup and nothing there shows it.

## 📍 Where the rest is

- The gate, the window, the IPC and the marker file: `src/vs/code/electron-main/picodeOnboarding.ts`.
- The backend: `extensions/picode/src/onboarding-host.ts` and `onboarding-settings.ts`.
- The command that reopens it: `src/vs/workbench/contrib/picode/browser/picodeSetupCommands.ts`.
- Copying it into the pack: `build/stage-distribution.sh` (step 3b).
