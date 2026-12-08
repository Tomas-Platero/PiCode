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
- Import refresh: RED confirmed the Import command omitted its updated snapshot. The host now returns it and the wizard adopts the returned settings; the focused 16-test import suite and `npm test` passed. The setup UI and cloud activation remain outstanding; installed-app verification has not been performed.
