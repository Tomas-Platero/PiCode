# 🎛️ Control panel

> *"vamos a construir un panel de control de windows con todos los datos que podamos mostrar de picode. Procesos, datos de tokens, etc"* · *"Pi-sessions mira este package para parte del panel de control"* → *"Úsalo como inspiración y empieza a construirlo"* — 2026-12-18

A page that says how PiCode is doing on this machine: what is running and how much it spends, chat tokens and cost, and how much of the plan is left. Like the *Changes* page, it can move to its own floating window (**New Window**).

## What it shows

| Section | What is there |
| --- | --- |
| **Overview** | Four figures (what runs, chat tokens and cost, plan) and the most active programs. |
| **Running now** | The full list, with a logo or icon: each editor process (window, extensions, graphics, network, terminals, language servers with their extension's name) with its process number, processor and memory; the agent, the memory engine, connected tools (also those not running) and background jobs; the agent plugins and the extensions (built-in and own) with version and size on disk. Buttons All, Running, Tools, Plugins, Extensions and Built-in with their count, a search by name and each column sortable from high to low with one click (another reverses it). |
| **Tokens and cost** | Sent, written, read from cache and saved to cache, context in use and cost. Only for the chat you are in. |
| **Plan limits** | Each window of each plan, with its bar and when it resets. |

**The robot at the top says how everything is going:** resting (nothing running), working (something is running; the antenna pulses faster) or agitated if any plan window passes 80 %. With *Reduce motion* it stays still.

## Where the data comes from

- **Chat figures and plans:** the same command *Status* already reads (`picode.setup.status`). Nothing new.
- **Programs:** `extensions/picode/src/control-panel.ts`. Lists **only the descendants of the editor's main process** (never a foreign program), with a single Windows query (`Get-CimInstance Win32_Process`, ~0.5 s) or `ps` outside Windows. Processor is the difference between two readings of used time, so the first reading shows 0 %.
- **Plugins and extensions:** `picode.controlPanel.parts` reads the profile packages (version and size on disk) and the editor extensions. They run inside the agent or the editor, so they have no processor or memory of their own; the script explains it on hover.
- **Stop:** `picode.controlPanel.stop` repeats the list and rejects any number not in it; the editor and unclassified programs can never be stopped from here.
- **When it refreshes:** every 5 s while the page is visible, without starting a reading on top of another, and without redrawing if nothing changed.

## What was taken from `pi-sessions`

Only ideas, not the package: its *Handoffs* board (state, age and stop actions per row) inspires *Running now*, and its local session index is left for a *Sessions* tab with search. It is not installed: it clashes with Gentle's subagents and session messaging, launches subagents in tmux/Herdr windows (does not fit Windows) and starts them as trusted.

## Where it is

- **Agent:** *Control panel* row in the sessions column, under *Memory*.
- **Both layouts:** *Help › Control Panel* menu and the palette (*PiCode: Show Control Panel*).
- **Editor:** also, its icon (the dashboard) in the left bar; with the page closed, the column offers a *Show Control Panel* button.
- **Debug also floats:** the *Debug* page carries *New Window* in its controls, with the same mechanism.

## Tests

- `extensions/picode/test/control-panel.test.ts` (part of `npm run test:connector`): program names, editor root, only descendants, what can be stopped, Windows and `ps` readings, and the processor calculation.
- `src/vs/workbench/contrib/picode/browser/test/picodeControlPanelData.test.ts`: robot mood, tightest plan window and formatting of times, sizes and tokens.

## If an update fails

PiCode's notice offers *Copy details* and *Report on GitHub*: they copy or open an issue with the message, its cause, the version and the platform, without paths, accounts, keys or chat text. If an earlier update is still waiting for a chat to confirm it, the notice says so in those words.

## Pending

- Tokens and cost **for the day and by model** (today only the current chat): requires adding up the profile's conversations.
- *Memory*, *Connections* and *Health* tabs, and *Sessions* with search.
