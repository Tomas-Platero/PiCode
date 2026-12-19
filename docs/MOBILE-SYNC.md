# 🔄 Sincronizar el chat entre el móvil y el ordenador

> **Estado (2026-12-19):** paso 1 construido (espejo de solo lectura); pasos 2 a 5 pendientes.
> Decisión: ADR-060. Lo que ya hacía Remote Mobile: [`MOBILE.md`](MOBILE.md) y [`MOBILE-RELE.md`](MOBILE-RELE.md).

El dueño eligió **sincronización completa**: una conversación se puede ver y seguir desde el móvil y
desde el ordenador, también mientras la tiene abierta un chat de PiCode. La regla que lo hace
seguro es **un solo dueño por conversación**: el proceso que escribe en el fichero de la
conversación (`.jsonl`) es siempre uno; el otro lado solo lee o le pide que escriba.

## 🎯 La regla del dueño único

| Dónde está la conversación | Quién escribe | Qué hace el otro lado |
| --- | --- | --- |
| Abierta en un chat de PiCode (la extensión la tiene en *held*) | El chat de PiCode | El móvil la ve en espejo, sin escribir |
| Abierta desde el móvil | El proceso pi del puente | El editor la ve en espejo o avisa (paso 3) |
| Nadie la tiene abierta | Quien la abra primero | El otro puede abrir otra copia |

Pi escribe el `.jsonl` añadiendo líneas sin bloquear el fichero, así que el otro lado puede leer
lo nuevo sin abrirlo para escritura. Dos escritores a la vez lo corrompen: nunca se abre un segundo
proceso pi sobre una conversación que ya tiene dueño.

## 📋 Los cinco pasos

1. **Espejo de solo lectura (hecho).** Cuando `create_session` pide un `resumeId` cuya conversación
   está abierta en PiCode (*held*), el puente ya no responde con un error: devuelve una sesión
   **espejo**, sin proceso pi, que lee el `.jsonl` y lo enseña en vivo en el móvil. No necesita
   cambios en la app Android.
2. **Escribir desde el móvil cuando el dueño es el editor.** `prompt`, `abort` y lo demás que
   escribe se entregan al chat abierto de PiCode. Hace falta un canal ordenador principal → ventana
   → extensión (como `HELD_CHANNEL`, pero al revés: `webContents.send` y una contribución en el
   workbench) y un comando en `agent.ts` (por ejemplo `picode.agent.sendToChat(resource, text)`).
   El camino inverso sirve para que el editor escriba en una conversación que lleva el móvil.
3. **Conversación del móvil abierta en el editor.** Si se abre en un chat de PiCode una
   conversación que ya está corriendo en el puente, el editor la muestra en espejo (o avisa) y lo
   que se escriba allí se reenvía a la sesión del puente.
4. **Pruebas de los dos lados.** Dos clientes escribiendo por turnos con el pi falso de
   `test/fakePi.ts`: cambio de dueño, sin dos escritores nunca.
5. **Parte de la app Android.** Mensajes nuevos del protocolo (`attach` a una conversación *held*
   devolviendo `owner: 'editor' | 'phone'`, y un campo `owner` en `sessions`) y la pantalla del
   espejo con el aviso de que está abierta en el ordenador y es de solo lectura. Se le pasa a la
   sesión que trabaja en `PiCode-mobile`.

## 🔍 Paso 1: el espejo de solo lectura

- **Cuándo:** `SessionManager.create({ resumeId })` encuentra el fichero en la lista *held* que
  manda el editor (`manager.setHeld(files)`). En vez de lanzar pi, crea un `MirrorSession`
  (`mirrorSession.ts`) con la misma superficie que usa el servidor: `info()`, `subscribe()`,
  `proc.request`/`proc.write`/`proc.stop`, `start()`, `restartIfIdle()`,
  `announceApprovalResolved()` y `onInfoChange`.
- **Historia:** al crearse lee el `.jsonl` entero y guarda sus registros `message` en memoria
  (sin emitir eventos por ellos). La app ya pide la historia con
  `command { type: 'get_messages' }`; el espejo responde
  `{ type: 'response', command: 'get_messages', success: true, data: { messages: [...] } }`
  con esos mensajes, la misma forma que devuelve pi. El nombre sale de `session_info` (o de la
  primera pregunta) y se actualiza si el editor renombra la conversación.
- **En vivo:** cada ~700 ms mira si el fichero creció, lee solo lo nuevo y, por cada registro
  `message` nuevo, emite `{ type: 'message_start', message }` y
  `{ type: 'message_end', message }`. Una última línea a medias (sin salto de línea) se guarda
  para la siguiente vuelta. La app ya pinta con eso usuario, asistente, resultados de herramientas
  y errores (`stopReason: 'error'`). No se emiten `agent_start` ni `agent_settled`: el indicador de
  "trabajando" del espejo no se mueve en el paso 1.
- **Escribir:** `prompt` (y `steer`, `follow_up`, `abort` y los demás que cambian algo) responde
  con `success: false` y un error que dice que la conversación está abierta en PiCode en el
  ordenador; además se añade un aviso al chat del móvil (un `message_end` de asistente vacío con
  `stopReason: 'error'` y `errorMessage`), porque la app ignora las respuestas fallidas de `prompt`
  que no llevan `id`. El resto de comandos (`get_state`, modelos, niveles...) responde con un
  fallo inofensivo que la app ignora.
- **Cuando el editor deja de tenerla abierta:** el espejo sigue leyendo por si se vuelve a abrir o
  se escribe desde otro sitio. Un `create_session` nuevo sobre esa conversación ya no ve el fichero
  *held* y la abre normal con su proceso pi; al hacerlo se cierra el espejo viejo de ese fichero
  para que no haya dos sesiones del puente sobre la misma conversación. `close_session` del móvil
  para el espejo sin tocar el fichero.
- **Pruebas:** `test/mirrorSession.test.ts` y el caso de `test/server.test.ts`: una carpeta de
  sesiones temporal, `manager.setHeld([fichero])`, `create_session` con `resumeId`, historia por
  `get_messages`, líneas nuevas que llegan como eventos, línea a medias ignorada, `prompt`
  rechazado, sin lanzar pi, y reapertura normal cuando el editor suelta el fichero.

## 🗺️ Dónde está

| Pieza | Fichero |
| --- | --- |
| Espejo y lectura del `.jsonl` en vivo | `src/vs/code/node/picodeMobile/mirrorSession.ts` |
| Dueño único y sesiones | `src/vs/code/node/picodeMobile/sessionManager.ts` |
| Sesión con proceso pi | `src/vs/code/node/picodeMobile/session.ts` |
| Servidor y protocolo | `src/vs/code/node/picodeMobile/server.ts`, `protocol.ts` |

## ⏳ Pendiente

- Pasos 2 a 5 (escribir desde el móvil cuando la conversación es del editor, espejo o aviso en el
  editor para conversaciones del móvil, pruebas de cambio de dueño y la parte de la app Android).
- Indicador de "trabajando" en el espejo (hace falta saber cuándo el chat del editor empieza y
  termina un turno; llega con el paso 2).
