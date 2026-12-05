# Tus instrucciones (APPEND_SYSTEM.md) — plan de inclusión

> Estado: **F1–F4 hechas (2026-12-05), sin commit ni build final.** Orden de empezar: «Sí, empieza» · F2: «Sí, fase 2» · F3: «Sí, fase 3» · F4: «Sí, fase 4».
> Origen: «Como podríamos incluirlo y que la gente pueda editarlo fácilmente o la propia ia de picode lo vaya editando?» · «Piensa bien como debería estar en ajustes, como debería estar en todos lados, como se debe incluir, crea un plan de inclusión» — 2026-12-05.

## Qué es, en una frase

Un texto que la persona escribe una vez («respóndeme en español», «explícalo sencillo») y que PiCode tiene en cuenta en **todos** los chats. Es lo que ChatGPT llama *Custom instructions* y Claude *Preferencias personales*. Por debajo es el `APPEND_SYSTEM.md` de pi: se añade al final de las instrucciones de serie, no las sustituye.

## Lo que hay hoy (medido 2026-12-05)

- PiCode **no** escribe ni lee `APPEND_SYSTEM.md` en ningún sitio, y no pasa `appendSystemPrompt` a la sesión del chat (`extensions/picode/src/agent.ts`; el único `systemPrompt` es el de Enhance). No hay choque: la regla de estilo del chat (`chat-style.ts`) se añade **después** de lo que construye pi, así que las instrucciones del usuario quedan antes de ella.
- pi elige **un solo** fichero (`resource-loader.js`, `discoverAppendSystemPromptFile`): si el proyecto tiene `.pi/APPEND_SYSTEM.md`, ese **anula** el del perfil. Es una trampa para el usuario.
- Con el pi del PATH como host, el chat usa `~/.pi/agent` (`runtime.ts`, `chatAgentDir()` devuelve `undefined`), así que el fichero del perfil de PiCode no se aplica.
- Ajustes no tiene campo de varias líneas (`picodeSettingsRows.ts`, `textRow` es una línea y va a una clave de configuración). La búsqueda de Ajustes filtra **páginas** por `keywords`, no filas.

## Decisiones (tomadas, a confirmar por el dueño)

1. **Una casa: su propia página, *Agent › Instructions*, justo debajo de *Status*** (2026-12-05: «no pongas instrucciones por encima de estado ponlo debajo si quieres o en otro lado»). Va junto a *Agents* y *Skills*, que también moldean al agente, y tiene espacio para escribir. En los demás sitios solo hay enlaces a ella (un dato, una casa).
2. **Fácil de encontrar sin buscarla** («puede ser fácil de encontrar?», «ok» — 2026-12-05). Hay tres entradas además de la tarjeta de la IA:
   - una ficha en el chat vacío;
   - el primer puesto del grupo *Agent*;
   - *Customization* en la columna de sesiones.

   Ver «Cómo se encuentra». Lo que no se hace es meterla en el asistente de primer arranque.
3. **Lo personal y lo del proyecto se suman, nunca se pisan.** PiCode pasa a pi el texto combinado (`appendSystemPromptOverride`): primero lo personal y después lo del proyecto. Así un `.pi/APPEND_SYSTEM.md` de un repositorio ya no borra en silencio lo que la persona escribió.
4. **Lo del proyecto se edita en `AGENTS.md`**, que pi ya lee y suma, y no en un `.pi/APPEND_SYSTEM.md` nuevo. Desde Ajustes es un botón, no una ruta.
5. **La IA propone y la persona decide.** Nunca escribe en las instrucciones sin una tarjeta *Save* / *Not now*. Cambian el comportamiento de todos los chats, y un cambio así no puede llegar sin avisar.
6. **Con el pi del PATH como host, la página es de solo lectura.** Dice que se aplican las instrucciones de *the agent installed on your computer* y no escribe en `~/.pi` (AGENTS.md, sección 4).
7. **Se aplica desde el siguiente mensaje**, reiniciando la sesión como ya hace Gentle AI al guardar (`gentle-models-ui.ts`, `onSaved`). No hace falta reiniciar PiCode.

## Cómo se encuentra

Quien no sabe que existe tiene que tropezar con ella. Hay cuatro entradas, y todas llevan a la misma página:

1. **El chat vacío.** Bajo el robot del saludo sale una ficha discreta, *✨ Tell PiCode how you like to work*.
   - Solo aparece mientras no hay instrucciones; en cuanto hay alguna, deja de salir.
   - Se puede cerrar con una ✕ y no vuelve.
   - Es el sitio donde se mira al empezar.
2. **Primera del grupo *Agent*** en *Settings*, por delante de *Status*.
3. ***Customization*** en la columna de sesiones (diseño *Agent*). Ese enlace abre *Settings* en el grupo *Agent*, que ahora empieza por *Instructions*.
4. **La tarjeta de la IA** (fase 3). Cuando la persona dice «a partir de ahora…», la descubre sin buscarla.

A eso se suman la búsqueda de *Settings*, `/instructions` y la paleta, para quien ya la busca.

## Cómo se ve en cada sitio

### Settings › Agent › Instructions (la casa)

- **Título:** *Your instructions* · **subtítulo:** «Tell PiCode how you like to work. It keeps this in mind in every chat.»
- **Caja de texto grande** que crece con el contenido. El texto de ejemplo está apagado: *Reply in Spanish. Explain things simply. Ask before deleting files.* Se guarda sola al dejar de escribir (con la marca *Saved* de las demás filas).
- **Ideas en un clic:** tres o cuatro fichas (*Reply in my language*, *Keep answers short*, *Explain simply*, *Ask before deleting*). Cada ficha añade su frase al final de la caja.
- **Contador discreto:** «~120 tokens · sent with every message». Pasa a ámbar por encima de ~1.500 tokens con una frase cálida: es largo y cada mensaje lo lleva.
- **Bloque *This project*** (solo con una carpeta abierta):
  - Dice si la carpeta tiene instrucciones propias.
  - Botón *Edit project instructions*: abre `AGENTS.md` y lo crea si no existe.
  - Si encuentra un `.pi/APPEND_SYSTEM.md`, lo cuenta en palabras: «This project adds its own instructions too».
- **Al pie:**
  - *Open as file*, para quien prefiera el editor.
  - El interruptor *Suggest saving preferences* (fase 3).
  - Una línea que lo distingue de la memoria: «Memory keeps facts PiCode looks up when needed. Instructions apply to every chat.»
- **Búsqueda:** las `keywords` de la página llevan *instructions, custom instructions, system prompt, rules, preferences, personalize*.

### Settings › Chat and agent

Una fila *Your instructions* con el resumen de una línea («3 instructions» o «None yet») y un botón *Edit* que lleva a la página. No hay segunda caja de texto.

### En el chat

- **`/instructions`** abre la página. Sale en el menú `/` con su descripción.
- **Tarjeta *Save to your instructions?*** (fase 3), con el mismo mecanismo que la del permiso (`ask-permission.ts` → `ctx.ui.select` → tarjeta del chat):
  - Sale cuando la persona expresa una preferencia duradera («a partir de ahora…», «siempre…», «nunca…»).
  - Enseña la frase exacta que se añadirá, con *Save* y *Not now*, y admite escribir otra versión.
  - Con «olvida lo de…», la misma tarjeta enseña la línea que se quita.
  - Al guardar, una línea discreta: «Saved to your instructions · Edit».
  - Nunca sale en el primer mensaje por una petición puntual, ni dos veces por la misma preferencia en una conversación.

### Status › Context

Las instrucciones tienen su propia parte en el reparto del contexto (*Your instructions*, con su color y sus ~tokens), separada de las de pi y las del proyecto. Pulsarla abre la página.

### Paleta de comandos

*PiCode: Edit Your Instructions*.

### Sincronización en la nube

Una fila más en *Account › Cloud sync › Agent*: *Your instructions*.
- `APPEND_SYSTEM.md` se añade a los ficheros que viajan (`piProfileSync.ts`, `PI_PROFILE_ROOT_FILES`).
- Va en una parte nueva, `instructions`, dentro de `PI_PROFILE_PARTS`.
- No lleva secretos que limpiar.

### Importar

En la ventana *Import*, el origen pi gana la categoría *Your instructions* (`import-catalog.ts` + `IMPORT_CATEGORIES`).
- Si PiCode ya tiene instrucciones, ofrece **añadirlas al final**, no sustituirlas («lo tuyo gana»).
- Solo se ofrecen las líneas que PiCode aún no tiene; si no hay ninguna nueva, la categoría no sale.

### Primer arranque

No entra en el asistente: el asistente se queda corto. Se descubre por *What's New*, por la tarjeta del chat y por la búsqueda de Ajustes.

### What's New

Una página con demo: escribes una instrucción en una caja de ejemplo y ves cómo cambia la respuesta de muestra. Su botón abre la página real. Para todos, no Pro.

## Fases

| Fase | Qué entra | Cierra cuando |
|---|---|---|
| **F1 · La casa** | Comandos del conector para leer y escribir `APPEND_SYSTEM.md` del perfil y reiniciar la sesión. Página *Agent › Instructions*, debajo de *Status* (caja, fichas, contador, bloque de proyecto, *Open as file*, modo solo lectura con el pi del PATH). Fila-enlace en *Chat and agent*. `/instructions` y comando de paleta. Ficha del chat vacío. *Customization* abre en *Instructions*. Suma de lo personal y lo del proyecto en la sesión del chat. | Escribir «Reply in Spanish» en la página hace que el siguiente mensaje responda en español. Un `.pi/APPEND_SYSTEM.md` de proyecto se suma y no anula. La ficha del chat vacío sale sin instrucciones y desaparece al tenerlas. Prueba por cada regla. |
| **F2 · Viaja** | Parte de sincronización *Your instructions*. Categoría en *Import*. Parte en *Status › Context*. | Sube y baja con la nube; se importa del pi del PATH sin pisar lo que había. |
| **F3 · La IA propone** | Herramienta oculta `propose_instruction` con su tarjeta, la regla de cuándo proponer y el interruptor *Suggest saving preferences*. | «A partir de ahora respóndeme corto» enseña la tarjeta; *Save* escribe la línea; *Not now* no toca nada. |
| **F4 · Se cuenta** | Textos en los 13 idiomas (`build/l10n.mjs`). Página de *What's New*. ADR-054. Entrada en `AGENTS.md`. `docs/AJUSTES.md`, README y wiki. | `node build/l10n.mjs check` en verde; la ventana *What's New* enseña la página. |

## Riesgos y cómo se cubren

- **Instrucciones que rompen PiCode** («no uses herramientas»): son de la persona y se respetan. La página no valida contenido, solo avisa del tamaño.
- **Coste:** cada token viaja en cada mensaje. Lo cubren el contador y el aviso ámbar.
- **Choque con el proyecto:** cubierto por la decisión 3.
- **Edición a la vez desde fuera** (*Open as file* con la página abierta): la página vuelve a leer el fichero al recibir el foco.

## Registro

- **2026-12-05 · F1.**
  - **Conector:**
    - `extensions/picode/src/instructions.ts` (puro) e `instructions-ui.ts`, con los comandos `picode.instructions.state`, `.set`, `.openFile` y `.editProject`.
    - `agent.ts` pasa a pi `appendSystemPrompt` con los dos ficheros, el personal primero; con el pi del PATH no pasa nada.
    - `/instructions` en `chat-commands.ts`.
  - **Editor:**
    - La página `settings/picodeInstructionsPage.ts`, con su id `personalInstructions` en el grupo *Agent* (desde F4, debajo de *Status*), y el comando *PiCode: Edit Your Instructions*.
    - La fila *Your instructions* en *Chat and agent*.
    - *Customization* abre la página.
    - La ficha del chat vacío (`picodeInstructionsHint.ts` + `chatViewWelcomeController.ts`).
    - Lo puro va en `picodeInstructionsData.ts`.
  - **Pruebas:**
    - `test/instructions.test.ts`: 9, en rojo antes del código.
    - `chat-commands.test.ts`: +1, en rojo antes del código.
    - `browser/test/picodeInstructionsData.test.ts`: 5.
    - La suite del conector: 1.199 en verde y 0 fallos.
    - `tsc` del editor y del conector sin errores.
  - **En vivo con el pi del repositorio:** sin PiCode, pi solo ve «PROJECT RULE»; con PiCode, ve `["PERSONAL RULE", "PROJECT RULE"]`.
  - **Build portable (1.148.21), por CDP:**
    - La ficha sale en el chat vacío.
    - *PiCode: Edit Your Instructions* abre la página.
    - Dos ideas pulsadas se guardan en `data/pi-agent/APPEND_SYSTEM.md`.
  - **Arreglado tras verlo:**
    - *This project* salía vacío mientras cargaba; ahora enseña un skeleton.
    - Las ideas ya escritas siguen saliendo como botón; ahora se ocultan.
  - **Pendiente:** traducir los textos (F4).

- **2026-12-05 · F2.**
  - **Nube:** `APPEND_SYSTEM.md` viaja (`piProfileSync.ts`) en la parte nueva `instructions` (`piProfileContent.ts`), con su fila *Your instructions*, la primera de *Agents and chats* en *Account › Cloud sync*. Una versión anterior de PiCode que la reciba la guarda igual en el perfil (cae en la parte *agents*), y pi la lee.
  - **Importar:** categoría *Your instructions* del pi del ordenador (`import-catalog.ts`, `IMPORT_CATEGORIES`), en bloque. Solo cuenta y trae las líneas que PiCode no tiene, y las pone después de las tuyas (`mergeInstructions` en `instructions.ts`; se guarda con `writeInstructions`). También sale en la tarjeta *From your terminal agent* de *Settings › Import*.
  - **Status › Context:** pi pone lo añadido en la sección `<addendum>`; antes contaba como *Other instructions* y ahora es su propia fila, *Your instructions* (`context-breakdown.ts`), en cian. La fila abre la página con clic o Intro.
  - **Pruebas (en rojo antes del código):** `import-catalog.test.ts` +3, `context-breakdown.test.ts` +1, `piProfileContent.test.ts` +1 caso (comprobado aparte compilando `piProfileContent.ts`). Suite del conector: 1.203 en verde, 0 fallos. `tsc` del editor y del conector sin errores. ESLint no está instalado en el repositorio local: sin pasar.
  - **Sin build ni prueba en vivo** de esta fase.
  - **Pendiente:** traducir los textos nuevos (F4), con los del asistente (`impCatInstructions`, `impHintInstructions`), que de momento salen en inglés en todos los idiomas.

- **2026-12-05 · F3.**
  - **Conector:** herramienta oculta `propose_instruction` (`instruction-proposal.ts`, sin `vscode`), registrada junto a la del permiso en `agent.ts`.
    - Tarjeta *Save to your instructions? “…”* con *Save* / *Not now*; lo que la persona escriba se guarda en lugar de la línea propuesta.
    - Con `remove: true`, *Remove from your instructions? “…”* enseña la línea guardada tal cual y la quita.
    - No pregunta si la línea ya está guardada, si se quita una que no está, dos veces por lo mismo en una conversación, con el interruptor apagado o con el pi del ordenador. En esos casos pi sigue la preferencia en el chat sin escribir nada.
    - Tras guardar o quitar, una línea en el chat («Saved to your instructions: …») y el botón *Edit your instructions*. Lo que se descarta no deja rastro de más.
    - No reinicia la sesión a mitad de turno: el chat en curso ya lo sabe por la conversación y los chats nuevos lo cargan del fichero.
  - **Editor:** ajuste `picode.chat.suggestInstructions` (encendido de serie) con su interruptor *Suggest saving preferences* en la propia página *Instructions* (grupo *More*), su única casa.
  - **Pruebas:** `test/instruction-proposal.test.ts`, 11 (escritas antes del código, ejecutadas después). Suite del conector: 1.214 en verde, 0 fallos. `tsc` del editor y del conector sin errores.
  - **En vivo** con el pi del repositorio y `omni/deepseek/deepseek-v4-flash`, perfil temporal:
    - «From now on, always answer me in one short sentence…» → la tarjeta sale y *Save* escribe la línea (3 de 4 intentos; el cuarto no devolvió nada).
    - «Answer this one in one word…» → sin tarjeta.
    - El idioma de la línea varía (español o inglés) porque ese pi lleva los ajustes en español del dueño; se reforzó la regla («en el idioma del mensaje»). La persona siempre puede escribir su versión en la tarjeta.
  - **Sin build** de esta fase.

- **2026-12-05 · F4.**
  - ***What's New*:** página *Tell PiCode how you like to work* (`since: '3.1.18'`, gratis) con demo: se añaden ideas y se contesta la tarjeta *Save* / *Not now*; el botón *Write your instructions* abre la página.
  - **Idiomas:** 67 frases del editor, 10 del conector y 2 del asistente, en los 13 idiomas. `node build/l10n.mjs check` limpio. Traducidas por tres ayudantes en paralelo (por idiomas), revisadas al juntar.
    - Aviso al juntar: `merge` relee los trozos viejos de `.work/` y devolvía 31 frases a una versión antigua (las que decían «pi» en vez de PiCode). Se restauraron desde `HEAD`; cada idioma solo gana las líneas nuevas (`git diff --numstat`: 70 / 1, igual que `source.json`).
  - **Documentos:** ADR-054 en `DECISIONS.md`, sección y entrada en `AGENTS.md`, S17/T12 en `AJUSTES.md`, un párrafo en el README.
  - **Para la release:** la wiki de GitHub y la web (su *What's New*) se tocan al publicar, no antes.
  - **Pruebas:** suite del conector 1.214 en verde, `tsc` del editor limpio, ficheros del asistente sin errores de sintaxis.
  - **Sin build** con todo junto.

- **2026-12-05 · Build con todo (1.148.21) y corrección del dueño.**
  - «no pongas instrucciones por encima de estado ponlo debajo si quieres o en otro lado»: *Instructions* pasa a ir justo debajo de *Status* en el grupo *Agent* (`managementSections`). Comprobado en la build: *Estado, Instrucciones, Proveedores y modelos…*.
  - La build salió en español: la página, las ideas, el interruptor *Sugerir guardar preferencias* y la fila *Tus instrucciones* de *Sincronización en la nube* se ven traducidos.
  - *What's New* de la build marca 3.1.17, así que la página nueva (3.1.18) aún no sale: aparecerá cuando suba la versión en la release.
  - Ojo: la build portable tiene la sesión de la cuenta del dueño y la sincronización encendida, así que sube y baja con su nube como cualquier otro equipo.
  - La tarjeta *Save* / *Not now* no se probó dentro de la app (necesita un chat con modelo); sí en vivo con pi (F3).
