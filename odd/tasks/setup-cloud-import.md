# Setup: cuenta, nube e importación
Branch: `codex/setup-cloud-import` · Delivery: ask-on-risk · Tests: onboarding and sync focused tests.
Objective: implement the approved first-run experience; forecast: over 400 authored lines.

## Specs
- S1: “Primero deberíamos ofrecer un login a la cuenta como hasta ahora y activar la sync para aquellos que quieren sincronizar con su cuenta pro lo que tengan en la nube”.
- S2: “si no, como alternativa o por si quierne también a parte poder ejecutar una importación ya sea de su pi instalado en su pc, sus cosas de vscode o vscodium.”
- S3: “si recupero mi configuración desde la nube, lo normal es que quiera continuar directamente”, with local import remaining optional.
- S4: Show choices and conflicts before replacing existing data; restored settings should be reflected in subsequent setup steps.

## Tasks
- [ ] T1 S1,S3,S4 — inline: integrate real cloud restoration and sync with account and conflict handling; commit pending.
- [ ] T2 S2,S3 — inline: implement approved setup UI and optional local import; commit pending.
- [ ] T3 S1–S4 — independent verification for risk items 1, 2 and 4; commit pending.

## Log
- L1: “Pues ponte a ello.” The approved design and preceding conversation define S1–S4.
- Setup runs before the workbench; sync currently depends on workbench authentication, first-merge conflict handling and auto-sync activation. Shared-process channels exist but need a safe integration.
- L2: “pues trabaja tu en esa rama y dale caña”.
- Import refresh: RED confirmed the Import command omitted its updated snapshot. Commit `de609541` returns it and adopts the returned settings; the focused 16-test import suite and `npm test` passed. The setup UI and cloud activation remain outstanding; installed-app verification has not been performed. RDD: disabled/unmanaged.
- L3: “Sigue”.
- The initial sync coordinator and shared-process channel adapter are under construction. Focused offline tests cover conflict resolution, cancel, concurrent starts, failed merges, partial apply and stable conflict identifiers; they are not yet connected to the setup or account. High-risk independent verification is in progress.
- Commit `73651e95` adds opt-in strict manual sync: individual resource failures propagate and unsupported operations do not trigger remote cleanup. Four new tests and the full 31-test sync-service suite passed using the real service with isolated fake storage; the independent verifier reviewed the diff. The default manual sync retains its previous behavior.
- The pre-workbench sync utility must use the workbench's complete ignored-settings registry. A main-process approximation could sync machine-only settings; do not connect it until registry parity and routing are proven. Full typecheck exceeded its initial 4 GB limit; at 8 GB it reported the now-corrected coordinator type error and an unrelated notebook test error. Focused coordinator typecheck passed after correction.
- L4: “continua”. An attempted deferral of first-run defaults was reverted after independent review found possible JSONC comment loss, a concurrent-write race, and an application shutdown race. No default-write change remains.
- A hidden workbench can supply the authentic sync utility, but requires a dedicated hidden-window lifecycle, conflict handling and preserving the normal language/folder startup path. The coordinator and channel adapter in commit `3c835efe` are not wired; they are not a working feature.
- The coordinator/channel adapter have 14 focused tests. Independent review identified and drove fixes for failed task cleanup, partial-apply retries, ambiguous conflict labels, absolute paths and possible secret exposure. `npm test` passed with the earlier tests and the focused 14 pass. A headless Chrome probe with a mocked host confirmed that the wizard shows the layout supplied by a refreshed import snapshot; the installed app itself remains unverified.
- Full typecheck now reports only `extHostNotebookStatusCommands.test.ts:37` (TS7022), outside this change. The adapter's focused typecheck passes. For Windows, construct its sync-home argument from the URI `path`, not `fsPath`.
- L5: “continua”. L6: “dales un buen diseño eh”. An initial two-card design was replaced after L7. Scanning starts only after the person explicitly chooses import; completing an import advances to Layout. The flow also works without account support and moves keyboard focus to the new heading. Chrome exercised both paths and all 13 setup translations pass the localization check. Cloud restore remains unwired.
- L7: “No me termina de gustar” · “HAy que hacer foco "en la cuenta" primero” · “ya me pasastes una propuesta de diseño pq no la sigues?” · “es esta” · “La parte de activar la sincronización solo es para gente que tenga una cuenta "pro" recuerdo”. The approved mock is the visual reference: account first, Pro cloud recovery second, local sources as an alternative. Known free and unknown plans must not be presented as confirmed Pro; the cloud service remains authoritative. Local import does not require an account.
- The account and local-source screens now follow the approved mock. Source selection is keyboard accessible, and scans run only after Continue and only for the chosen Pi or editor installation; stale scan replies are ignored. The import dialog preserves focus and cannot be reopened or dismissed through its own controls while applying. The existing native window-close path can still finish while a host subprocess is running; a provisional guard was removed because it could not guarantee termination of npm/git descendants. The Pro cloud screen is still not implemented.
- A freshly signed-in account shows a Pro badge only when the sign-in service reports `pro`; Free and unknown plans do not. This is display state, not an authorization check or a functioning sync entry point. The service must verify the live plan before the Pro-only flow is enabled.
