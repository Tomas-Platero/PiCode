# 🌐 Remote Mobile fuera de casa: relé con cifrado de extremo a extremo

> **Estado (2026-12-19):** el lado del PC está construido y probado contra un relé local; falta la
> app Android, desplegar el relé (cuenta de Cloudflare del dueño) y ver la pantalla. Decisión: ADR-059.
> El formato lo fija `PiCode-mobile/docs/RELAY-E2E.md`; este fichero cuenta lo que hace el PC y lo que
> PiCode añade por seguridad.

## 🎯 Qué hace

El móvil habla con PiCode desde cualquier red, sin abrir puertos ni Tailscale. **Es otro camino hasta el
mismo servidor**: los mensajes (`protocol.ts`), el emparejado, las carpetas permitidas y «revocar» no
cambian. Apagado de serie, con su propio interruptor en *Settings › Remote Mobile › Away from home*.

```
 móvil ──wss──▶ relé (Cloudflare) ◀──wss── PiCode (proceso picodeMobile, sale él)
           └──────── cifrado de extremo a extremo ────────┘
```

## 🔐 Cifrado

- **Clave `K`** (32 bytes) en el QR; AES‑256‑GCM, una clave por sentido, contador como nonce, la sala como dato autenticado. El relé no ve nada de lo de dentro: ni el código de emparejado ni el token.
- **v1 (la del formato compartido):** `H1.<nonce>` / `H2.<nonce>`; las claves salen de `K` y los dos nonces.
- **v2 (mejora de PiCode, opcional):** `H1.<nonce>.<clave efímera>` / `H2.<nonce>.<clave efímera>`; a `K` se suma un secreto X25519 nuevo en cada conexión (`info = picode-relay-v2`). Con v1, robar `K` abre lo pasado y lo futuro; con v2 **no abre lo pasado**. El PC acepta las dos mientras la app Android no tenga v2; con *Only phones with a new key each time* (`picode.mobile.relayRequireFreshKey`, apagado de serie) rechaza las que no traen clave nueva. Vectores: [`relay-test-vectors-v2.json`](relay-test-vectors-v2.json), hechos con un script aparte de `node:crypto`.
- **Mensajes grandes (mejora de PiCode):** el tope de 512 KiB por trama no deja abrir archivos de hasta 4 MB, así que un mensaje de más de 256 KiB viaja en trozos `~id.i.n.datos` (cortes de 192 000 bytes para que cada trozo quepa en 256 KiB; máx. 40; 4 abiertos a la vez; 10 MiB juntos; **en orden estricto**) que se juntan al otro lado. Cualquier fallo cierra la conexión.

## 🛡️ Seguridad añadida por PiCode

| Qué | Cómo |
| --- | --- |
| Intentos de emparejado | El límite va **por sala**, no por teléfono: por el relé todos tienen la misma dirección y un atacante abriría conexiones nuevas |
| Saludo | 10 s para completarlo; una segunda `H1`, una trama sin cifrar o un trozo mal formado cierran la conexión |
| Tramas | Orden estricto (repetida o saltada = cierra), tamaño máximo, texto base64url comprobado antes de descifrar |
| Claves en el PC | Sala, secreto del host y `K` se guardan **cifrados con el almacén seguro del sistema**; si no está disponible, el relé no arranca (nunca en claro) |
| Rotar | Apagar el interruptor olvida las tres cosas: al encender hay sala, secreto y clave nuevos y los móviles se emparejan otra vez |
| Registros | Nada de claves, secretos, códigos, tokens ni tramas |
| Reintentos | Espera creciente de 1 s a 60 s; si el relé dice que la sala es de otro secreto, no reintenta |
| Dirección del relé | Solo un nombre de host; sin `https://`, sin ruta; el puerto solo para un relé local de pruebas |

## 🖥️ Lo que ve la persona

*Settings › Remote Mobile › Away from home*: interruptor, dirección del relé (vacía hasta que se despliegue uno) y el estado (*Connected*, *Connecting…*, *Can't reach the relay*, *This address belongs to another computer*). *Pair a phone* enseña solo QR y código; con el relé encendido el QR lleva el relé, la sala y la clave, y no el certificado.

## 🗂️ Dónde está

| Pieza | Fichero |
| --- | --- |
| Cifrado, saludo y trozos | `src/vs/code/node/picodeMobile/relayCrypto.ts` |
| Cliente del relé y conexión virtual | `relayClient.ts` (el servidor lo recibe por `server.accept`) |
| Sala, secreto y clave | `relayIdentity.ts` + `electron-main/picodeMobile/picodeMobileController.ts` (almacén seguro) |
| Pruebas | `test/relayCrypto.test.ts` (vectores compartidos), `relayClient.test.ts`, `relayLive.test.ts` (contra el relé real con `PICODE_RELAY_LIVE_HOST=127.0.0.1:<puerto>`) |

## ❓ Pendiente

1. **Quién pone el relé.** Cuesta dinero. Recomendado: cada quien despliega el suyo gratis y PiCode ofrece uno alojado en Pro, tras medir el coste real. Es decisión del dueño.
2. **Android:** el cliente y, si se quiere, v2 y trozos (necesita X25519: Tink o BouncyCastle).
3. **Relé:** límite de tramas por segundo y tiempo máximo para la primera trama (propuesto a la otra sesión).
4. Ver la pantalla en una build y una página en *What's New* cuando haya app.
