# ✍️ How to write in PiCode

Guide for everything a person reads: buttons, notices, settings, errors, *What's New*, the release
page, the website and emails. **Read it before writing or translating any text.**

It comes from the owner's corrections and from reading the notes of VS Code, pi, Gentle AI, engram, Linear,
Raycast, Slack, Notion, Cursor and Claude (2026-12-12).

> *"Sigo diciendo que las notas son muy IA quiero que las mejores, que sean cálidas y estén bien
> traducidas para cada idioma usandolo coloquialmente."*
>
> *"revisa otras notas como las de vscode, pi, gentle, etc para que sepas como han de sonar"*

## 🎯 The idea

Write the way someone explains something to a colleague: calm, clear and in complete sentences.
Warmth comes from **describing what happens to the person and helping them**, not from joking around.

There are two ways to get it wrong, and both were rejected:

| | Example | Why not |
| --- | --- | --- |
| **Slogan** | «Tu cliente señala y tú lo arreglas» | Sounds like an ad and doesn't say what it is |
| **Buddy tone** | «¿Te has arrepentido? Vuelve atrás» | You have to read more to know what it's about |
| ✅ **Like this** | «Comentarios en los archivos que compartes» | You understand it just from the title |

## 📰 What's New and release notes

1. **The title says what it is.** A name («Comentarios en los archivos que compartes») or an action
   («Deshacer cualquier petición»). No questions, no wordplay and no sentences in two halves.
2. **The first sentence sets the scene, if it helps.** Just one, with a problem the person
   recognizes: «Cuando PiCode cambia varios archivos, cuesta acordarse de cuáles has mirado ya».
3. **Then, what you can do now.** «Ahora puedes…», «PiCode ya puede…».
4. **Then, the limits and where it is.** If it's Pro, if it ships off, what it doesn't do, and how to open it
   with the exact name: «Para abrirlo, pulsa F1 y escribe «Volver atrás en el tiempo»».

**Fixes:** in bold what improved and, behind it, one or two sentences with what the person will notice.
Nothing about how it was broken inside.

**Full example**

> **Comentarios en los archivos que compartes**
> Cuando compartes un archivo, quien tenga el enlace ya puede dejar un comentario debajo. No necesita
> PiCode ni una cuenta.
> - Los comentarios te llegan a PiCode, y desde ahí puedes pedirle que haga el cambio.
> - Si actualizas el archivo, el enlace sigue siendo el mismo.

## 🧪 The examples are real

> *"en los ejemplos necesitamos ejemplos reales también, no te los inventes."* — 2026-12-12

- **First it's done in PiCode, then shown.** The request, the files, the numbers and the reply in
  an example come from having done it in the app, not from imagining it.
- **Show the thing, not a sentence describing it.** A document is seen open, with its title and its
  list; not «Una propuesta, con sus títulos y listas».
- **With the screen's words.** Buttons, questions and notices are copied from the app, in each language.
- **On the website and in the app, the same example.** It's translated, but not changed.
- **Nobody's data:** the data comes from a test project, never from a real person or client.

## 🖱️ Text inside the app

| What | How | Example |
| --- | --- | --- |
| **Button** | A verb and what it does, one to three words | «Abrir la biblioteca» |
| **Setting name** | The one VS Code, Cursor or Claude use; don't invent another | «Auto save · After delay» |
| **Setting explanation** | What changes for the person, in one sentence | «PiCode te avisa antes de cambiar de IA si te va a costar más» |
| **Notice** | What happened and, if needed, a button | «El enlace ya está copiado» |
| **Error** | What couldn't be done and what to do now, without blaming anyone | «No se pudo conectar. Comprueba tu conexión y vuelve a intentarlo» |
| **Empty screen** | What will show there and how to start | «Empieza un chat para ver su contexto» |
| **Confirmation** | What's going to happen, especially if it can't be undone | «Se reemplazarán 3 archivos de este equipo» |

## ✅ Always

- **The whole truth.** Don't promise more. If something ships off, is Pro or includes the messages
  the person wrote, say so. Before writing a number or a limit, check it in the code.
- **PiCode, not "pi".** The internal engine isn't named on screen.
- **The same name for the same thing**, and the one the menu shows.
- **Everyday words.** No paths, code names or how it works inside.
- **One fact, once.** If it's already visible, it isn't repeated.

## 🚫 Never

- Titles with a question, rhymes or contrasts («X señala y tú Y»).
- «Ahora X, incluso Y, incluso Z»: one benefit per sentence.
- Ad words: *potente*, *revolucionario*, *sin esfuerzo*, *lleva tu trabajo al siguiente nivel*.
- Filler enthusiasm, back-to-back exclamation marks or jokes about serious things, like losing files.
- Chopped sentences to sound punchy. «Hecho. Probado. Listo.»
- Titles that talk to the reader instead of naming the thing. «Le pides algo y sigues a lo tuyo» is
  «Varios agentes a la vez»; «También sirve para escribir código tú» is «Dos diseños: Agent y Editor».
  This also applies to promo text, not only the app (2026-12-13).
- Package names and version numbers. «Con gentle-pi 5.6.0…» is «con la nueva versión de Gentle AI», and only
  after saying what changes.
- Names that sound like a brochure, also inside the app. In the Store, «Tu web, de principio a fin» is «Crear tu web»
  and «Caza de errores» is «Encontrar y arreglar errores» (2027-01-01).
- Titles that only announce a version. «Nueva versión de Gentle AI» is «Mensajes entre chats sin pedirte
  permiso» (2026-12-29).

## 🌍 In each language

The text in the code is in English and **each language is written again**, not translated word by
word: you start from what you want to say and find how someone from there would say it.

| Language | Address | Language | Address |
| --- | --- | --- | --- |
| `es` | tú, Spanish from Spain | `pl` | tú, avoiding gender-marked forms |
| `cs` | vy | `pt-br` | você |
| `de` | du | `ru` | вы |
| `fr` | vous | `tr` | siz |
| `it` | tu | `zh-cn` | 你 |
| `ja` | です・ます | `zh-tw` | 你, with Taiwan's words |
| `ko` | 해요체, without mixing it with 합니다 | | |

- **Button, page and command names:** copied from that language's file, not translated again. Commands are in
  `extensions/picode/package.nls.<language>.json`; the rest, in
  `src/vs/workbench/contrib/picode/l10n/<language>.json`. If there are two translations for the same thing,
  the one seen in the menu wins.
- **Quotes and marks of each language:** «» in Spanish, „“ in German and Czech, « » with spaces in
  French, 「」 in Japanese.
- **Order changes if needed.** Sounding natural matters more than resembling English.

How languages are stored and checked: [`IDIOMAS.md`](IDIOMAS.md).

## 🔍 Before calling it good

1. Pass it through the `humanizer` skill (English) or `castilian-humanizer` (Spanish).
2. Read only the title: do you know what it is?
3. Read it aloud: would a person say it?
4. Is it true, with its limits and the place where it is?
5. Could it sit in VS Code's or Linear's notes without clashing?
6. Does it say the same in the app, the website, the release page and the email images?
7. `node build/l10n.mjs check`, and check in the app that it isn't cut off.
