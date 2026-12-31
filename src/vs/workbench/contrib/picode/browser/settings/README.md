# Settings

PiCode's own pages for the **Settings** window: the *Preferences* pages and the *Tools* page. The window belongs to `chat/browser/aiCustomization/` (grouped menu in `picodeSettingsNav.ts`); each page registers in its page registry.

- `picodeSettingsRows.ts`: the row-based page builder (switch, dropdown, segmented, number, text, button). Each row reads and saves its user setting and repaints if it changes elsewhere.
- `picodePreferencesPages.ts`: General, Editor, Terminal, Updates, Accessibility and Keyboard.
- `picodeAgentPages.ts`: Your agent (instructions, tone, memory, model, permissions, review) and Chat, with a side panel per setting.
- `picodeSettingsPageSpec.ts`: how a page built from rows is registered.
- `picodeWellbeingPage.ts`: *Wellbeing*: break reminders, quiet hours and the usage report (details in `docs/BIENESTAR.md`).
- `picodeToolsPage.ts`: pi's tools, each with its own switch (`picode.pi.disabledTools`).
- `picodeSettingsData.ts`: the rules without a screen (search, tools, old account links), with its tests in `../test/`.
