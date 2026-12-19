# 🌐 Remote Mobile fuera de casa: túnel con OpenTunnel

> **Estado (2026-12-19):** el PC abre el túnel, empareja y sirve el WebSocket local a través de él (probado
> en este PC: SDK → WSS con TLS público → WebSocket local y build portable). La app Android ya pide y
> conecta con `picode://pair?tunnel=…` (`PiCode-mobile` 40d8d3d, pruebas de Gradle en verde). Decisión:
> ADR-061 (sustituye a ADR-059).

## 🎯 Qué hace

El móvil habla con PiCode desde cualquier red, sin abrir puertos, sin Tailscale y sin desplegar ningún
servidor propio. **Es otro camino hasta el mismo servidor**: los mensajes (`protocol.ts`), el emparejado,
las carpetas permitidas y «revocar» no cambian. Se enciende a la vez que *Remote Mobile*: la persona no
elige entre red local, Tailscale o fuera de casa (`picode.mobile.tunnelEnabled` es `true` por defecto, y
la dirección de red se elige sola).

```
móvil ──wss (TLS normal)──▶ OpenTunnel (solo enruta) ──▶ cliente del túnel en PiCode ──ws──▶ escucha local (127.0.0.1)
                                                        (termina TLS en este PC)
```

- El SDK `@opentunnel/client` (MIT, Node ≥ 22; corre dentro del proceso hijo del puente, `child.ts`)
  reserva un nombre aleatorio `<id>.opentunnel.xyz` y abre una salida hasta OpenTunnel. El cliente del
  túnel termina TLS **en este PC** con un certificado público (ZeroSSL); el servicio solo ve tráfico
  cifrado y lo enruta. No hace falta cuenta ni desplegar nada.
- El puente levanta además una escucha **sin TLS en 127.0.0.1** (puerto efímero) a la que el túnel
  reenvía; comparte `AuthService`, sesiones y todo lo demás con el servidor normal.
- **Emparejado:** con el túnel listo, el QR es `picode://pair?tunnel=<hostname>&code=<código>`. La app
  conecta a `wss://<hostname>/` (puerto 443) con el almacén de certificados del sistema, sin huella
  fijada y sin cifrado propio. Mientras el túnel se prepara (los primeros ~15-20 s, o sin internet), el
  QR usa la dirección local `picode://pair?host&port&code&fp` con su huella fijada, así que emparejar
  en casa funciona al momento.
- **Dirección de red automática:** la persona ya no elige interfaz. `chooseAddress` usa la dirección
  local real primero (`192.168.x.x`, luego `10.x.x.x`, luego el resto, y las tarjetas virtuales
  WSL/Hyper-V/Docker al final), después Tailscale y, si no hay otra, este equipo. Una dirección elegida
  a mano se respeta mientras exista; si desaparece al cambiar de red, se usa sola la mejor disponible.
- La identidad del túnel (dirección, token y clave privada) la guarda el SDK bajo
  `<datos de usuario>/mobile/opentunnel/default/`, fuera del perfil de pi que viaja en la nube. Se
  conserva entre arranques (misma dirección); no hay que emparejar de nuevo.

## 🛡️ Seguridad y límites

| Qué | Cómo |
| --- | --- |
| Acceso | Mismo código de un solo uso y token por dispositivo; «Revocar» corta al momento. El túnel solo cambia el camino, no la autenticación |
| TLS | Termina en el PC con un certificado público; la clave privada no sale de este equipo. La app confía en la CA del sistema para ese nombre aleatorio |
| Nombre | El subdominio es aleatorio y no aparece en registros públicos, pero **no es autenticación**: cualquiera con el nombre llega al puente y necesita código y token |
| Intentos fallidos | Al llegar todo desde 127.0.0.1, el límite de intentos de emparejado es **uno para todo el túnel** (5 fallos en un minuto bloquean ese minuto). Pendiente: separar con `PROXY protocol` |
| Cifrado de la app | En este modo no hay cifrado extra de la app (a diferencia del relé anterior): va sobre TLS público. El emparejado directo mantiene su huella fijada |
| Estado | Va encendido por defecto con *Remote Mobile* (se puede apagar con `picode.mobile.tunnelEnabled` en los ajustes JSON); un fallo deja el puente local funcionando y se ve en la página (*Preparing your address…*, *Ready · host*, *Can't reach the tunnel service. Trying again…*, *Couldn't prepare the away-from-home address.*) |
| Servicio | `opentunnel.xyz` es un servicio público de terceros (el que usa OpenCode); no hay SLA. El SDK admite un servidor propio con `OPENTUNNEL_API` |

## 🖥️ Lo que ve la persona

*Settings › Remote Mobile*: el interruptor *Let my phone connect*, *Status*, *Port*, las carpetas,
*Away from home* con la fila *Tunnel* y su estado (cuando está listo enseña la dirección pública) y los
teléfonos emparejados. Ya no hay desplegable de dirección de red ni interruptor de fuera de casa: todo
va encendido y automático. *Pair a phone* muestra el QR del túnel cuando está listo; si aún se prepara,
el de la dirección local.

## 🗂️ Dónde está

| Pieza | Fichero |
| --- | --- |
| SDK, estados y apertura del túnel | `src/vs/code/node/picodeMobile/tunnel.ts` |
| Configuración, emparejado y vigilancia | `settings.ts`, `child.ts`, `childProtocol.ts`, `pairingUri.ts`, `supervisor.ts` |
| Ajustes e interfaz | `electron-main/picodeMobile/picodeMobileController.ts`, `workbench/contrib/picode/...` |
| Pruebas | `test/tunnel.test.ts` (estados y ciclo), `test/child.test.ts` (emparejado por el escucha local), `test/supervisor.test.ts`; prueba real manual: SDK → WSS → WebSocket local |

## ❓ Pendiente

1. `PROXY protocol` para separar direcciones reales en el límite de intentos y en la actividad por
   teléfono.
2. Probarlo en un móvil real desde 5G o desde otra wifi (el móvil y el PC ya lo soportan; falta la
   prueba fuera de casa).
3. Decidir si algún día hace falta volver a mostrar el interruptor de fuera de casa o el desplegable de
   dirección: hoy todo es automático y esos ajustes quedan solo en los ajustes JSON.
