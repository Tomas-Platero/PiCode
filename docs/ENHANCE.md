# ✨ Mejorar el mensaje (Enhance)

> *"Sobre lo primero, mola, podríamos integrarlo."* — 2026-12-04, sobre [pi-prompt-enhancer](https://github.com/tercumantanumut/pi-prompt-enhancer)
>
> *"Esto siempre se vería, es normall?; piensa en el usuario."*

Escribes una nota rápida en el chat, pulsas ✨ y PiCode la convierte en un encargo claro, con lo que ya sabe de esa conversación y del proyecto. El resultado queda en la caja para revisarlo: **nunca se envía solo**. Decisión: ADR-053 en [`DECISIONS.md`](DECISIONS.md).

## Qué ve el usuario

1. Con la caja vacía no hay nada nuevo. Al escribir algo, aparece ✨ junto a *Send* (tooltip *Improve This Message*).
2. Al pulsarlo (o con **Ctrl+Alt+E** en la caja), el ✨ se queda en su sitio, en color, y se balancea y centellea en dorado mientras trabaja (2026-12-05: antes se cambiaba por el círculo de carga del editor, que no se parecía en nada). Al pasar el ratón por encima da una vuelta y suelta unos destellos. Son dibujos propios (`enhance` y `enhanceWorking` en `picodeIcons.ts`): con *Playful animations* apagado solo late suavemente mientras trabaja, y con *Reduce motion* se queda quieto. **Esc** o un clic en él lo para y deja el texto como estaba.
3. Llega la versión mejorada y sustituye al borrador en la caja. **Ctrl+Z** devuelve el borrador original.
4. Si mientras tanto has seguido escribiendo, tu texto gana: la mejora no se pone encima y un aviso lo dice.
5. Si algo falla (sin modelo, sin red), un aviso dice qué pasó y el borrador no cambia.

**Para ocultarlo:** *Settings › Chat and agent › Show the Enhance button* (`picode.chat.enhanceButton`, encendido de serie). El atajo sigue funcionando con el botón oculto.

## Qué lee

| Fuente | Límite |
|---|---|
| Lo último de **esa** conversación (usuario y agente, sin razonamiento ni herramientas), lo más nuevo primero | 12.000 caracteres, 2.000 por mensaje |
| Lo que el agente hizo en el chat: ficheros leídos y cambiados, comandos, errores | 24 de cada |
| `AGENTS.md` y `CLAUDE.md` de la carpeta del chat | 8.000 caracteres |
| Rama de git y ficheros con cambios sin guardar | 40 ficheros |
| Los recuerdos de engram que encajan con el borrador, en los proyectos abiertos | 8, 600 caracteres cada uno; si engram no responde en 4 s, sigue sin ellos |
| Los ficheros elegidos en la lista de `@` y los que el borrador nombra con `@ruta` | 4, 6.000 caracteres |

## Con qué modelo y cuánto cuesta

- El **modelo elegido en ese chat**; si el selector no da uno, el del chat en marcha.
- **Una petición directa al modelo** (`modelRuntime.completeSimple`) con un *system prompt* corto propio. No es una sesión de pi: una sesión manda el *system prompt* entero de pi (skills, extensiones y el AGENTS.md completo) en cada pulsación.
  - Medido el 2026-12-04 en este repositorio: **≈ 9 céntimos** con sesión frente a **≈ 0,05 céntimos** con la petición directa (2.300 tokens de entrada, 2,3 s).
- El coste se apunta en la sesión del chat como gasto fuera de la conversación (`appendUsage('enhance', …)`), así que sale en el coste de *Status*.
- Responde en el idioma del borrador.

## Por dentro

| Pieza | Dónde |
|---|---|
| Botón ✨, parar, atajo, sustitución con deshacer | `src/vs/workbench/contrib/picode/browser/picodeChatEnhance.ts` |
| Ajuste `picode.chat.enhanceButton` y su fila | `picodeConfiguration.ts`, `settings/picodePreferencesPages.ts` |
| Comandos `picode.chat.enhance` / `picode.chat.enhanceCancel` | `extensions/picode/src/agent.ts` |
| Qué se lee y cómo se escribe la petición (sin `vscode`, con pruebas) | `extensions/picode/src/prompt-enhance.ts`, `test/prompt-enhance.test.ts` |
| Ficheros con cambios | `changedFiles()` en `extensions/picode/src/session-git.ts` |
| Página de *What's New* con demo | `picodeWhatsNewHighlights.ts` (`enhance`, 3.1.15), `picodeWhatsNewWindow.ts` |

- El editor manda `(chatKey, borrador, {vendor, id} del modelo elegido)` y recibe el texto nuevo o `undefined`.
- La sustitución usa `executeEdits` entre dos `pushUndoStop`, no `setInput`: `setInput` borra el historial de deshacer.

## Qué se dejó fuera del paquete original

- **Claude Code CLI:** el original reescribe con `claude -p` sobre la cuenta de Claude. Aquí, el modelo del chat.
- **Selene Retrieval:** su búsqueda por carpetas la hace engram con lo que ya recuerda del proyecto.
- **`~/.pi`:** nada se instala ni se guarda ahí.
- **El terminal (Alt+E) y `/enhance`:** el chat del editor es la superficie. `/enhance` puede llegar después si se echa de menos.

## Probado

- En la build local (2026-12-05): la animación del ✨ al pasar el ratón y mientras trabaja, fotograma a fotograma; la mejora tardó unos 2 s.
- En la build local (2026-12-04): el ✨ sale solo con texto, gira mientras trabaja, Esc lo para y deja el borrador, Ctrl+Alt+E hace lo mismo y un Ctrl+Z devuelve el borrador.
- Sin probar a mano: ocultar el botón desde *Settings*.

## Pendiente

- Una mejora sobre otra no recuerda la anterior: cada pulsación parte de lo que hay en la caja.
