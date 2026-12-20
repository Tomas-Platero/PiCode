# Agent profiles

Goal: Gentle AI model profiles can be chosen and managed from the editor, and each editor profile can carry its own.
Branch: `feat/agent-profiles` (from `experimental`). Delivery: commits per phase. Tests: `node --test` in `extensions/picode/test`.

## Specs

- **S1** · «Los perfilers de picode que son los mismos que en vscode funcionan bien? hay que hacerles algo con todo lo que tenemos?» → editor profiles work with everything PiCode has: nothing gets saved in the wrong place when the profile is not the default one, and things that belong to all of PiCode do not start from scratch in a new profile.
- **S2** · «A parte se que gentle-ai tiene perfiles ahora, ¿se podrían integrar?» → the *Customization › Agents* page lists Gentle profiles (`profiles.json`) and lets you create them, edit them (model, reasoning, fast mode, fallbacks, orchestrator mode), use them by default or for a single chat, duplicate them, rename them and delete them. `/gentle:profiles` opens it.
- **S3** · «y usar los perfiles de vscode en picode (que ya viene integrado) e incluir ahí los de gentle-ai junto a sus sleectores o algo así?» → the editor profiles window gets an *Agent profile* row; switching editor profiles activates the chosen agent profile (with *Undo*). *None* touches nothing.
- **S4** · Design accepted («Si y crea una rama para esto»): profile button in the chat (only with more than one profile; says where it comes from), precedence chat → project → editor profile → default always visible, pin to a project and share with the repository (respecting folder trust), *Agent profiles* in *Cloud sync*, translation into the 13 languages.

- **S5** · (2026-12-03) «Permitir subir imagenes para los agentes a parte del icono» → when choosing a profile icon you can also use a picture (*Use a picture…*): it is cropped to a square, stored small (96 px) in the editor profile, and shown round in the list, in the profile header and on the chat button. *Remove the picture* goes back to the icon. Renaming, duplicating or deleting the profile takes the picture with it.

## Tasks

| ID | Specs | Path | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 | inline | done | `f64fc45c` |
| T2 | S2, S4 | inline | done (no control channel: the Gentle profiles service is reached from a chat extension) | `ea4db50a` |
| T3 | S2, S4 | inline | done | `ea4db50a`, `2123c2eb` |
| T4 | S3 | inline | done | `ea4db50a`, `2123c2eb` |
| T5 | S4 | inline | done (cloud); pinning to a project is in T3 | `2f64b5ce` |
| T6 | S1–S4 | inline + parallel translation | done (13 languages, `l10n check` clean); What's New in 2.4.0 | `8ce2f47f` |

- T1: editor profile defects (user data path, state that should belong to the whole app).
- T2: measure and enable Gentle's control channel without noise in the chat.
- T3: *Agents* page and chat button.
- T4: *Agent profile* row in the editor profiles window and switching profiles.
- T5: cloud and pinning to a project.
- T6: translations, What's New, docs and report.

## Log

- **L1** (2026-11-18) · Original request: «Los perfilers de picode que son los mismos que en vscode funcionan bien? hay que hacerles algo con todo lo que tenemos? A parte se que gentle-ai tiene perfiles ahora, ¿se podrían integrar?»
- **L2** (2026-11-19) · «y usar los perfiles de vscode en picode (que ya viene integrado) e incluir ahí los de gentle-ai junto a sus sleectores o algo así?» · «Piensalo bien, dale una buena vuelta de como todo debería ir integrado, revisa todo» · «Dale una pensada a toda la parte del diseño» · «Si y crea una rama para esto».
- **L3** · Review findings:
  - The internal pi is one per installation (`runtime.ts:179`); all editor profiles share it. Gentle stores its profiles in `<pi>/gentle-ai/profiles.json` because PiCode sets `GENTLE_PI_CONFIG_HOME` (`product-env.ts:45`).
  - Switching editor profiles restarts extensions without reloading the window (`userDataProfileManagement.ts:177-210`).
  - `extension.ts:2707` computes the data folder by going up three levels from `globalStorageUri`; in a non-default profile it ends up in `User/profiles`.
  - Applying a Gentle profile rewrites several files with rollback; the only API for that is in the control channel (`gentle-desktop-rpc.ts`), which is filtered out today (`product-packages.ts:76`).
  - Sync does not include `gentle-ai/` (`piProfileSync.ts:54-56`).
- **L4** (2026-11-19) · Plan change in T2: there is no need to enable the Gentle Desktop control channel. `gentle-ai.ts` answers the `gentle:desktop:profiles-service` service on pi's event bus, and pi shares one bus per session between package extensions and editor extensions (`resource-loader.js`, `loadExtensionFromFactory`). A minimal extension per chat stores the session context and asks Gentle to apply it.
- **L5** · Tests: `agent-profiles.test.ts` (13) and `agent-profiles-live.test.ts` (9) pass; the whole connector, 977/978. The failing one (`status-layout.test.ts:93`) checks `picodeStatusSection.ts`, which this branch does not touch. Type checks for the editor and the connector are clean.
- **L6** · Pending or unverified: not tested in a running build (the channel with Gentle for real, the chat button and the *Profiles* row); fallback models are shown but not edited; exporting and importing profiles to a file is still in the terminal; *What's New* is added with the release. In a pinned repository, Gentle makes *Make default* change only the local pin, not the global default.
- **L7** (2026-11-19) · Done after the owner's test («todo bien, sigue»): the profile button in the chat opens a dropdown like the reasoning one (`6271d203`); gentle-pi 4.9.0 (`90953637`); *Agent / Editor* switch in the title bar (`3638a9d4`); and fallback models are edited from the page: one button per agent and one for "all agents without one of their own", which opens the list in order to move up, remove or add (`efcce600`, 4 new tests, 17 in total). Still pending: exporting and importing profiles to a file (Gentle terminal), *What's New* with the release, and checking whether gentle-pi 4.9.0 applies the main agent of the profile pinned to a project (the *This project* badge says it does not).
- **L8** (2026-11-20) · «Me voy a la cama, prueba tu, tienes acceso al pc total en lo que necesites, quiero que esté funcionando bien, haz las pruebas en el editor y rebuidlea lo que necesites». Tested in the portable build, driving the window through its debugging port (system screenshots came out grey): the *Agent / Editor* switch in both directions; the profiles page (choose, *Make default*, ⋯ menu); fallback models (add, do not offer a duplicate, move up, remove, saved in `profile-fallbacks.json`); the chat button and its dropdown, *Only for this chat* with a running chat and back to the default; gentle-pi 4.9.0 installed and responding. Fixed (`b844c2da`): the chat button did not notice a change made on the page; rows with fallbacks were misaligned; "Saved" came out in warning yellow; and gentle-pi 4.9.0's new note "started with profile…" is hidden when the profile changes nothing. Checked in gentle-pi 4.9.0's code that a profile pinned to a project also moves the main agent of new chats: the *This project* badge is corrected.
- **L9** (2026-11-20) · Ships in release 2.4.0, on all three channels («sube todo a una neuva release en todos los canales»), with three *What's New* pages (agent profiles, the *Agent / Editor* switch and partial sync), in the editor and on the web. Sync of agents by parts and without keys (ADR-041, addendum 1) goes in the same release. Still pending: exporting and importing profiles to a file.
