# Página «Cambios» (revisión y guardado)

> «Me gustaría cambiar el "control de código fuente" por algo más moderno y que se vea mejor […]
> quiero que sea fácil e intuitivo» — 2026-12-17. De tres diseños eligió **B1: lista y diferencia**.

## Qué hace

Sigue la estructura de Fork, que el dueño puso de referencia («básate en él»).

- **Arriba:** *Fetch*, *Pull* (solo avance directo), *Push*, *Stash*, *Branch*, el proyecto y su
  rama, *Pull Request* (GitHub) y *New Window*, que la deja flotante.
- **Izquierda:** *Local Changes*, *All Commits*, ramas, remotos, etiquetas y stashes; abajo, el robot.
- **Local Changes:** árbol *Unstaged* y *Staged* (doble clic mueve un archivo), diferencia con números
  de línea, y asunto, descripción, *Amend*, *Write the message for me* y *Commit*.
- **All Commits:** grafo por colores con etiquetas, autor, código y fecha; debajo, el detalle con
  cada archivo desplegable.

## Pull requests (Pro)

Vista *Pull Requests*: las abiertas del repositorio de GitHub de la carpeta, con el estado de sus
comprobaciones, y en cada una sus comprobaciones y comentarios. *Fix with PiCode* escribe el encargo
en un chat nuevo sin enviarlo; lo que escribieron otros va limpio y marcado como datos (igual que en
las incidencias). Solo lee. Crear y fusionar son las siguientes fases.

**Antes de que funcione** (lo hace el dueño):

1. En la GitHub App, permisos de solo lectura *Pull requests*, *Checks* y *Commit statuses*. Quien ya
   la instaló tiene que aceptarlos.
2. Desplegar `host/cloud/sync-api`, que es el que deja pasar las consultas nuevas.

## Cómo se llega

El icono de control de código, la fila *Changes* de la columna de sesiones en *Agent* y el comando
*PiCode: Review Changes*. La vista clásica sigue en *View: Show Source Control* (`Ctrl+Shift+G`),
para lo que la página no cubre: preparar trozos de un archivo, resolver conflictos, etc.

## Reglas

- *Discard Changes* solo está en lo no preparado, pide confirmación y deja lo preparado como estaba.
  Un archivo nuevo va a la papelera.
- Con conflictos sin resolver no se puede confirmar.
- *Pull* no fusiona ni reescribe: si no es un avance directo, lo dice y no toca nada.
- En *Agent*, sacar la página a su ventana devuelve el chat a la principal.

## Dónde está

- Página: `src/vs/workbench/contrib/picode/browser/picodeReview.ts`.
- Pull requests: `picodeReviewPulls.ts`; las consultas, en `account/issues/picodeConnectorService.ts` y
  `picodePulls.ts`; lo que se permite, en `host/cloud/sync-api/src/lib/connect-proxy.ts`.
- Git: `extensions/picode/src/review-repo.ts` y `review-git.ts` (con sus pruebas) y
  `review-commands.ts`; el mensaje automático, en `agent.ts`.
