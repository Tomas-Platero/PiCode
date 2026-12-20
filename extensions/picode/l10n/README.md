# extensions/picode/l10n/ — 🌍 The connector's words

**Everything the connector says to the user, in all 13 PiCode languages.** The code asks for the sentence
with `vscode.l10n.t('<English sentence>')`; the editor looks that sentence up in its language file and,
if it does not find it, keeps the English one. It never goes blank, and no untranslated sentence
goes unnoticed, because `check` counts them.

## 🗂️ Inside

| File | What it is |
| --- | --- |
| `bundle.l10n.json` | The sentences from the code in English (`"<sentence>": "<sentence>"`, the format the editor reads). **Generated**, not written by hand. |
| `bundle.l10n.<language>.json` | The same sentences translated. |

The `package.json` titles (commands, views, provider setting descriptions) do not travel here: they
go in `package.nls.json` and `package.nls.<language>.json`, in the connector folder, because the
editor resolves them before loading the code.

## 📜 How it is maintained

```bash
node build/l10n.mjs extract --surface extension     # rewrites bundle.l10n.json from the code
node build/l10n.mjs split de --surface extension    # extracts in chunks what a language is missing
node build/l10n.mjs merge de --surface extension    # merges the translated chunks
node build/l10n.mjs check                           # all 13 languages and all four surfaces
```

`check` complains about three things: the bundle has a sentence nobody asks for anymore, a sentence
the code does ask for is missing, or a language is missing a translation or has a `{0}` in a different place.

## ✍️ When writing a new sentence

- Write it in English and for the user: what there is, what they can do, what changed. No code
  names, paths or flags.
- Variable data goes as `{0}`, `{1}`… never inside the sentence text.
- Product names and anything that looks like an identifier (`PiCode`, `pi`, `MCP`, `bash`, `$NAME`,
  a model, a path) are never translated.
