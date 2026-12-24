# 🌍 PiCode's 13 languages

Everything the user reads is written **in English** in the code, and PiCode carries its own
translation into **13 languages**. It doesn't depend on Microsoft's language packs: those only know
the stock editor strings, and everything PiCode adds or rewrites would stay in English.

The 13 are the ones the editor already knows (`defaultLanguages` and `extraLanguages` in
`build/lib/i18n.ts`):

| Code | Language | Code | Language |
| --- | --- | --- | --- |
| `cs` | Čeština | `pl` | Polski |
| `de` | Deutsch | `pt-br` | Português (Brasil) |
| `es` | Español | `ru` | Русский |
| `fr` | Français | `tr` | Türkçe |
| `it` | Italiano | `zh-cn` | 简体中文 |
| `ja` | 日本語 | `zh-tw` | 繁體中文 |
| `ko` | 한국어 | | |

## 🧩 The four surfaces

| Surface | Where it lives | How the editor reads it |
| --- | --- | --- |
| **Editor** | `src/vs/workbench/contrib/picode/l10n/<language>.json` | `src/vs/base/node/nls.ts` merges the file over the installed language pack |
| **First-run window** | `resources/onboarding/l10n/<language>.js` | the window itself, which opens in the system language if there's a file |
| **Extension: what the code says** | `extensions/picode/l10n/bundle.l10n.<language>.json` | `vscode.l10n.t()` looks up the English sentence in the language file |
| **Extension: manifest titles** | `extensions/picode/package.nls.<language>.json` | the editor resolves the `%key%` in `package.json` before loading the code |

The extension is built into the editor, and for a built-in extension VS Code only looks for its
translations in Microsoft's language pack. That's why `extensions/picode/package.json` declares
`"l10n": "./l10n"` and `extHostLocalizationService.ts` (marked `PiCode`) reads that folder when it exists:
without it, everything the extension says with `vscode.l10n.t()` came out in English even when it was translated.

`source.json` (editor) and `bundle.l10n.json` (extension) **are not written by hand**: they come from the code.
Neither are the language files: `merge` writes them from the translated chunks.

## 🌍 The editor's own language, from the wizard

The wizard window (`resources/onboarding/`) takes the language **from the computer**, and the
selector changes it. It doesn't read it from the browser: inside the editor the browser reports the *editor's* language (English
while there's no language pack), not the computer's, so the main process gives it to the
page (`systemLanguages` in `picodeOnboarding.ts`, with `app.getPreferredSystemLanguages()`). The **editor's** language is
fixed when the program starts, and the wizard floats over an editor that is already running. So on a
**first run** the computer's language is downloaded and applied **before any window opens**, with a
restart nobody sees (`prepareSetupLanguage` and `app.ts`; 15 s at most). What the wizard does covers
the rest, in two stages:

1. **In the wizard** (`extensions/picode/src/display-language.ts`, order `prepareLanguage`): while
   the person goes through the steps, it downloads Microsoft's language pack from Open VSX
   (`MS-CEINTL.vscode-language-pack-<language>`) to `<user data>/picode-language/` and leaves a note
   (`pending.json`). It does nothing if the editor is already in that language or already has the pack. Without network,
   it ends up `offline` and the final summary says so; the editor opens anyway.
2. **In the editor** (`src/vs/workbench/contrib/picode/electron-browser/picodePendingLanguage.ts`):
   it installs the pack like any extension, on startup and every time the window regains focus
   (so it picks up a wizard opened from inside the editor as soon as it closes), but never while the
   wizard is still on screen. A different language picked in the **first** wizard then gets the
   editor's own restart question (the note says so with `firstRun`); after a later one, VS Code's
   notice (*Change Language and Restart*) offers the switch. The note is deleted **before** installing, so a failure isn't retried on every launch.

The wizard's final summary only counts the language while there's something left to do (pack ready, or
unable to download it). The PiCode update isn't touched from here: the usual updater does it, which looks for and downloads the new version 30 s after
the editor opens.

## 🛠️ The tool

`build/l10n.mjs` does four things, always with `--surface editor|window|extension|manifest`
(editor is the default):

```bash
node build/l10n.mjs extract --upstream <VS Code checkout>   # rewrites the editor's source.json
node build/l10n.mjs extract --surface extension                # rewrites bundle.l10n.json
node build/l10n.mjs split de [--surface s] [--size 120]        # splits what 'de' is missing into chunks
node build/l10n.mjs merge de [--surface s]                     # brings in the translated chunks
node build/l10n.mjs check                                      # the 13 languages, the four surfaces
```

### How translation keeps its thread

`split` leaves the work in `<surface folder>/.work/<language>/01.json`, `02.json`… Each
chunk is a list of `{ "key", "text" }`. Translating a chunk means writing `01.out.json` next to it with
`{ "<key>": "<text>" }`; `merge` joins all the `.out.json` files, respects the original order,
checks the `{0}` and writes the language file.

Chunks **are never deleted**: a job cut in half resumes where it was and
nothing gets translated twice. `.work/` isn't versioned (it's in `.gitignore`).

### What `check` watches (and CI)

- One of the 13 languages is missing, or a language is missing a sentence.
- A translation has changed the `{0}` of its sentence (moved is fine, lost or invented isn't).
- A language file has keys the original doesn't have.
- `source.json` or `bundle.l10n.json` have fallen behind the code (`extract`).
- The first-run window doesn't load one of the 13 files in `index.html`.
- The window asks for a sentence by name that `en.js` doesn't have (the key would show on screen).

## ✍️ Rules when writing new text

**Write in English and for the user.** What's there, what they can do, what changed. No code
names, internal paths or flags. Screen text doesn't explain the machinery; that lives in
`docs/`.

**Variable data goes as `{0}`, `{1}`…** never inside the sentence:

```ts
// good
vscode.l10n.t('MCP server {0} added to pi.', name)
// bad: the sentence gets translated and the name stays stuck in English
`MCP server ${name} added to pi.`
```

**What identifies isn't translated:** `PiCode`, `pi`, `MCP`, `engram`, `gentle-pi`, `bash`, `$NAME`,
a model, a path, a setting id, a command. A `.t()` wrapping an identifier is worse
than none: it puts in the bundle something that must never change.

**One call, one sentence.** `l10n.t(l10n.t('…'))` is a mistake, and `l10n.t('A') + l10n.t('B')` can't
be translated: if the text is assembled in pieces, it becomes one sentence with `{0}`.

**Only what the user reads is wrapped:** notices, questions with options, view titles and
labels, tooltips, error messages that reach the screen. **Not** wrapped: log
messages (`console`, `logService`), internal errors that are never shown, object keys,
regular expressions or what's compared with `===`.

**Watch the quotes:** an apostrophe inside `'…'` breaks the whole file
(`'… pi's profile'`). Escape it (`\'`) or use double quotes.

### In the extension, the import carries `.ts`

Modules that don't import `vscode` use `import { l10n } from './l10n.ts'`, **with the extension**.
It's not an oversight: the tests load those files by their path with `node --test`, which resolves ESM
for real and doesn't find a sibling without an extension. `extensions/picode/tsconfig.json` has
`rewriteRelativeImportExtensions` for exactly that: the compiler writes `require('./l10n.js')` in
`out/`, which is what the editor loads.

## ➕ Adding a language

1. Add the code to `SHIPPED` in `build/l10n.mjs` and to the table above.
2. `node build/l10n.mjs split <code>` (and `--surface window|extension|manifest`), translate,
   `merge`.
3. In the window, add its `<script src="l10n/<code>.js">` to `resources/onboarding/index.html`.
4. `node build/l10n.mjs check` has to come out clean.
