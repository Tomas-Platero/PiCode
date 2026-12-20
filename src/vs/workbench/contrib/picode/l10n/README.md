# src/vs/workbench/contrib/picode/l10n/ — 🌍 The editor's words

**Everything PiCode adds or rewrites in the editor, in all 13 product languages.** Language packs from
the marketplace only know VS Code's built-in texts, so ours travel separately and
`src/vs/base/node/nls.ts` layers them on top of the installed pack: the language file wins,
then the pack, then English.

| File | What it is |
| --- | --- |
| `source.json` | Everything of ours in English. **Generated** with `extract`, not written by hand. |
| `<language>.json` | The same keys translated (`es`, `de`, `pt-br`, `zh-tw`…), named like the language pack. |

Keys are the `localize('picode…', "…")` calls in our code; keys that rewrite a built-in editor text
use `<module>#<key>`, because the same key can mean different things in different modules.

## 📜 How it is maintained

```bash
node build/l10n.mjs extract --upstream <VS Code checkout>   # rewrites source.json
node build/l10n.mjs split de                                   # extracts in chunks what is missing
node build/l10n.mjs merge de                                   # writes de.json
node build/l10n.mjs check                                      # all 13 languages complete
```

`check` compares `source.json` with the code (a sentence changed without extracting again is an error),
counts each language's keys and checks that no translation swallows a `{0}`. Half-translated chunks
live in `.work/<code>/`, which is not versioned.
