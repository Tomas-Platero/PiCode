# 📌 Las piezas fijadas de Gentle AI: cómo se mantienen al día

Cómo llega una versión nueva de gentle-pi, gentle-engram, pi-intercom, pi-web-access o del motor de engram
desde que su autor la publica hasta el perfil de cada persona. La decisión está en
[ADR-035](DECISIONS.md); la frase del dueño y su traducción, en [`AGENTS.md`](../AGENTS.md).

> *"habría tener un sistema para poder actualizar gentle-ai aunque sea casi automatizado o full automatizado, ya que tenemos pinneado esto."*

## 🧭 La idea

Las cinco piezas van **fijadas a versión exacta**: quien instala PiCode recibe justo las versiones
con las que se probó, y su perfil nunca se mueve solo a una que nadie miró. Fijado no quiere decir
congelado: un bot propone cada versión nueva, y la mayoría entra sin que nadie tenga que hacer nada.
Y la versión fijada es un **mínimo**: desde la app se puede ir por delante cuando se quiera (abajo).

| Pieza | Dónde está fijada | Qué es |
| --- | --- | --- |
| 🤖 `pi` | `build/distribution/runtime.json` | el agente que va dentro del editor |
| 🧠 `gentle-pi` | `extensions/picode/src/product-packages.ts` | el método, los agentes, las skills y la revisión |
| 🗂️ `gentle-engram` | `extensions/picode/src/product-packages.ts` | el lado de pi de la memoria |
| 💬 `pi-intercom` | `extensions/picode/src/product-packages.ts` | que las sesiones de pi se hablen |
| 🌐 `pi-web-access` | `extensions/picode/src/product-packages.ts` | que los agentes busquen y lean en internet |
| 🗄️ motor de engram | `build/distribution/engram.json` | el programa de la memoria (`engram.exe`) |

Pi también entra en el sistema del bot, pero sus subidas **siempre** esperan una revisión escrita a mano
(`build/pins.mjs` lo marca para revisión); el resto puede pasar sola si es segura. Detalle en [ADR-035](DECISIONS.md), adenda 2.

## 🛤️ El recorrido, en tres momentos

```mermaid
flowchart LR
  A[El autor publica] -->|24 h como mínimo| B{El bot la mira}
  B -->|segura y pruebas en verde| C[Se fusiona sola en master]
  B -->|a revisar| D[PR abierto con el motivo]
  D -->|el dueño la aprueba| C
  D -->|el dueño cierra el PR| X[Esa versión se salta]
  C --> E[Sale en la siguiente release]
  E -->|Hotfix: 6 h · resto: 120 h| F[El editor la ofrece]
  F --> G[La persona actualiza PiCode y su perfil recibe el pin nuevo]
```

### 1️⃣ El bot la da por buena (en el repositorio)

Una vez al día (`.github/workflows/pins.yml`, 06:17 UTC), para cada pieza:

1. Busca la versión **estable** más nueva que lleve **al menos 24 horas** publicada. Una versión
   rota o comprometida suele retirarse en unas horas.
2. En npm, **nunca por encima de la etiqueta `latest`**. Lo que el autor publica como `candidate` o
   `next` todavía no lo ha dado por terminado (el 2026-10-29, gentle-engram 0.5.1 estaba así y no se
   cogió).
3. Compara los dos paquetes publicados y decide si es **segura** o **a revisar** (tabla de abajo).
4. Mueve el pin (y los tests que nombran la versión; con pi, también `package.json` y su
   lockfile; con gentle-pi, también el programa de Gentle AI que pide, leído del propio paquete y
   comprobado contra sum.golang.org), instala lo que las pruebas cargan (`build/test-deps.mjs`) y pasa las pruebas del
   conector.
5. **Prueba de humo de verdad:** instala los pins en un perfil temporal, arranca el motor de memoria,
   carga las extensiones con el cargador real de pi y ejercita el proveedor NaN sin credenciales
   (`build/smoke-pins.mjs`). Solo si también pasa, registra la combinación como probada en
   `updates/stable/tested-packages.json` (`build/tested-pins.mjs`).
6. Abre un PR contra `master` en su propia rama, `bot/pin-<pieza>`:
   - **segura y pruebas en verde** → se fusiona sola;
   - **cualquier otra cosa** → se queda abierto, con el motivo escrito en la descripción.

**Lo que se sube a mano también se apunta.** Cuando un pin cambia en `master`, y cada día antes de mirar
si hay algo nuevo, el trabajo `current` de `pins.yml` pasa las mismas pruebas a las versiones fijadas y,
si van bien, las añade a la lista. Sin ese punto de partida, la app no tendría con qué comparar.

Hasta aquí **no le ha llegado a nadie**: solo ha cambiado el código.

### 2️⃣ Sale en una release (el dueño)

Lo fusionado viaja con la siguiente release del canal, como cualquier otro cambio. El bot no
publica releases. Una subida de los paquetes de pi cabe en un **Hotfix** (es código del conector);
la del motor de engram, no: va siempre en una **Release** completa ([HOTFIX.md](HOTFIX.md)).

### 3️⃣ El editor la ofrece a cada persona

Publicada la release, el editor no la ofrece al momento ([HOTFIX.md](HOTFIX.md)):

| Etiqueta de la release | Se ofrece a las |
| --- | --- |
| **Hotfix** (p. ej. gentle-pi 4.5.0 → 4.5.1) | 6 h |
| **Minor update** o **Release** (el motor de engram siempre) | 120 h (5 días) |

Cuando la persona actualiza PiCode, el editor pone en su perfil **la versión exacta nueva** antes de
que pi cargue nada (al abrir el chat, en el asistente de primer arranque, al cambiar de modelo…), y
la instala si falta. Si una importación o una edición a mano había dejado otra versión, se corrige.
Si la persona ya tenía una **más nueva** (la actualizó desde la app), se queda con la suya.

**Tiempo mínimo** por este camino desde que el autor publica hasta que alguien la recibe: unas
**30 horas** en un arreglo pequeño (24 h + 6 h), más lo que tarde en salir la release. Quien no quiera
esperar tiene el atajo de abajo.

## ⚡ El atajo: actualizar desde la app

> *"quiero que se pueda actualizar todo desde la app, desde pi, engram, gentle, etc."*

La versión que fija PiCode es **el mínimo, no el techo** (ADR-035, adenda 1), pero desde la adenda 2 la
app **solo ofrece versiones probadas**: la más alta de `updates/stable/tested-packages.json` que el bot
publicó tras la prueba de humo. Nada de lo último de npm a ciegas. Sin lista publicada, no se ofrece
nada nuevo.

| Dónde | Qué |
| --- | --- |
| **Status → Updates** y el aviso de la barra de estado | pi, sus paquetes, gentle-pi, gentle-engram, pi-intercom, pi-web-access y el motor de memoria, cada uno con su versión actual → la probada más nueva. Un solo **Update** lo hace todo |
| **Página de paquetes** | **Update** en la fila de cada paquete, también los de Gentle |
| **Vista Memory** | *Update memory engine*, como siempre |

Lo que pasa al pulsar:

- **Paquetes de Gentle:** la versión probada se escribe en el perfil y se instala. Antes se guarda la
  anterior dentro del perfil; si la instalación falla, o después el agente no arranca o la primera
  respuesta falla por una extensión que no carga, PiCode vuelve solo a la anterior y lo dice
  («We went back to the previous version…»). Desde entonces el editor la respeta: solo una PiCode con un
  mínimo más alto la sube.
- **Motor de memoria:** se baja a `~/.picode/memory`, comprobado contra las sumas de su release, y arranca
  la próxima vez que se abre PiCode. Antes de actualizarlo se guarda una copia en el perfil; si la
  instalación o el arranque falla, PiCode intenta recuperar la versión anterior. Cuando una PiCode trae
  un motor más nuevo que ese, se usa el de PiCode.
- **pi:** se actualiza dentro de la instalación; la siguiente actualización de PiCode pone el suyo y, si
  había uno más nuevo, *Updates* lo vuelve a ofrecer. Antes de actualizarlo se guarda una copia en el
  perfil para poder recuperar la versión anterior si falla la instalación o el arranque.

Las copias se conservan hasta que la primera respuesta confirma la actualización. Si una restauración
se interrumpe, PiCode intenta retomarla al arrancar; las ventanas coordinan las actualizaciones y la
recuperación para no modificar los mismos archivos a la vez.

Por este atajo **no hay espera de release**, pero sí pasa por la prueba del bot: es una versión que ya se
instaló, arrancó y cargó sus extensiones con el cargador real. Lo asumido: puede traer funciones que el
editor todavía no enseña (y una extensión solo de terminal carga hasta que el bot la filtre), pero sus
arreglos llegan igual.

**gentle-pi y su programa van juntos.** Cada gentle-pi pide una versión exacta del programa de Gentle AI
(la revisión de código), que viaja dentro de PiCode y no con el paquete. Por eso la app solo ofrece un
gentle-pi suelto si pide el programa que esa PiCode ya lleva; si pide otro, llega con la siguiente release.

La lista útil es `tested`. `combinations` es la que leen las PiCode 3.1.26 a 4.0.3 y se queda vacía a
propósito: esas versiones no miran qué programa pide gentle-pi y podrían quedarse sin revisión.

## 🔎 Segura o a revisar

Una versión es **segura** cuando no se cumple ninguna de estas. Si se cumple alguna, espera revisión
y el PR lo dice:

| Motivo | Por qué para |
| --- | --- |
| Salto mayor (`4.x` → `5.0`), o de menor en un `0.x` (`0.18` → `0.19`) | el propio autor avisa de que puede romper |
| Una extensión nueva que pi cargaría | código nuevo; si es solo de terminal hay que filtrarla (pasó en gentle-pi 4.4.0 con `gentle-music`, `gentle-voice` y `gentle-design`) |
| Cambia el manifiesto de pi del paquete | carga otras carpetas |
| Cambia un script de instalación (`postinstall`…) | se ejecuta en cada instalación |
| Dependencias nuevas | código de terceros que no estaba |
| Su rango de pi ya no incluye el pi que lleva el producto | no funcionaría con nuestro pi |
| gentle-pi cambia `lib/gentle-ai-binary.ts` | PiCode adapta ese fichero y solo si lo conoce: la revisión se quedaría apagada |
| **Es el motor de engram** | su almacén, `~/.engram`, es compartido con otros agentes y un motor nuevo puede migrarlo. Siempre espera |

Del motor de engram, además, se descargan los dos zip de Windows y se comprueban contra el
`checksums.txt` de su release antes de escribir sus SHA-256. El campo `note` de `engram.json` lo
reescribe una persona al aprobarlo.

## 👤 Qué hace el dueño

| Quiero… | Hago |
| --- | --- |
| aceptar una que espera revisión | revisar el PR (y, si trae una extensión de terminal, añadirla al filtro de `product-packages.ts`) y fusionarlo |
| **decir «esta no»** | cerrar el PR sin fusionar: el bot no vuelve a proponer esa versión, sí la siguiente |
| que salga ya a la gente | sacar la release del canal como siempre |
| lanzarlo sin esperar al día siguiente | *Actions → Pins → Run workflow* |

Una versión más nueva que llega mientras un PR espera **refresca el mismo PR**; no se acumulan.

## 🧰 A mano

```bash
node build/pins.mjs check
```

Qué hay nuevo para cada pieza (`--min-age 0` para ver también lo publicado hace menos de 24 h).

```bash
node build/pins.mjs audit gentle-pi 4.3.0 4.4.0
```

Qué cambia entre dos versiones, sin escribir nada.

```bash
node build/pins.mjs bump gentle-pi
```

Mueve el pin en el árbol y dice si es segura. Las reglas tienen sus pruebas en
`build/pins.test.mjs`.

```bash
node build/tested-pins.mjs check
```

Si las versiones fijadas ahora están en la lista. La prueba de humo completa, en un perfil temporal, es
`pwsh build/pin-smoke.ps1`; con ella y las pruebas del conector en verde, `node build/tested-pins.mjs record`
las apunta.

## ⚠️ Límites

- El flujo programado **solo corre cuando `pins.yml` está en `master`** (GitHub solo programa los
  flujos de la rama por defecto). Hasta entonces, a mano.
- La comparación **lee** el paquete, no lo ejecuta: una extensión que ya existía y cambia por dentro
  pasa como segura si lo demás encaja. Eso lo cubre ahora la **prueba de humo** (`build/smoke-pins.mjs`),
  que instala los pins en un perfil temporal, arranca el motor y carga las extensiones con el cargador
  real; sin ella, una combinación no se publica como probada.
- Un PR abierto con el token del flujo no arranca CI; por eso las pruebas del conector se pasan
  dentro del propio flujo antes de fusionar.
