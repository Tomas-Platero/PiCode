# 🧾 Qué se hizo con cada versión del motor

Una fila por versión que entró de pi, Gentle AI y la memoria, para que nada nuevo se pierda sin que conste. La
escribe el agente diario ([`AGENTE-DIARIO.md`](AGENTE-DIARIO.md)); `node build/auto-release.mjs status` avisa de
las que faltan. Las más nuevas, arriba.

✅ ya funciona · 🧩 integrada · 🖥️ solo terminal · ⏳ pendiente

| Pieza | Versión | Fecha | Qué trae y qué se hizo |
| --- | --- | --- | --- |
| engram | 3.8.0 | 2026-12-19 | ✅ La memoria responde y arranca mejor en Windows, deja de esperar peticiones abandonadas, avisa cuando dos proyectos comparten nombre y trae muchos arreglos. 🖥️ El perfil opcional de seis herramientas, la instalación solo MCP y lo de Claude Code, Codex, OpenCode y la nube de engram son de otros programas: PiCode se queda con el juego completo de herramientas |
| gentle-engram | 0.9.0 | 2026-12-19 | ✅ Acompaña a engram 3.8.0: conserva los errores del servidor sin repetir un guardado, recupera el estado tras repararse sola y el diagnóstico completo tiene más margen. Sin comandos nuevos ni nada que adaptar |
| pi-web-access | 0.49.0 | 2026-12-19 | ✅ Vuelve la búsqueda con Gemini, lee PDF del equipo, DeepSeek usa la sesión ya iniciada, DuckDuckGo no falla al primer intento, las claves ya no se ven en la línea de órdenes y ocupa menos. Quita catorce buscadores que revendían Google o Bing: quien tuviera uno escrito en su configuración verá un error con cómo recuperarlo (PiCode no ofrece ninguno). 🖥️ Buscadores y lectores propios y el modo sin modelos se escriben a mano en un archivo |
| gentle-pi | 5.4.0 | 2026-12-16 | ✅ Probar cambios de un perfil solo en una sesión, modelos nuevos de NaN (GLM 5.4, Claude Haiku, Sonnet y Opus 5.5), Fast mode para GPT-6.3 Astra, y un perfil ya no se pisa entre sesiones. 🖥️ Contestar diálogos y dar permiso de revisión desde Gentle Desktop, `/gentle:review-session-permission` y el guion de inventario de Windows: son del terminal o de programas fuera del editor. Sube con Gentle AI 5.3.1 |
| gentle-ai | 5.3.1 | 2026-12-16 | ✅ La revisión comprueba mejor las citas de líneas y respeta la rama configurada, y `sync` quita avisos duplicados. 🖥️ Lo de las actualizaciones de Windows y el arranque de Shell es del instalador y del terminal |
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
