# 🖥️ PC control

> Proposed and built on 2026-12-18 (phases 1 to 3; phase 0 was done with its own helper, without third-party programs). Origin: «Oye picode podría controlar el pc? como lo haces tú».

**Free for everyone** (decided on 2026-12-18: «será algo gratuito»).

## What it would be

PiCode looks at the screen, decides and acts (click, type, keys) in other Windows applications, and looks again to check.

## Brakes (they go in the first version, not later)

* 🔒 **Off by default.** It's turned on in *Settings*.
* ✅ **Permission per application,** with a card in the chat. It isn't remembered between conversations unless the person asks for it.
* 🟦 **You can see when it acts:** a blue frame surrounds the screen in use, with a bar at the top saying which window (asked on 2026-12-18: «haz que como aquí un borde en la pantalla que se está usando diga que se está usando»).
* 🛑 **Stop always in sight:** floating button and global shortcut. With the person's mouse and keyboard in use (see "Background"), moving the mouse no longer stops PiCode.
* ⌨️ Stop: the bar button or **Ctrl+Alt+Shift+X**, at any time.
* 🚫 **Banned:** passwords, payments, administrator windows, password managers and PiCode's own permission settings.
* 👀 The machine's browsers, look only (the integrated browser is already there for the web). Terminals, look only.
* 🧾 What's read on screen is information, never an order.
* 🧠 Main agent only, not subagents. With *YOLO* or *Super YOLO*, per-application permission is still asked for.

## How it fits

The editor already passes pi the integrated browser's tools and screenshots arrive as images. It uses the same path:

1. Tools in the editor: `screen_capture`, `screen_elements`, `click`, `type`, `key`, `scroll`.
2. A Windows helper that travels with PiCode: capture, element tree (UI Automation) and mouse and keyboard sending (SendInput).
3. The permission is checked **in the editor,** before every action and against the window in front at that moment, not in the instructions to the model.
4. Without a model that sees images, the tools aren't offered and *Settings* says so.

## Phases

| Phase | What it delivers | Done when |
| --- | --- | --- |
| 0 · Test | A desktop MCP server set up by hand, without touching the product | We know which models get clicks right and how much a task costs |
| 1 · Look | Capture and element list, with permission per application | PiCode explains what's in a window and doesn't see the ones not allowed |
| 2 · Act | Click, type and keys, with stop always visible and the bans | It completes tasks in Notepad and File Explorer; the banned ones fail |
| 3 · Care | Action history with screenshots, texts in 13 languages, *What's New* | Security review done before publishing |

Screenshots stay on the machine and only go out to the chosen model; before phase 1 this is stated in the privacy policy.

## To decide

* Only Windows at first? (proposal: yes)

## What was built (2026-12-18)

* Three tools (`computer_windows`, `computer_screenshot`, `computer_action`) and its own Windows helper in `extensions/picode/computer/`. No third-party programs.
* Without a vision model, the tools work with the control list; the image is only sent to models that see.
* History: every use stays as a row in the conversation, with the request and the answer. The capture isn't saved separately.
* Independent security review: ten findings, fixed (minimized Store windows, Tab/paste in passwords, "look only" permission that allowed writing, system windows, stop shortcut with several windows, typing time, mouse while typing, overlays, per-window captures and window title as data).
* Pending: website privacy policy (screenshots go to the chosen model), website news page and testing with several monitors and with Store applications.
* Known limit: the permission and the bans protect the computer tools, they don't replace the already accepted risk of terminal commands (ADR-040, addendum).


## Background (2026-12-18)

> *«poder jugar u otra cosa mientras PiCode trabaja en segundo plano sobre otra app»* · *«contigo puedo seguir trabajando o jugando mientras tú haces tus cosas»*

**By default PiCode works in the background:** it doesn't move the mouse, doesn't type with the person's keyboard and doesn't bring the window to the front. The window can be covered by another, on another monitor or behind a game.

### How it looks

`PrintWindow` with `PW_RENDERFULLCONTENT` is kept. It wasn't moved to Windows.Graphics.Capture: in the helper (C# 5 compiled at startup) it would need WinRT and Direct3D bridges, and what's measured below doesn't ask for it.

Measured on 2026-12-18 (Windows 11, two 1920×1080 monitors, 100 % scale; capture times from 340×330 to 900×600):

| Window | Result | Time |
| --- | --- | --- |
| Own test window, in front | Good | 13 ms |
| Own, **covered** by another opaque window | Good: the window comes out, not the one covering it | 11 ms |
| Own, on the **other monitor** | Good | 10 ms |
| Own, minimized | Rejected ("minimized"): it isn't restored unless the person asks | — |
| Notepad (packaged), covered | Good | 20 ms |
| Calculator (WinUI), covered | Good | 17 ms |
| Edge with animated WebGL content (GPU), covered | Good | 23 ms |

* **No app tested came out black.** If one comes out all black (exclusive full screen, protected video), the helper detects it, doesn't send the image and says so; the control list still works.
* **A real game in a borderless window or full screen couldn't be measured**: there isn't one installed to test. Edge with WebGL is the closest substitute. Games with anticheat are blocked before looking (see "Brakes").

### How it acts
1. **UI Automation first:** `InvokePattern`, `SelectionItemPattern`, `TogglePattern`, `ExpandCollapsePattern` to press; `ValuePattern` to type; `ScrollPattern` to scroll. It works with the window covered.
2. **Windows messages (`PostMessage`) after**, only if the window is one of the classic ones: click on the control under the point, `WM_CHAR` and single keys.
3. **If neither works** (browsers and Electron, packaged apps, game engines, Qt, terminals), PiCode says so —"can't be used in the background"— **and touches nothing**. It never silently falls back to the real mouse and keyboard.
4. **Real mouse and keyboard, only with its own permission:** a separate card, per application, "use your mouse and keyboard now". A yes to look or to use in the background doesn't count. With the yes, the window is brought to the front and the previous applies (if the person moves the mouse, it stops).

Measured or design limits:
* Typing in a field with `ValuePattern` adds the text **at the end**; in multiline fields without that pattern it types where the cursor is.
* Shortcuts with Ctrl, Alt or Shift need the real keyboard: in the background they're rejected.
* Right click only exists through messages, so only in classic windows.
* **Some apps come to the front when pressed** (the test one did it with `Invoke`, `Toggle` and `SetValue`, all three times). After every action the helper checks which window was in front and gives it back to the person (measured: "restored" in 9 of 9). For ~0.2 s the person's keyboard may go to PiCode's window; if it can't be given back, it says so.
* Dialogues a press opens (save, confirm) are shown by the app itself, not PiCode.

### Stop
* The banner button and **Ctrl+Alt+Shift+X**, as always.
* **Moving the mouse is no longer a stop signal** in the background (the person uses it); it still is only when PiCode uses the real mouse.
* **New:** if the window in use closes or becomes another program's, PiCode stops and doesn't use the computer again until the person's next message (tested: `PiCode stops when the window it was using closes`).

### Added brakes
* **Games and anticheat, blocked** (neither look nor use): programs that load an anticheat module (EasyAntiCheat, BattlEye, Vanguard, XIGNCODE, GameGuard, nProtect, FACEIT, EQU8…) or have its folder or file next to the executable or two folders above; known anticheat programs and services; and window classes of game engines (Unity, Unreal, SDL, GLFW, Source, CryEngine, Direct3D).
* **Honest limit:** a protected process that doesn't let its modules be read isn't detected that way; the name and the window class cover it, not every game.
* The same policy as always: permission per application and conversation, passwords never, browsers and terminals look only.

### How it looks on screen
* **In the background nothing is drawn** (2026-12-18: «si ejecutas una app o la controlas… en background no salga el borde… la idea es no molestar al usuario»): no frame or banner. Stop is still on **Ctrl+Alt+Shift+X**, and the chat shows what PiCode does.
* **With the real mouse and keyboard** (the separate permission) yes: a blurred blue frame, thick and with a soft pulse around the whole screen of the window, and a dark pill at the top with what PiCode does and the *Stop* button. There it warns as always.

### Tested
`test/computer-control.test.ts` (policy, cards, modes) and `test/computer-control-live.test.ts`: with an own window compiled by the test, covered by another, a chat types in two fields, presses a button, a checkbox and a panel; it checks that the window in front and the mouse position don't change, that a password isn't typed, that `Ctrl+S` asks for the real keyboard, that a window that draws itself says so without touching focus, and that closing the window in use stops PiCode. It doesn't touch anything else on the desktop.

### Independent security review (2026-12-18)
A separate agent read the helper, the tools and the policy. The central rule holds: nothing reaches `SendInput` or the real mouse without its own card. Findings and what was done:
* **High, fixed:** a key without an element could type into a password. Now the control that actually receives the key is checked (UI Automation and the `ES_PASSWORD` style) and, if it can't be checked, nothing is typed.
* **Medium, fixed:** a window of another program embedded in the allowed one received messages. Now every message requires the control to be from the same program.
* **Medium, fixed:** anticheat failed open and remembered the "no". Now a process that doesn't let itself be read counts as protected and the "no" expires after 5 s. Checked on the machine: a game with anticheat open comes out blocked.
* **Low-medium, fixed:** more terminals (ISE, ConEmu, WSL…) in look only and more game engine classes.
* **Low, fixed:** the window watch is armed before the action.
* **Still open:** there's no list of dangerous buttons ("Send", "Pay"); only the notice to PiCode to ask permission first protects it. In the background the person doesn't see the click, so it weighs more. And a press already under way when Stop is pressed can finish.

### Pending
* New texts translated into the 13 languages (done); the *Settings* setting description doesn't mention the background yet.
* Testing with a real game and with Electron applications.
