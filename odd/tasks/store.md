# Store

Objective: one page, the Store, to find and add everything PiCode can use. Branch: `feat/store`, cut from `feat/learn-skills`. Delivery: ask-on-risk; no push, PR or release without the owner's yes.
Tests: `node build/checks.mjs test-workbench-pure`, `node build/checks.mjs test-connector`, `node build/l10n.mjs check`, `node build/docs.mjs check`, both `tsc --noEmit`, and a walk-through in the local build.

## Specs

- S1. "Constrúyela": build what the approved sketch shows (artifact `cd7f4c95-0018-4bac-9867-2725012b0f50`).
- S2. The Store replaces the *Extensions* page, keeping its command, shortcut and editor ids. *Connectors* stays as the board of what is connected.
- S3. Front page: one search for everything, *Discover / Installed / Updates*, a featured carousel that never moves by itself, six goals ("What do you want to do?"), packs, and a short shelf per kind.
- S4. Kinds: apps, skills, for the agent, extensions, themes. Each has a filter.
- S5. A pack lists its pieces with a checkbox each, marks what the person already has, and installs only what is ticked.
- S6. Detail page: what it does, "Try asking" examples that open a new chat with the text written and never sent, what it needs, who makes it, and its trust badge.
- S7. Trust badges: "By PiCode", "Reviewed", "Not reviewed". Installing something not reviewed asks first and says what it will be able to do.
- S8. Updates of extensions and agent packages together, with *Update all*.
- S9. No invented numbers or ratings, no paid items, no ratings of our own.
- S10. Texts in the 13 languages, following `docs/ESCRIBIR.md`.
- S11. "En editor salen extrensiones de vscode no la store": in *Editor*, the icon, the *View* menu and a restored window lead to the Store, never to the classic list.
- S12. "este mensaje queda feo": the question before installing is drawn by PiCode, not by the system.
- S13. "revisa en la settings si h ay que quitar algo de mcps, packages no dupliquemos cosas.": *Settings* has nothing the Store or *Connectors* already do.
- S14. "y para que guardas la settings de skills, eso que se pueda hacer en la store no?": the *Skills* page goes; its actions live in *Store › Installed*.
- S15. "No me disgusta los diseños de la store, pero ¿podrías mejorarlos?": new drawings for the slides and the goals.
- S16. "revisa las opciones que había de gentle-ai ahora en agente o agentes, creo que faltan algo de suepr yolo": the four modes in view.
- Assumption: changing the front without a release, and community submissions, are later phases.

## Tasks

- [x] T1. Pure catalogue: kinds, goals, packs, featured, trust, search (S3, S4, S5, S7, S9). Route: inline.
- [x] T2. Skill install, removal and search commands in the connector (S4, S7). Route: inline. Risk item 2.
- [x] T3. Store page: front, search, detail, packs, scenes (S2 to S7). Route: inline.
- [x] T4. Installed and updates (S8). Route: inline.
- [x] T5. Translations and docs (S10). Route: inline.
- [x] T6. Walk-through in the local build, light and dark, Agent and Editor, narrow and wide. Route: inline.
- [x] T7. Editor entry points, own question window and Settings without *Packages* (S11, S12, S13). Route: inline.
- [x] T8. Skills in the Store, permissions in view, new drawings (S14, S15, S16). Route: inline. Risk item 1 (removing a skill).

## Log

- L1 (2027-01-01), the owner's words: «La store me gusta mucho, se de bien, estaría guay algo así nuestro. Dame recomendaciones de que podemos hacer, piensalo bien.» · «Haz el boceto» · «Constrúyela»
- Finding: apps install through `IPluginInstallService`, extensions and themes through `IExtensionsWorkbenchService`, agent packages through `picode.packages.install`. Skills from skills.sh can only be opened in the browser today: installing them is new (T2).
- Finding: candidates for the front checked on 2027-01-01. Open VSX answers for Prettier, ESLint, Error Lens, Live Server, Code Spell Checker, Dracula, Catppuccin, Nord, Tokyo Night, One Dark Pro and GitHub Theme. `anthropics/skills` carries `frontend-design`, `webapp-testing`, `canvas-design` and `theme-factory` under Apache 2.0; its document skills were not checked for licence. `addyosmani/web-quality-skills` is MIT.
- L2 (2027-01-01), the owner: «En editor salen extrensiones de vscode no la store» · «este mensaje queda feo» · «revisa en la settings si h ay que quitar algo de mcps, packages no dupliquemos cosas.» · «pero piensalo bien eh»
- Independent check of the installer (item 2, security): eight defects. Fixed with tests in `store-skills.test.ts`: a skill taking another's name, case-colliding files, uncounted programs, a copied origin note. Fixed in the page: unreviewed extensions and themes did not ask, links in notifications, a false *By PiCode* badge, a pack marked installed with a piece missing.
- Decision: *Updates* stays as the one answer for the whole of PiCode. PiCode's own packages are not listed in the Store because they come back on every start.
- L3 (2027-01-01), the owner, before going to sleep: «dale una vuelta a todo, vale?, no dejes cosas sin revisa, piensa bien. Habla contigo mismo si las cosas están bien hechas, o si faltaría algo.» · «¿podrías mejorarlos? creo que no tienes imagen generativa, si no, a unas malas puedes hablar con gemini». Gemini was not needed: the drawings are vectors.
- Finding: the old *Skills* page deleted the folder of whatever file it was given; a skill that was a loose file would have taken every other with it. The Store deletes only that file.
- Second independent check (items 1 and 2): eight findings, one of them a blocker: a loose `skill.md` beside the others made *Remove* delete the whole skills folder. All closed and rechecked by the same verifier, except one residue left on purpose: an app the person added by hand from a folder and called like one of ours keeps our badge.
- A skill whose header is written in an unusual way (quoted keys, braces, a name over several lines) is refused, because its name could pass for another's. None of the 124 skills found on this computer is affected, and the four picks install.
- Extensions from a verified publisher now ask first too: a confirmed publisher is not a reviewed piece (S7).
- Walk-through (2027-01-01): dark and light, English and Spanish, *Agent* and *Editor*, narrow and wide; editing and removing a skill, saying no, a loose skill among others, and installing two pieces of a pack. Not tried on screen: updating a piece, a window restored from before the change, signing in to an app.
- Next: the owner's yes. Nothing is pushed.
- L4 (2027-01-01), the owner: «revisalo con gemini». Gemini saw cropped pictures of the page, without personal data. Taken: what each piece is on a goal's page, a lone pack across the whole row, a lower front slide, two lines for what an installed skill does, calmer drawings on dark themes, and *Describe what you need…* instead of *Find a skill…*, which read as a second search box. Ours, found on the way: *Installed* on every row of *Installed* said nothing, and names read "Gentle Ai Pr". Not taken: white text on the yellow slide (it is dark), identical skill icons (each has its colour), *0 of 3 installed* and drawings with air around them (they come out of the edge on purpose).
- L5 (2027-01-01), the owner: «no se dale un diseño más moderno y menos flat» · «modela con gemini no hagas tu» · «a ver no me hace falta que sea en 3d lo que digo es qaue tenga estilo como lo tiene la de hermes» · «a veeer que no et enteras. quiero un estilo morderno como el suyo no igual que el suyo con temas asi» · «lo que no quiero son colores o backgrounds flat me entiendes?» · «no se, la verdad, ¿pega con todo el diseño general?» · «Sí, prepárala» · «bastante mejor humaniza los textos». Gemini's redesign gave the light and the glass; its strong colours did not fit the rest of PiCode, so the page keeps the theme's background and one glow per piece, as in *Library*. 32 texts of the Store were written again in the 13 languages.
- [L5 check] Walk of 15 steps without failures on the built app; seen in light, dark, high contrast, narrow and Spanish. Fixed on the way: in a narrow window the name of a wide goal touched its drawing, and the main button had no edge in high contrast.
- L6 (2027-01-01), the owner: «si promocionamos notion por ejemplo la imagen del banner tiene que ser con su app» · «me explico?» · «o algo así». The Notion slide draws the app with its real logo, and the slides of the packs carry those of their apps.
- L7 (2027-01-01), the owner: «Me gusta» · «faltaría como en las demás paginas la mascota no?». The Store has the header of the other pages: the robot placing a piece, the title, a line and how many pieces are installed. It hides inside a pack or a piece, which have a banner of their own.
