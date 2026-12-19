# 🔄 Sincronizar el chat entre el móvil y el ordenador

> **Estado (2026-12-19):** pasos 1 a 5 construidos: la conversación se ve y se escribe desde los
> dos lados. Decisión: ADR-060. Lo que ya hacía Remote Mobile: [`MOBILE.md`](MOBILE.md) y
> [`MOBILE-RELE.md`](MOBILE-RELE.md).

El dueño eligió **sincronización completa**: una conversación se puede ver y seguir desde el móvil y
desde el ordenador, también mientras la tiene abierta un chat de PiCode. La regla que lo hace
seguro es **un solo dueño por conversación**: el proceso que escribe en el fichero de la
conversación (`.jsonl`) es siempre uno; el otro lado solo lee o le pide que escriba.

## 🎯 La regla del dueño único

| Dónde está la conversación | Quién escribe | Qué hace el otro lado |
| --- | --- | --- |
| Abierta en un chat de PiCode (la extensión la tiene en *held*) | El chat de PiCode | El móvil la ve en espejo y sus mensajes entran en el chat de PiCode |
| Abierta desde el móvil (el puente mandó su fichero en `phone_files`) | El proceso pi del puente | El editor la ve en espejo, sigue el `.jsonl` y lo que se escribe allí va a la sesión del móvil |
| Nadie la tiene abierta | Quien la abra primero | El otro puede abrir otra copia |

Pi escribe el `.jsonl` añadiendo líneas sin bloquear el fichero, así que el otro lado puede leer
lo nuevo sin abrirlo para escritura. Dos escritores a la vez lo corrompen: nunca se abre un segundo
proceso pi sobre una conversación que ya tiene dueño.

## 📋 Los cinco pasos

1. **Espejo de solo lectura en el puente.** Cuando `create_session` pide un `resumeId` cuya
   conversación está abierta en PiCode (*held*), el puente devuelve una sesión **espejo**
   (`MirrorSession`), sin proceso pi, que lee el `.jsonl` y lo enseña en vivo en el móvil.
2. **Escribir desde el móvil cuando el dueño es el editor.** El espejo ya no rechaza `prompt`:
   entrega el texto al ordenador principal (`editor_prompt` por IPC) → ventana → workbench
   (`vscode:picodeMobileEditorPrompt`) → extensión (`picode.agent.sendToChatByTranscript`) →
   comando `picode.chat.sendMessage`, que abre o busca el chat de esa transcripción y llama a
   `widget.acceptInput`, como si se hubiera escrito allí. El resultado vuelve por
   `editor_prompt_result`; solo si ningún chat lo tomó el móvil recibe el aviso de error.
3. **Conversación del móvil abierta en el editor.** El puente aprende el `sessionFile` de cada
   sesión pi del móvil (`get_state` tras el primer `prompt`, y en cualquier `get_state`), y
   `phone_files` devuelve los ficheros que escriben sus procesos vivos. El editor lo consulta
   (`picode.mobile.phoneFiles`) al abrir y al escribir en una conversación:
   - al abrirla desde *Sesiones*, `sessions-register.ts` carga la historia del `.jsonl` y
     `phone-chat-sync.ts` sigue el fichero (~350 ms); cada turno nuevo de usuario o asistente se
     añade al chat abierto con `picode.chat.phoneUser` / `picode.chat.phoneAssistant`, con su
     razonamiento y texto;
   - si se escribe en ese chat, `agent.ts` no crea otro proceso pi: reenvía el texto por
     `phone_prompt` (`vscode:picodeMobilePhonePrompt`) a la sesión del móvil y muestra la
     respuesta cuando aparece en el `.jsonl`. El seguimiento reconoce ese turno reenviado y no lo
     duplica.
4. **Pruebas.** El puente tiene pruebas del espejo que reenvía (aceptado y rechazado), de la
   propiedad de transcripciones (`ownedTranscripts` / `findByTranscript`), del protocolo
   (`phone_files`, `phone_prompt`, `editor_prompt_result`) y del servidor con el pi falso; la app
   Android tiene sus pruebas de `owner`.
5. **App Android.** Entiende `owner: 'editor' | 'phone'` en `sessions`, `session_created`,
   `session_updated` y `attached` (el puente lo manda en `SessionInfo` y en `attached`), marca las
   conversaciones del editor en la lista y ya permite escribir en ellas: sus mensajes llegan al
   chat de PiCode por el paso 2. Los botones de modelo y razonamiento viven al final del chat,
   encima del cuadro de escritura. Trabajo en `PiCode-mobile`.

## 🔍 Detalles del espejo y el reenvío

- **Cuándo se espeja en el puente:** `SessionManager.create({ resumeId })` encuentra el fichero
  en la lista *held* que manda el editor (`manager.setHeld(files)`). En vez de lanzar pi, crea un
  `MirrorSession` (`mirrorSession.ts`) con la misma superficie que usa el servidor: `info()`,
  `subscribe()`, `proc.request`/`proc.write`/`proc.stop`, `start()`, `restartIfIdle()`,
  `announceApprovalResolved()` y `onInfoChange`. Su `owner` es `'editor'`; el de una sesión pi
  normal es `'phone'`.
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
  y errores (`stopReason: 'error'`).
- **Escribir desde el móvil en un espejo:** `prompt`, `steer` y `follow_up` se entregan al
  ordenador. Si un chat lo acepta, responde `success: true` y no añade aviso; si no hay ninguno
  abierto o no lo tomó, responde `success: false` con `MIRROR_READ_ONLY` y añade un
  `message_end` de asistente vacío con `stopReason: 'error'` y ese `errorMessage` (la app ignora
  las respuestas fallidas de `prompt` que no llevan `id`). Los demás comandos que cambian algo
  (`set_model`, `compact`...) siguen rechazándose de forma inofensiva.
- **Escribir desde el editor en una conversación del móvil:** el chat de PiCode no abre sesión
  pi propia (no habría dos escritores); `forwardPromptToPhone` manda el texto por
  `picode.mobile.promptPhoneSession` y espera a que el `.jsonl` muestre el turno terminado. El
  seguimiento consume ese turno para el reenvío (no lo pinta dos veces) y el chat muestra la
  respuesta con `stream.markdown`. `picode.agent.heldTranscripts` solo cuenta chats con sesión pi
  propia, así que las conversaciones del móvil no se marcan como *held*.
- **Cuando el editor deja de tener una conversación abierta:** el espejo sigue leyendo por si se
  vuelve a abrir o se escribe desde otro sitio. Un `create_session` nuevo sobre esa conversación
  ya no ve el fichero *held* y la abre normal con su proceso pi; al hacerlo se cierra el espejo
  viejo de ese fichero para que no haya dos sesiones del puente sobre la misma conversación.
  `close_session` del móvil para el espejo sin tocar el fichero.
- **Mensaje del móvil al chat de PiCode:** el workbench manda el texto al chat abierto con
  `widget.acceptInput(text, { noCommandDetection: true, storeToHistory: false })` y contesta al
  puente si lo tomó. Con varias ventanas abiertas, el puente espera a que la que tiene el chat
  diga que sí (o a que todas digan que no).

## 🗺️ Dónde está

| Pieza | Fichero |
| --- | --- |
| Espejo y lectura del `.jsonl` en vivo | `src/vs/code/node/picodeMobile/mirrorSession.ts` |
| Dueño único, transcripciones y sesiones | `src/vs/code/node/picodeMobile/sessionManager.ts` |
| Sesión con proceso pi (`owner: 'phone'`) | `src/vs/code/node/picodeMobile/session.ts` |
| Servidor, protocolo (`owner`, `attached`) | `src/vs/code/node/picodeMobile/server.ts`, `protocol.ts` |
| IPC del puente (llamadas y mensajes nuevos) | `src/vs/code/node/picodeMobile/childProtocol.ts`, `child.ts`, `supervisor.ts` |
| Ordenador principal: canales de ficheros, reenvío y resultado | `src/vs/code/electron-main/picodeMobile/picodeMobileController.ts` |
| Workbench: IPC, `picode.chat.sendMessage` / `phoneUser` / `phoneAssistant` | `src/vs/workbench/contrib/picode/electron-browser/picodeMobileIpc.ts`, `picodeMobileSync.ts`, `src/vs/workbench/contrib/picode/browser/picodeChatRemote.ts` |
| Extensión: seguir la conversación y reenviar | `extensions/picode/src/phone-chat-sync.ts`, `agent.ts`, `sessions-register.ts` |

## ⏳ Pendiente

- Nada del plan de cinco pasos. El indicador de "trabajando" del espejo en el móvil sigue sin
  moverse (no se emiten `agent_start` ni `agent_settled` desde el espejo).
