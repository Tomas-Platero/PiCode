# Continuar y terminar el onboarding con sincronización Pro

Fecha del traspaso: 9 de diciembre de 2026.
Repositorio: `D:\repositorios\PiCode`. Rama: `codex/setup-cloud-import`.

## Encargo para la siguiente sesión

Termina la sincronización Pro durante el primer arranque de PiCode. La tarea ya está autorizada. El usuario quiere implementación y comprobación del flujo completo, sin más confirmaciones ni informes repetidos de que falta conectar el servicio. Lee `AGENTS.md` y conserva los cambios actuales. Este documento es un traspaso, no una prueba de que el producto funcione.

**Estado real: la sincronización desde el onboarding NO funciona todavía.** Hay interfaz y un puente preparado, pero no existe la fábrica de sesión real que los conecte al motor. La interfaz permanece oculta mediante `syncAvailable`, que el host aún no anuncia. No basta con poner esa bandera a `true`.

## Experiencia que pidió el usuario

1. La cuenta es el foco inicial: bienvenida, tarjeta de cuenta, iniciar sesión y continuar sin cuenta.
2. Solo una cuenta Pro confirmada puede ver y activar la sincronización en la nube. Iniciar sesión no activa sync automáticamente.
3. Al activar, recuperar la configuración de verdad y resolver los conflictos antes de aplicar cambios. Después ir directamente a Diseño.
4. Importar desde el equipo es una alternativa independiente y opcional. Se puede importar de Pi, VS Code o VSCodium, sin necesitar cuenta y también aunque se use la nube.
5. Se puede empezar de cero. No obligar a importar después de recuperar la nube.
6. La configuración recuperada debe reflejarse en los pasos posteriores del asistente.

La referencia visual aprobada es la imagen con tres ventanas: Cuenta → Recupera tu configuración (Pro) → Trae tu configuración (tres tarjetas con logos). No volver al diseño rechazado de dos tarjetas genéricas «Importar» / «Empezar de cero» como pantalla inicial.

Imagen de referencia aportada en el chat: `C:\Users\tapla\AppData\Local\Temp\codex-clipboard-965335ba-2bb2-4ece-9364-9395358c5388.png`. Puede desaparecer por ser temporal.

## Lo que ya hay

| Parte | Estado |
| --- | --- |
| Pantalla centrada en cuenta | Implementada y guardada en commit |
| Fuentes locales con logos y selección por teclado | Implementadas y guardadas en commit |
| Escaneo solo de la fuente elegida, sin escanear antes de continuar | Implementado y probado |
| Actualización del estado tras importar | Implementada |
| Pantalla Pro y resolución de conflictos | Preparadas; probadas con host simulado; deshabilitadas en producto |
| Coordinador de merge/apply/cancel | Preparado con pruebas aisladas |
| Puente IPC con validación de ventana y operaciones serializadas | Preparado, sin sesión real |
| Traducciones de las nuevas cadenas | Completadas en todos los idiomas; comprobación pasó |
| Recuperación real y activación desde onboarding | PENDIENTE |
| Build portable y prueba completa en la aplicación | PENDIENTES |

## Cambios y archivos que debes conservar

Commits existentes de esta rama:

- `de609541`: devuelve estado actualizado después de importar.
- `73651e95`: modo manual estricto de sync que propaga fallos y evita limpieza remota automática no deseada.
- `3c835efe`: coordinador de sincronización y adaptador de canales; no conectados por sí solos.
- `5d14dd6a`: cuenta primero e importación local por fuente.

Hay cambios SIN COMMIT en la interfaz, traducciones, pruebas, `picodeOnboarding.ts` y el registro ODD. El nuevo `picodeOnboardingSyncBridge.ts` está sin seguimiento. Revisa `git status` y `git diff` antes de editar.

No tocar trabajo ajeno: `.picode-shots/` y `odd/tasks/gentle-update-safety.md`.

Archivos principales:

- `odd/tasks/setup-cloud-import.md`: especificación y registro de avances. Sus casillas siguen pendientes; parte del registro histórico está desactualizada y debe reconciliarse con el código.
- `resources/onboarding/onboarding.js`: pantallas, `cloudCall`, `startCloud`, `finishCloud`, `resolveCloud`, `leaveCloud`; capacidad `boot.syncAvailable`.
- `resources/onboarding/onboarding.css`: estilos.
- `resources/onboarding/preload.cjs`: API `window.picode.sync.start/resolve/finish/cancel`.
- `resources/onboarding/l10n/*.js`: traducciones.
- `src/vs/code/electron-main/picodeOnboarding.ts`: ventana, autenticación e IPC. `OnboardingDeps.createSyncSession` es opcional y no tiene proveedor real.
- `src/vs/code/electron-main/picodeOnboardingSyncBridge.ts`: sesión con plan verificado, serialización, limpieza y errores `terminal: true|false`.
- `src/vs/code/electron-main/picodeOnboardingSync.ts`: merge separado de aplicar, conflictos y activación.
- `src/vs/code/electron-main/picodeOnboardingSyncDriver.ts`: adaptador de canales compartidos. IDs opacos y etiquetas relativas; no muestra contenido de archivos ni rutas absolutas.
- `extensions/picode/test/onboarding-cloud-sync.test.ts`: pruebas aisladas del coordinador, adaptador y puente.
- `extensions/picode/test/onboarding-local-flow.test.ts`: flujo en Chrome con host simulado.
- `src/vs/code/electron-main/app.ts`: espera `runOnboardingGate` antes de abrir el primer workbench.

## Problema pendiente y lo investigado

El asistente arranca antes del workbench. El motor de sync vive en el proceso compartido, pero necesita utilidades del workbench: lista completa de ajustes privados o específicos del equipo, interpretación de teclas y formato. No se debe sustituir esa lista por una aproximación desde main: podría subir ajustes que no corresponden.

Rutas útiles:

- `src/vs/code/electron-utility/sharedProcess/sharedProcessMain.ts`: canales `userDataSync`, `userDataSyncAccount`, `userDataAutoSync`; el router de `userDataSyncUtil` elige un cliente distinto de `main`.
- `src/vs/workbench/contrib/userDataSync/electron-browser/userDataSyncUtilChannel.contribution.ts`: registra las utilidades al arrancar el workbench.
- `src/vs/workbench/services/userDataSync/common/userDataSyncUtil.ts`: utilidades reales y exclusión de ajustes.
- `src/vs/workbench/services/userDataSync/browser/userDataSyncWorkbenchService.ts`: flujo real de cuenta, primera sincronización y activación; puede necesitar interacción visible.
- `src/vs/workbench/contrib/picode/browser/account/issues/picodeConnectorService.ts`: consulta autenticada `GET /v1/account`. `refreshPlan()` devuelve void y conserva el plan anterior si falla: NO sirve como confirmación de Pro por sí sola.
- `src/vs/code/electron-main/picodeAccountSignIn.ts`: login del asistente.

Se investigó arrancar un workbench auxiliar oculto al pulsar activar. NO está implementado ni probado. No existe una opción lista que garantice invisibilidad y ausencia de efectos sobre foco, historial, restauración, backups y cierre. Si se elige esta vía, implementar ese ciclo de vida y un handshake funcional del canal, no limitarse a esperar «window ready».

Abrir el editor normal antes de acabar el asistente sería otra arquitectura, pero cambia la experiencia aprobada y exige coordinar carpeta, idioma, diálogos y evitar una segunda ventana. No se ha adoptado esa solución.

## Defectos o límites que siguen abiertos

- Probar una cuenta Pro con respuesta autoritativa del servidor; rechazar Free y estado desconocido. Un badge o un plan cacheado no autorizan sync.
- Confirmar la escritura de sesión antes de usarla: `storeEditorSession` se invoca sin esperar y puede agotar cinco segundos. No pasar tokens al renderer ni registrarlos.
- Implementar `createSyncSession`, preparar el motor real y cerrar sus recursos de forma fiable.
- Cancelación/cierre: `OnboardingSyncBridge.dispose()` espera una operación pendiente sin límite. El setup tiene un temporizador de diez segundos que puede destruir la única ventana antes de que el gate abra el editor. Resolver y probar esta combinación antes de habilitar.
- Sesión ya conectada: bootstrap envía email/avatar, pero no un plan confirmado. Debe soportar al usuario Pro ya autenticado.
- Los errores del puente ahora indican `terminal`. La UI oculta reintentos ante fallo terminal de merge/apply. Una activación fallida después de aplicar se reintenta con `finish`, sin volver a aplicar. Revisar también los errores de resolve/cancel y cubrirlos en UI.
- Se añadió en IPC `syncFinish` una consulta `state` tras éxito para devolver `snapshot`; falta prueba integrada y comprobación de tipos del núcleo sobre ese cambio.
- Las etiquetas de conflictos deben ser comprensibles, sin secretos ni rutas internas. No mostrar el contenido bruto de archivos de credenciales.
- El cierre nativo durante importación local conserva una limitación anterior: puede cerrar el asistente mientras el host ejecuta un subproceso. No afirmar que está resuelto.

## Verificaciones y criterio de finalización

Última ejecución observada: 21 pruebas focalizadas pasan, incluida la prueba Chrome con host simulado. No prueban una cuenta real ni el arranque Electron.

```powershell
node --test extensions/picode/test/onboarding-cloud-sync.test.ts extensions/picode/test/onboarding-local-flow.test.ts
node build/l10n.mjs check
node node_modules/typescript/lib/tsc.js --project extensions/picode/tsconfig.json --noEmit --skipLibCheck --pretty false
npm test
git diff --check
```

`npm test` se ejecuta en la raíz, no en `extensions/picode`. La batería completa pasó antes de las últimas correcciones del prototipo y debe repetirse para el candidato final. Typecheck del conector pasó antes de esas últimas correcciones; no valida todo el núcleo. Una comprobación amplia anterior informó `extHostNotebookStatusCommands.test.ts:37 TS7022`, fuera de los archivos cambiados, sin prueba de baseline que permita declararlo preexistente. Con 4 GB se agotó heap; con 8 GB llegó a ese error.

La revisión independiente más reciente detectó los límites de estado/cierre descritos arriba. No hay aprobación final ni prueba real. RDD estaba desactivado; no activarlo automáticamente. No publicar ni sacar release. Para probar localmente, build portable sin instalador.

Finalizar solo cuando una cuenta Pro pueda activar sync, recuperar, resolver conflictos y continuar a Diseño con los ajustes recuperados; Free/sin cuenta puedan importar u omitir; y fallos/cancelación/cierre no bloqueen el arranque ni vuelvan a aplicar cambios parciales. Registrar las pruebas reales y los límites que no se hayan podido verificar.
