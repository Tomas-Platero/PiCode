# 🌐 Remote Mobile away from home: OpenTunnel tunnel

> **Status (2026-12-19):** the PC opens the tunnel, pairs and serves the local WebSocket through it (tested
> on this PC: SDK → WSS with public TLS → local WebSocket and portable build). The Android app already requests and
> connects with `picode://pair?tunnel=…` (`PiCode-mobile` 40d8d3d, Gradle tests green). Decision:
> ADR-061 (replaces ADR-059).

## 🎯 What it does

The phone talks to PiCode from any network, without opening ports, without Tailscale and without deploying any
server of our own. **It is another path to the same server**: messages (`protocol.ts`), pairing,
allowed folders and "revoke" do not change. It starts and stops with *Remote Mobile*: a single
switch, no setting or separate step; the person does not choose a network or an away-from-home switch and
the network address is chosen automatically.

```
phone ──wss (normal TLS)──▶ OpenTunnel (routes only) ──▶ tunnel client in PiCode ──ws──▶ local listener (127.0.0.1)
                                                        (terminates TLS on this PC)
```

- The `@opentunnel/client` SDK (MIT, Node ≥ 22; runs inside the bridge child process, `child.ts`)
  reserves a random name `<id>.opentunnel.xyz` and opens an outbound connection to OpenTunnel. The tunnel
  client terminates TLS **on this PC** with a public certificate (ZeroSSL); the service only sees
  encrypted traffic and routes it. No account or deployment is needed.
- The bridge also starts a **listener without TLS on 127.0.0.1** (ephemeral port) that the tunnel
  forwards to; it shares `AuthService`, sessions and everything else with the normal server.
- **Pairing:** once the tunnel is ready, the QR is `picode://pair?tunnel=<hostname>&code=<código>`. The app
  connects to `wss://<hostname>/` (port 443) with the system certificate store, without a pinned
  fingerprint and without its own encryption. While the tunnel is preparing (the first ~15-20 s, or without internet), the
  QR uses the local address `picode://pair?host&port&code&fp` with its pinned fingerprint, so pairing
  at home works right away.
- **Automatic network address:** the person no longer chooses an interface. `chooseAddress` uses the real local
  address first (`192.168.x.x`, then `10.x.x.x`, then the rest, and virtual
  WSL/Hyper-V/Docker cards last) and, if there is no other, this computer. A manually chosen address is respected
  while it exists; if it disappears when changing network, the best available one is used automatically.
- The tunnel identity (address, token and private key) is stored by the SDK under
  `<datos de usuario>/mobile/opentunnel/default/`, outside the pi profile that travels to the cloud. It is
  kept between starts (same address); there is no need to pair again.

## 🛡️ Security and limits

| What | How |
| --- | --- |
| Access | Same one-time code and per-device token; "Revoke" cuts it off immediately. The tunnel only changes the path, not the authentication |
| TLS | Terminates on the PC with a public certificate; the private key does not leave this machine. The app trusts the system CA for that random name |
| Name | The subdomain is random and does not appear in public records, but it is **not authentication**: anyone with the name reaches the bridge and needs a code and token |
| Where it is shown | The public address is not shown in Settings or on the page; it only travels inside the QR when pairing |
| Failed attempts | Since everything arrives from 127.0.0.1, the pairing attempt limit is **one for the whole tunnel** (5 failures in a minute block that minute). Pending: separate with `PROXY protocol` |
| App encryption | In this mode there is no extra app encryption (unlike the previous relay): it runs over public TLS. Direct pairing keeps its pinned fingerprint |
| Status | Starts and stops with *Remote Mobile*, no setting of its own or row on the page; if it fails, it retries on its own and in the meantime the QR uses the local address |
| Service | `opentunnel.xyz` is a third-party public service (the one OpenCode uses); there is no SLA. The SDK supports its own server with `OPENTUNNEL_API` |

## 🖥️ What the person sees

*Settings › Remote Mobile*: the *Let my phone connect* switch, *Status*, *Port*, the folders and the
paired phones. The tunnel starts on its own with that switch and is not shown on the page: neither a
setting of its own nor the public address (the URL only travels inside the QR when pairing). *Pair a phone*
shows the tunnel QR when ready; if it is still preparing, the local address one.

## 🗂️ Where it is

| Piece | File |
| --- | --- |
| SDK, states and tunnel opening | `src/vs/code/node/picodeMobile/tunnel.ts` |
| Configuration, pairing and supervision | `settings.ts`, `child.ts`, `childProtocol.ts`, `pairingUri.ts`, `supervisor.ts` |
| Settings and interface | `electron-main/picodeMobile/picodeMobileController.ts`, `workbench/contrib/picode/...` |
| Tests | `test/tunnel.test.ts` (states and lifecycle), `test/child.test.ts` (pairing through the local listener), `test/supervisor.test.ts`; real manual test: SDK → WSS → local WebSocket |

## ❓ Pending

1. `PROXY protocol` to separate real addresses in the attempt limit and in per-phone activity.
2. Try it on a real phone over 5G or from another wifi (the phone and PC already support it; the test
   away from home is missing).
3. If someday the tunnel needs to be turned off without turning off Remote Mobile, add a hidden JSON setting,
   never on the page and without showing the public address.
