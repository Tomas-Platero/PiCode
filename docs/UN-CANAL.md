# Un solo canal: estable

Objetivo: PiCode se publica solo en el canal estable; beta y experimental se retiran y su gente pasa a estable con sus datos. Se prueba con builds locales (*PiCode Dev*). Rama: `feat/single-channel`. Entrega: `ask-on-risk`. Pruebas: `node --test` sobre `build/*.test.mjs` y los tests del editor.

> Nota (2026-12-20): *PiCode Dev* se quitó el 2026-11-30. `npm run build` saca PiCode portable, el mismo producto que se publica (ADR-048, adenda 1). Este documento se conserva como registro de la decisión.

## Specs

- **S1** — Un solo canal público. L1: *"sería posible crear solo un canal (estable) y quitar beta y exp? y pasar los que eran beta o experimental a estable?"*
- **S2** — Se prueba en local antes de publicar. L2: *"Exactos las build locales son para experimentar luego cuando yo veo que todo está bien se saca la release."* Una build local tiene su propia identidad (*PiCode Dev*): su nombre, sus datos, su instalación y ninguna actualización; nunca pisa el PiCode instalado.
- **S3** — Quien está en beta o experimental pasa a estable con sus datos: ajustes, cuenta, extensiones, conversaciones y el perfil de pi. Lo que ya tenga en estable se queda (no se pisa nada).
- **S4** — La última versión de beta y experimental es el puente: avisa y, con un botón, instala estable y se cierra. Estable trae lo de la versión vieja la primera vez que arranca, y ofrece quitarla.
- **S5** — Las releases salen solo como `vX.Y.Z` en `master`: sin prerreleases, sin winget de beta, el bot de versiones fusiona en `master`.
- **S6** — Quien tarde en abrir su beta o experimental sigue recibiendo el puente: sus avisos se siguen sirviendo aunque se borren las ramas.
- **S7** — AGENTS.md, `docs/`, README, la wiki y las memorias hablan de un solo canal.

## Tasks

| ID | Specs | Ruta | Estado | Evidencia |
|---|---|---|---|---|
| T1 | S2 | inline | hecho | `npm run build` sella *PiCode Dev*: `.picode-dev`, AppId propio, sin `updateUrl` (sello probado para dev, stable y experimental) |
| T2 | S3, S4 | inline | hecho, sin probar en real | importador y puente; 14 pruebas de la copia en verde (tras la revisión); tipos sin errores nuevos; textos en los 13 idiomas (`l10n check` en verde) |
| T3 | S5 | inline | hecho | los feeds aterrizan en `master`; el pipeline rechaza versiones con sufijo (`3.1.0-beta`), el build solo conoce `stable` y `dev`, el generador del feed rechaza `beta` y `experimental` (prueba en `build/release.test.mjs`) y winget solo recibe `TomasPlatero.PiCode` |
| T4 | S6 | inline | hecho, sin desplegar | el servidor sirve los feeds de `beta` y `experimental` desde `master` (15 pruebas en verde); **desplegar solo tras el paso 2** |
| T5 | S7 | inline | hecho | AGENTS.md, ADR-048, DISTRIBUTION, RELEASES, README y memorias; **falta** la wiki y la web |

Riesgo: item 5 (entrega: releases, CI, instalador) e item 1 (copia de datos del usuario entre instalaciones).

## Orden de publicación

1. **Estable con el importador** (`v2.5.0` en `master`): sin él, el puente instalaría un estable que no trae nada.
2. **El puente** en experimental y en beta (`v2.5.0-experimental`, `v2.5.0-beta`). Sus feeds ya aterrizan en `master`.
3. **Desplegar el servidor de actualizaciones** (`host/cloud/sync-api`): desde ahí, `beta` y `experimental` se sirven desde `master`. Antes del paso 2, dejaría a esa gente sin aviso.
4. **Retirar los canales**: quitar beta y experimental del pipeline, de `ci.yml` y del bot de versiones (que pasa a `master`), y borrar las ramas.
5. **La web**: la sección de descargas por canal (no está en este repositorio) y la wiki.

## Sin probar todavía

- El puente de verdad: descargar, instalar, abrir estable y cerrarse. Solo se puede probar con un estable publicado que lleve el importador (paso 1), o con un feed de prueba.
- El importador con una instalación real de experimental (el PiCode del dueño será la primera).

## Log

- **L1** (2026-11-29) — *"sería posible crear solo un canal (estable) y quitar beta y exp? y pasar los que eran beta o experimental a estable?"*
- **L2** (2026-11-29) — *"Exactos las build locales son para experimentar luego cuando yo veo que todo está bien se saca la release."* · *"Sí, empieza"*.
- **L3** — Mapa: cada canal es otra instalación (carpeta, `%APPDATA%\PiCode <Canal>`, `~/.picode-<canal>`, AppId propio) y el perfil de pi vive en `<instalación>/data/pi-agent`. Una actualización normal hacia estable instalaría al lado, vacío. Por eso el puente instala estable y es **estable** quien copia los datos al arrancar, con la versión vieja ya cerrada.
- **L4** — Decisión: *PiCode Dev* usa la calidad `stable` (mismos valores por defecto que lo que se publica) y no lleva `updateUrl` (el actualizador queda apagado).
- **L5** — Hecho en `feat/single-channel`: T1, T2, T4 y T5; T3 en parte. Pruebas: 9 de la copia (mocha), 15 del servidor (`node --test`), tipos del editor (un único error, en `extHostNotebookStatusCommands.test.ts`, que no se ha tocado), `l10n check` y `docs check`. Las pruebas de la copia se escribieron junto al código: no se vio un RED previo.
- **L6** — Revisión independiente (riesgo 1 y 5). Tres fallos, corregidos en una tanda:
  - **B1:** la nota del puente se borraba aunque no se hubiera traído nada, y un estable que ya había arrancado una vez pasaba a "en uso". Ahora la nota se queda hasta que su copia llega, y una marca (`picode-channel-fresh.json`) recuerda que lo que estable escribió mientras esperaba se puede reemplazar.
  - **B2:** estable esperaba 20 s en cada arranque si una versión vieja seguía abierta. Ahora solo espera a la copia que el usuario movió; las demás quedan para otro arranque, sin esperar. Abierta = su `code.lock` nombra un proceso vivo.
  - **B3:** la copia corría después de que Chromium cargara su `Local State` (la llave de las claves), así que la cuenta y las conexiones no se habrían podido leer. Ahora corre en `src/main.ts`, antes de que la app esté lista (`picodeChannelImportEarly.ts`). **Sin probar en una instalación real.**
  - **Además:**
    - Un estable en uso ya no recoge restos de una versión desinstalada hace tiempo; solo lo que el usuario mueve con el puente.
    - La bienvenida sale en la primera ventana, no en cada una.
    - El puente abre estable cuando la vieja ya ha cerrado sus ventanas.
    - Si estable está abierto, el puente pide cerrarlo en lugar de lanzar el instalador.
  - Pruebas: 14 en verde. Las de B1 y B2 se escribieron después de la revisión, que mostró los fallos con sus propias sondas; no se ejecutaron contra el código anterior.
- **L7** (2026-11-29) — *"saca la 3.0.0 digamos como nueva release con todo lo que estabamos haciendo"*, *"recuerda borrar ya las ramas experimental y beta"*, *"yo quiero que cambien todos a stable"*, *"quiero que sea automatico"*, *"y borra toda rama temporal"*. Estable 3.0.0 sale desde `master` (PR #360; la etiqueta se lanzó a mano porque el commit arrastraba un `[skip ci]`). El servidor de actualizaciones ya sirve `beta` y `experimental` desde `master` (comprobado en vivo). Las ramas `beta`, `experimental` y las temporales están borradas. El puente pasa a ser automático y solo instala un estable 3.0.0 o posterior; las dos primeras ejecuciones del puente, que llevaban el botón, se cancelaron antes de publicar nada.
- **L8** (2026-11-29) — *"ya no quiero releases de exp o beta, yo quiero solo estable"*, *"y borra tags y releases de exp y beta"*. Los instaladores del puente se subieron a la release 3.0.0 (`PiCode-move-from-beta|experimental-setup.exe` y sus `.zip`), los avisos de `updates/beta` y `updates/experimental` apuntan ahí (PR #365; la firma cubre versión y suma, no la dirección: las cuatro siguen verificando y los cuatro enlaces responden 200), y se borraron todas las releases y etiquetas de beta y experimental. En GitHub queda solo la release 3.0.0 y la rama `master`. **Pendiente:** cuando no quede nadie en beta ni experimental, los avisos de `updates/beta` y `updates/experimental` y los ficheros `PiCode-move-from-*`.
- **L9** (2026-11-29) — *"Sí, quítalo"* (quitar del pipeline el soporte para releases de beta y experimental). `release.yml` para con error si `picodeVersion` lleva sufijo, ya no publica prerreleases ni envía `TomasPlatero.PiCode.Beta` a winget (ese paquete se queda en su última versión); `build.sh`/`build.mjs` solo sellan `stable` y `dev`; `release.mjs update-feed` rechaza `beta` y `experimental`; fuera `build/release-notes/beta.md` y `experimental.md`. El código del puente y de la copia de datos se queda: lo usan los puentes ya publicados y el estable que los recibe.
- **L10** (2026-11-29) — *"pq me sigue saliendo experimental?"*, *"Sí, arréglalo"*. En el equipo del dueño el puente instaló estable (unos 5 minutos), pero la ventana se cerró antes de acabar y nadie abrió estable. Además había datos de un estable probado el 9 de noviembre, así que la copia lo tomaba por un estable en uso y solo traía los ficheros escritos a mano. Arreglo en el estable: cuando el usuario se pasa con el puente y estable ya tiene datos, esos datos se apartan enteros a `PiCode (before the move)` (y el perfil de pi a `pi-agent (before the move)`) y la copia llega completa; nada se borra. En el equipo del dueño se apartó a mano y se abrió estable 3.0.0. Pendiente: el primer arranque copia los paquetes de pi (≈36.000 ficheros) antes de enseñar ventana y tarda varios minutos sin dar señales; y si se cierra el puente durante la instalación, estable no se abre hasta volver a abrir el puente (eso vive en el puente ya publicado).
