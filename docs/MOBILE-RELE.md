# 🌐 Remote Mobile fuera de casa: relé con cifrado de extremo a extremo

> **Estado: diseño, sin construir (2026-12-19).** Nace de la revisión del móvil
> («revisa el repo que esté todo metido»): el relé de Cloudflare existe en `PiCode-mobile/relay`, pero
> PiCode no lo usa y ninguna de las dos partes cifra de extremo a extremo. Decisión: ADR-059.

## 🎯 Qué se quiere

Que el móvil hable con PiCode **desde cualquier red** (datos móviles, el wifi de otro sitio) sin abrir
puertos ni montar Tailscale, con estas reglas:

- **Apagado de serie**, como todo Remote Mobile. Un interruptor propio: *Reach your phone away from home*.
- **El relé no puede leer nada.** Si lo comprometen o lo cambias de dueño, solo ve que hay una
  conversación, no su contenido.
- **Nada de lo de hoy cambia**: mismos mensajes (`protocol.ts`), mismo emparejado con QR y código,
  mismas carpetas permitidas, mismo «revocar». El relé es **otro camino hasta el mismo servidor**.
- Sigue valiendo la red local y Tailscale; el relé no los sustituye.

## 🧩 Piezas

```
 móvil ──wss──▶ relé (Cloudflare) ◀──wss── PiCode (proceso picodeMobile, sale él)
           └──────── canal cifrado extremo a extremo ────────┘
```

| Pieza | Qué hace | Dónde vive |
| --- | --- | --- |
| **Relé** | Une al PC y a sus móviles en una «sala» y reenvía tramas opacas. Ya existe (`envelope.ts`, `worker.ts`) | `PiCode-mobile/relay` |
| **Cliente del relé (PC)** | Se conecta él al relé como «host», cifra y descifra, y entrega cada móvil al servidor de siempre como si fuera un `ws` más | `src/vs/code/node/picodeMobile/` (nuevo: `relayTransport.ts`, `relayChannel.ts`) |
| **Cliente del relé (móvil)** | Lo mismo en la app: conecta a la sala, cifra y descifra | `PiCode-mobile/android` |

El servidor (`server.ts`) trata cada móvil por relé con una **conexión virtual** que imita lo poco que
usa de `ws` (`send`, `close`, `readyState`, eventos `message` y `close`). Así `handle()`, el límite de
intentos, las carpetas y las sesiones no se tocan.

## 🔐 Cifrado

**Patrón:** Noise `NK`, hecho a mano con primitivas probadas: X25519, HKDF‑SHA256 y ChaCha20‑Poly1305.
`N`: el móvil no tiene clave fija (su identidad es su token de dispositivo, como hoy). `K`: el móvil
**ya conoce la clave pública del PC**, porque viaja en el QR.

1. **QR (por fuera del relé, lo escanea la persona):** `picode://pair?relay=<url>&room=<id>&hpk=<clave pública del PC>&code=<código de un solo uso>`. Sustituye a `host`, `port` y `fp`: no hace falta fijar un certificado, porque a quien se autentica es a la clave `hpk`, no al servidor TLS.
2. **Cada conexión:** el móvil crea una clave efímera, hace Diffie‑Hellman con `hpk` y manda la primera trama; el PC responde con la suya. De ahí salen dos claves de sesión (una por sentido) con HKDF, atando al saludo el `room`, el `client` y la versión del protocolo.
3. **Después:** cada trama es `contador(8 bytes) || cifrado`, con el contador como nonce. Una trama repetida o fuera de orden se rechaza. Cada conexión nueva usa claves nuevas (**secreto hacia delante**: robar la clave del PC mañana no abre lo de ayer).
4. **Dentro del canal viaja lo de siempre:** `hello`, `pair` (con el código), `auth` (dispositivo y token), y todo lo demás. **El código y el token nunca los ve el relé.**

Por qué no una clave compartida en el QR y ya: sería más corto, pero una sola clave robada abriría
todo el pasado y el futuro de esa sala. El coste de NK es una ida y vuelta más al conectar.

**Quién implementa qué:** el PC usa `node:crypto` (`x25519`, `hkdfSync`, `chacha20-poly1305`), sin
dependencias nuevas. Android (minSdk 26) no trae X25519 de serie en sus versiones antiguas: hará falta una librería
(Tink o BouncyCastle). **Se decide con una prueba corta** que compruebe que el móvil y Node sacan las
mismas claves con los mismos vectores de prueba, y esos vectores se guardan como pruebas en las dos
partes. Si no coinciden, no se sigue.

## 📦 Tramas y tamaños

- El relé acepta 1 MiB por trama; un archivo abierto en el móvil puede ser de hasta 4 MB (más el base64) y `server.ts` admite 8 MiB. **Dentro del canal se trocea**: cada mensaje se parte en trozos de 256 KB con indicador de «hay más» y se reensambla al otro lado (con tope de 8 MiB y de trozos pendientes, para que nadie llene la memoria).
- Las tramas del relé van como texto: el cifrado se codifica en base64url.

## 🔑 La sala y quién puede entrar

- **Sala:** 128 bits al azar que genera PiCode la primera vez que se enciende. Solo va en el QR.
- **Reclamar la sala:** el primer PC que entra fija un secreto de host (≥ 32 caracteres, guardado en el almacén seguro del sistema); el relé guarda solo su hash. Nadie más puede hacerse pasar por el host de esa sala.
- **Entrar como móvil exige saber la sala**, y aun así solo habla con el servidor tras completar el saludo cifrado con `hpk`. Un tercero que adivinara la sala vería solo basura.
- **Rotar:** *Revoke all* y apagar el interruptor generan sala y clave nuevas; los móviles emparejados por relé tienen que escanear otra vez.

## 🛡️ Amenazas y respuesta

| Amenaza | Qué pasa | Defensa |
| --- | --- | --- |
| El relé o su dueño espía | Ve sala, direcciones IP de quien conecta, tamaños y horas. No ve contenido | Cifrado NK; se dice en la pantalla |
| Alguien adivina el código de emparejado | Los intentos llegan con la IP del relé, y el límite actual va por IP | El límite pasa a ir **por sala**; tras 5 fallos el código se quema y hay que pedir otro |
| Un móvil repite tramas viejas | | Contador por sentido; si no es el siguiente, se cierra |
| Inundar la sala | El relé ya limita a 8 móviles | Límite de tramas por segundo en el relé y cierre de quien lo pase |
| PC apagado | El móvil recibe «host offline» | La app lo dice con palabras y reintenta |
| Se pierde el PC o el móvil | | *Revoke* ya funciona igual; apagar el relé rota sala y clave |

## 🖥️ Lo que verá la persona (todo en inglés, con las reglas de `ESCRIBIR.md`)

- **Settings › Remote Mobile:** interruptor *Reach your phone away from home* (apagado), dirección del relé y estado (*Connected*, *Connecting…*, *Relay unreachable*). Una frase honesta debajo: el relé no puede leer tus chats, pero sí ve cuándo te conectas.
- **Pair a Phone…** enseña un único QR; el móvil dice por dónde está conectado (*At home* / *Away*).
- **Barra de estado:** el icono cuenta los móviles igual, vengan por donde vengan.

## ❓ Decisiones que son del dueño

1. **Quién pone el relé.** Cuesta dinero y es un servicio en la nube. Opciones: (a) **PiCode lo aloja y entra en Pro**, como la sincronización; (b) **cada quien despliega el suyo gratis** (una URL en los ajustes) y PiCode no lo aloja; (c) ambas. *Recomendado: (c)*: el programa sigue siendo gratis y completo, y el servicio alojado es lo que se vende. El coste real del relé (peticiones y tiempo de las salas en Cloudflare) **no está medido**: hay que medirlo antes de fijar el precio.
2. **Cuenta y dominio de Cloudflare** donde se despliega (la persona que despliega es quien lo paga).
3. **Librería de cifrado en Android** (Tink o BouncyCastle), tras la prueba de vectores.

## 🗺️ Trabajo, en cortes que se pueden revisar

| # | Corte | Dónde | Listo cuando |
| --- | --- | --- | --- |
| 1 | Especificación del saludo y vectores de prueba | `PiCode-mobile/docs`, copia en `picodeMobile/test` | Node y Android sacan las mismas claves con los mismos vectores |
| 2 | `relayChannel.ts`: saludo, contadores, troceado | PiCode | Pruebas de ida y vuelta, repetición, orden, trozos y tamaño máximo |
| 3 | `relayTransport.ts` y conexión virtual en `server.ts` | PiCode | Un móvil de prueba habla por un relé local (`wrangler dev`) con las mismas pruebas del servidor de hoy |
| 4 | Ajustes, estado, QR nuevo y textos en 13 idiomas | PiCode | Se ve en pantalla: encender, emparejar, revocar, apagar |
| 5 | Cliente en Android | `PiCode-mobile` | Se empareja y chatea desde otra red |
| 6 | Relé: límite de tramas y límite de intentos por sala; despliegue | `PiCode-mobile/relay` | Prueba de carga corta y un despliegue real |
| 7 | What's New, README y documentación | PiCode | Tras la decisión 1 |

El corte 1 va primero: si Android no puede igualar los vectores, el diseño cambia antes de escribir nada más.
