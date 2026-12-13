# 🧾 Qué se hizo con cada versión del motor

Una fila por versión que entró de pi, Gentle AI y la memoria, para que nada nuevo se pierda sin que conste. La
escribe el agente diario ([`AGENTE-DIARIO.md`](AGENTE-DIARIO.md)); `node build/auto-release.mjs status` avisa de
las que faltan. Las más nuevas, arriba.

✅ ya funciona · 🧩 integrada · 🖥️ solo terminal · ⏳ pendiente

| Pieza | Versión | Fecha | Qué trae y qué se hizo |
| --- | --- | --- | --- |
| pi | 1.10.0 | 2026-12-13 | ✅ GPT-6.3 Astra, los niveles de razonamiento de llama.cpp, los MCP lentos ya solo frenan lo que los usa, y arreglos (modelo correcto tras cambiarlo, `AGENTS.md` sin repetir, Qwen). 🖥️ Pintado más rápido de conversaciones largas y sin la presentación de Radius: son de la pantalla del terminal. Nada que adaptar: ni PiCode ni sus paquetes usan `reachesTools`, y el aviso de caché de PiCode es propio |
| pi | 1.9.1 | 2026-12-11 | Punto de partida. 🧩 Google AI Ultra entre las suscripciones y dos partes nuevas en *Contexto* |
| gentle-pi | 5.3.0 | 2026-12-12 | Punto de partida. 🧩 Trabajo en segundo plano encendido de serie |
| gentle-ai | 5.3.0 | 2026-12-12 | Punto de partida |
| gentle-engram | 0.8.0 | 2026-11-14 | Punto de partida |
| pi-intercom | 0.19.0 | 2026-11-28 | Punto de partida. ✅ Los mensajes entre sesiones confirman que han llegado |
| pi-web-access | 0.48.0 | 2026-12-12 | Punto de partida |
| engram | 3.7.2 | 2026-11-14 | Punto de partida |

## ⏳ Pendiente

Nada todavía.
