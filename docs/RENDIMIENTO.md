# ⚡ Rendimiento

Qué se ha mejorado, cómo se mide y qué queda pendiente. Se compara siempre con números.

## 📏 Cómo medir

El comando `picode.perf.report` (no sale en la paleta; se lanza desde las herramientas de desarrollo con
`executeCommand`) abre una tabla con lo que lleva hecho esta ventana: cuántas veces, media, el más lento y el último.

| Fila | Qué mide |
| --- | --- |
| `activation` | El arranque del conector, hasta devolver el control al editor |
| `status: MCPs` | La lectura ligera de MCPs de la columna *Status* |
| `status: lines changed` | El recuento de líneas cambiadas (lanza git) |
| `status: full reading` | La lectura completa del estado que usan las páginas de ajustes |
| `sessions: listing` | La lista de sesiones |
| `memory: reading` | Una lectura completa del panel de memoria |

## ✅ Hecho (2026-11-05)

**Columna *Status*:**

- Ya no pide el estado completo cada 4 s (tres procesos de git por carpeta, versión de pi, consumo): pide solo los MCPs.
- Las líneas cambiadas se recuentan cuando cambian archivos de la carpeta, con una red de seguridad de 60 s, y solo si hay algo que enseñar.
- Con la ventana en segundo plano refresca cada 30 s en vez de cada 4 s, y al volver el foco refresca al momento.
- Cada lectura espera a la anterior del mismo tipo, y una lenta no retiene a las demás.
- Solo se repinta si cambió algo de lo que enseña; así no parpadea ni pierde el *hover*.
- Las órdenes de memoria no esperan al resto de lecturas.

**Panel de memoria:**

- La lista de un proyecto no se vuelve a descargar en cada redibujado.
- En *Agent* hay *Show N more* y la lista desplegada sigue a los contadores.
- La búsqueda pide 20 filas por proyecto, el máximo del motor, y marca `20+` cuando llega a ese techo.
- Una búsqueda sin resultados lo dice.
- El estado de la búsqueda ya no se pierde si falla el motor ni reaparece si se borró durante una lectura.
- La comprobación de versión del motor no retrasa los contadores.
- Una carpeta con un nombre distinto al de su repositorio encuentra sus memorias.
- **Filtros** (*Filter memories…*, en el árbol y en la columna *Status*): tipo, ámbito y fecha (7 o 30 días). Se aplican a las listas y a la búsqueda. El motor solo filtra por ámbito y, en la búsqueda, por tipo; el resto se filtra en el editor, así que con un filtro puesto se leen hasta 500 memorias por proyecto. Con un filtro, *Show more* se limita a lo ya leído.

**Resto:**

- El contador de consumo (`picodeUsageStatus`) ya no lee cada 15 s con la ventana en segundo plano; al volver el foco lee al momento.
- La búsqueda en conversaciones anteriores lee los ficheros sin bloquear y cede el turno entre uno y otro, así que el chat no se queda parado mientras busca.
- La lista de sesiones describe cada transcrito leyendo solo sus dos extremos (64 KB cada uno) si es largo, y guarda su caché entre arranques en el almacenamiento del editor (`sessions-listing.json`). Solo vuelve a leer lo que cambió. Si un extremo corta una respuesta, lee el fichero entero, como antes.

## ✅ Hecho (2026-11-21)

- **pi se preparaba hasta tres veces al abrir la ventana** y cada vez cargaba todas las extensiones de todos los paquetes en el único hilo del conector (20–30 s de editor congelado en el registro de la 2.4.4). Ahora: la lista de modelos se sirve de la guardada y no la relee hasta que el primer chat ha creado sus servicios (`refreshSubscriptionModels`, `liveChatServices`); el menú `/` se sirve de la última lista descubierta con la misma clave (`readSavedCommands`); solo el primer mensaje prepara pi.
- **La versión del motor de memoria** se preguntaba con una llamada síncrona de hasta 10 s en cada búsqueda de actualizaciones; ahora es asíncrona y se recuerda mientras el binario no cambie (`probeEngineVersionAsync`).
- Sin medir en la app todavía: se publicó directamente (2.4.5-experimental).

## ✅ Hecho (2026-12-17)

**El agente se prepara antes del primer mensaje** (`agent-warmup.ts`). Antes, con la lista de modelos ya guardada, pi no se cargaba hasta que se escribía. Ahora, 2 s después de abrir la ventana, carga pi y las extensiones del perfil, sin crear sesión: no arranca nada, no conecta nada y no escribe conversaciones. Un mensaje que llega mientras tanto espera a esa carga; uno que llega antes la sustituye.

Medido fuera del editor (PiCode.exe como Node, copia del perfil sin credenciales, MCP ni modelos), hasta antes de llamar al modelo:

| Primer mensaje | Sin preparar | Preparado |
| --- | --- | --- |
| En caliente | ~5,6 s | ~1,8 s |

- **La sesión del chat nuevo se prepara al abrirlo** (`prepareSession`): con sus extensiones ya arrancadas, el primer mensaje no espera los ~1,4 s de `session_start` (medidos: engram ~0,7 s, gentle-ai ~0,5 s, el resto ~0,25 s). Solo un chat nuevo sin usar a la vez; no se preparan las conversaciones guardadas, las tareas de otras apps, los chats con worktree pendiente ni los que piden nombre.
- Coste: un chat abierto y no usado sale en pi-intercom y engram lo registra como sesión.
- El coste: cargar pi ocupa el único hilo del conector, así que la ventana puede dar un tirón al abrir (unos 3,5 s en caliente; en frío se vio hasta ~47 s).
- **Medido en la build local (2026-12-17)**, desde que se pulsa Intro hasta que el mensaje queda escrito hacia el modelo: 0,5–0,7 s con la sesión ya preparada; ~1,2 s en el primer chat de la ventana; ~3,1 s enviando nada más abrir el chat. Preparar pi al abrir la ventana tardó 9,6 s (build recién compilada) y cada sesión 1,2–2,2 s.

## 🔜 Pendiente

| Qué | Por qué | Esfuerzo |
| --- | --- | --- |
| Medir en la app, con `picode.perf.report`, antes y después de todo lo anterior | Nada de esto está medido en la app | Pequeño |
| Precarga de pi fuera del proceso del editor | **Probado y descartado por ahora (2026-11-05):** con los ficheros ya en caché, importar pi sigue costando ~1,2 s en el propio proceso, porque es ejecutar sus módulos, no leerlos. Solo ayudaría en un arranque en frío, que no se pudo reproducir, y duplicaría la CPU. Volver a medirlo en frío antes de intentarlo | Grande |
| Empaquetar el SDK de pi en un solo fichero, o ejecutarlo en otro proceso | **Medido y descartado por ahora (2026-11-05):** el import cuesta ~1,2 s repartidos entre miles de ficheros, sin ninguna dependencia que pase de 33 ms; la caché de compilación de Node lo empeora (~2,3 s). Solo el empaquetado lo reduciría, y obliga a que los paquetes que se instalan usen la misma copia de pi. El motor de memoria arranca en ~0,7 s y no es el cuello | Grande |
| Que el motor filtre por tipo y fecha | Hoy se filtra en el editor tras leer hasta 500 filas; es una petición al motor, no al editor | Fuera de PiCode |
