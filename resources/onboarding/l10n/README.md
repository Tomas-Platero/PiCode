# resources/onboarding/l10n/ — 🗣️ The words of the first-run window

**One file per language, thirteen in total.** Each fills `window.PICODE_L10N[<code>]` with the
window texts; `en.js` is the original and the fallback when a language is missing a key,
so a window with only some languages still works.

The window opens in the first system language that has a file (with `pt-BR` → `pt-br` and
`zh-Hant-TW` → `zh-tw`) and the footer has the list to change it by hand.

## 📜 How it is maintained

English leads: edit `en.js` and then the others.

```bash
node build/l10n.mjs split de --surface window     # extracts in chunks what 'de' is missing
node build/l10n.mjs merge de --surface window     # writes de.js from the translated chunks
node build/l10n.mjs check                         # all 13 languages, keys and {0}
```

`merge` is what writes the `.js` file, not a hand: it keeps the original order, keeps `steps` and
lists as lists and checks that no translation swallows a `{0}`. Chunks live in
`.work/<code>/`, which is not versioned.

A new language also needs its `<script src="l10n/<code>.js">` in `index.html`: `check`
fails if the HTML list and the files do not match.
