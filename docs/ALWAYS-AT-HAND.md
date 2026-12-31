# Always at hand

> *"Haz el paso 3 y luego detente: PiCode siempre a mano: bandeja, arranque con Windows y atajo de entrada rápida"* — 2026-12-31

Three settings of this computer, in **Settings › General › Always at hand**. All three start off, cloud
sync doesn't turn them on elsewhere, and they exist on Windows only.

| Setting | What it does | Key |
| --- | --- | --- |
| **Keep running in the background** | Closing the last window hides it. PiCode stays next to the clock, and chats, background tasks and scheduled messages carry on. | `picode.background.keepRunning` |
| **Start with Windows** | Opens PiCode at sign-in. With the previous one on, it waits next to the clock without a window. | `picode.background.startWithWindows` |
| **Quick entry** | A shortcut opens a small box over any program to write to PiCode. | `picode.quickEntry.enabled`, `picode.quickEntry.shortcut` (`Ctrl+Alt+Space`) |

## Next to the clock

- A click on the icon brings the hidden windows back. Opening PiCode again does the same instead of
  opening an empty window. The right-click menu has *Open PiCode*, *Quick entry* and *Quit PiCode*.
- **The window is hidden, never closed.** Everything that has to carry on lives in it. That also means
  PiCode uses the same memory as with the window open.
- With several windows open, the X closes them as always; only the last one hides. *File › Exit*, an
  update and a restart really close PiCode.
- The first time it hides, a Windows notice says where it went. It isn't repeated.
- If quitting from the icon takes more than three seconds, or a window refuses to close, the hidden
  windows are shown: one of them may be asking something.
- If the icon can't be created, closing works as always, so a window is never lost.

## Starting with Windows

- It is an entry in the person's own `Run` key, with the `--picode-background` argument. The installed copy uses
  the name `PiCode`; each portable copy has its own, so one never replaces another. The uninstaller
  removes the installed one. **A portable copy deleted by hand leaves its entry behind**: turn the setting
  off first.
- If the person turns PiCode off in Task Manager's *Startup apps*, PiCode respects it until the setting is
  moved again.
- An update that was waiting is applied at that start, and then PiCode opens its window. The setup, when
  it has something to ask, does too.

## Quick entry

- **Enter** starts a new chat with the message and opens PiCode. **Ctrl+Enter** sends it without opening
  it. Shift+Enter is a new line. Escape, or clicking elsewhere, hides the box and keeps the text.
- The project list has the open ones first, the last used one selected, and then up to six recent folders.
  Picking a recent one opens its window.
- With *Name sessions automatically* off, PiCode asks for the name only when its window is in front; otherwise the
  chat is named after its message, so nothing waits for an answer behind a hidden window.
- If the message can't be sent, it is left in the chat box and PiCode comes to the front.
- The shortcut needs Ctrl, Alt or the Windows key, or a function key on its own. If another program has it, the
  settings page says so.
- It works while PiCode is running; closed, nobody is listening to the shortcut.

## Where the code is

| Part | File |
| --- | --- |
| Icon, start with Windows and shortcut | `src/vs/code/electron-main/picodeAlwaysAtHand.ts` |
| The box's window and where the message goes | `src/vs/code/electron-main/picodeQuickEntryWindow.ts` |
| The box's page | `resources/quick-entry/` |
| Hiding instead of closing, starting hidden | `src/vs/platform/window/electron-main/picodeBackground.ts`, used by `lifecycleMainService.ts`, `windowImpl.ts` and `launchMainService.ts` |
| Setting keys and shortcut format | `src/vs/platform/window/common/picodeQuickEntry.ts` |
| The chat it starts | `src/vs/workbench/contrib/picode/electron-browser/picodeQuickEntry.ts` |
| Tests | `picodeBackground.test.ts` and `picodeQuickEntry.test.ts` in `src/vs/workbench/contrib/picode/test/common/` |
