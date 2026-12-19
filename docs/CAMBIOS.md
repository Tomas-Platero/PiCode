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

## Depurar y las páginas de la barra (diseño *Editor*)

* **Depurar** es una página propia (`picodeDebug.ts`). Sin depurar, una tarjeta por cada cosa que se puede arrancar: tus configuraciones; si no hay, los scripts del proyecto y la web; y si tampoco, el archivo abierto; depurando, controles, pila, puntos de parada, código, valores, vigilancia y consola. *Explícamelo* y *Arréglalo* dejan el mensaje escrito en un chat nuevo, sin enviarlo. Cuando el programa termina, la página se queda en la misma vista, con la consola, el código y los puntos de parada, y los controles cambian a *Volver a empezar* y *Cerrar*.
* El código es un editor de verdad (colores, valores al pasar el ratón y junto a las líneas, puntos de parada en el margen, *Ir hasta aquí* con clic derecho). Además: activar, desactivar o quitar los puntos de parada (también antes de arrancar); varias partes del programa a la vez; las llamadas de librerías plegadas; cambiar un valor o vigilarlo (lo vigilado va fijado arriba de los valores); un solo interruptor para parar en los errores; la excepción en rojo; la consola con errores y avisos en color, historial con las flechas y botón para vaciarla; atajos de teclado en los controles.
* El aviso rojo de error del editor (al depurar con el archivo abierto) lleva también *Arréglalo* y *Explícamelo* (`picode.debug.askAboutPause`). Todos esos botones, y *Arreglar con PiCode* de las pull requests, abren el chat con el modelo que tenías (`picodeChatDraft.ts`).
* El modelo que eliges en la barra del chat pasa a ser el de los chats nuevos (`chat.defaultModel`); los otros chats abiertos conservan el suyo.
* En *Arréglalo* y *Explícamelo* se usa el chat nuevo que esté sin usar antes de abrir otro.
* Mientras la página está delante, la depuración no abre su panel lateral ni el archivo encima (`picodeDebugPageShown`).
* Las páginas abiertas desde la barra (*Cambios*, *Depurar*, *Memoria*, *Artefactos*, *Extensiones*) salen sin pestañas, con la barra lateral escondida y su icono marcado (`picodeActivityPageMode.ts`). Pulsar el icono otra vez, u otro, las cierra.
* La lupa abre el buscador nuevo; el de texto sigue en Ctrl+Shift+F. En *Agent* la barra derecha ya no tiene pestaña *Buscar*.

## Control del ordenador

PiCode puede mirar una ventana de otro programa y hacer clic y escribir en ella. Apagado de serie (*Ajustes › Chat y agente*), solo Windows, gratis. Frenos, vetos y pendientes: [`CONTROL-DEL-PC.md`](CONTROL-DEL-PC.md).
