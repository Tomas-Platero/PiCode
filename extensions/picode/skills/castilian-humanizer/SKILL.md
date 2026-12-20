---
name: castilian-humanizer
description: "Use when humanizing or auditing Spanish prose, AI patterns."
license: MIT
version: 1.0.0
author: Tomas + Hermes
tags: [humanize, spanish, castellano, ai-detection, writing]
metadata:
  author: Tomas + Hermes
  version: "1.0.0"
  hermes:
    tags: [humanize, spanish, castellano, ai-detection, writing]
    related_skills: [redaccion-tecnica, skill-style-guide]
---

# Castilian Humanizer

## Activation Contract

Carga INMEDIATA al detectar: humaniza, humanizar, suena a IA, texto de IA, detecta IA, ¿es de IA?, revisa este texto, reescribe este texto (en español/castellano).

## Hard Rules

1. **DOS modos.** "humaniza/reescribe" → reescritura. "detecta/revisa/¿es de IA?" → auditoría sin reescribir. Si no queda claro, pregunta UNA vez y para.
2. **Datos intocables.** Cifras, nombres, citas, enlaces y conclusiones pasan idénticos al resultado. NUNCA inventes datos nuevos.
3. **Solo acusas con ACUMULACIÓN.** Menos de 3 coincidencias → "sin señales claras". NUNCA acuses por una sola palabra.
4. **PROHIBIDO usar la raya (—) como señal.** En español es puntuación normal (diálogos, incisos).
5. **Restos de chat** («¡Claro! Aquí tienes», «¿Quieres que lo amplíe?», placeholders) se eliminan SIEMPRE en modo reescritura.
6. **Sin leer references/palabras-delatan.md NO hay acción.** Cárgalo antes de cualquier modo. patrones-estructurales.md solo si el texto supera 300 palabras.

## Decision Gates

| Usuario pide | Acción |
|---|---|
| "humaniza este texto" | Modo reescritura → palabras-delatan.md → reescribir → reportar cambios |
| "humaniza en mi voz" + muestra | Muestra SOLO para estilo; los hechos salen del borrador |
| "¿suena a IA?" / "detecta" | Modo auditoría → contar coincidencias → veredicto con umbral |
| "solo quita lo de IA" | Edición mínima: sin tocar estructura ni voz |
| Texto en otro idioma | Rechazar: esta skill es solo castellano |

## Execution Steps

1. Identifica el modo y lee references/palabras-delatan.md.
2. (Auditoría) Cuenta coincidencias léxicas y estructurales por 10.000 palabras equivalentes.
3. (Reescritura) Elimina muletillas y cierres genéricos, rompe la uniformidad de longitud oracional, varía conectores y orden sintáctico, añade voz (primera persona, duda) solo si el género lo permite.
4. Verifica: cifras, nombres y citas intactos; ningún «en resumen» añadido.
5. Reporta según Output Contract.

## Output Contract

- **Auditoría:** veredicto (señales claras / indicios / sin señales) + lista de coincidencias con cita textual de cada una.
- **Reescritura:** texto final + tabla breve (≤5 filas) de patrones corregidos.
- NUNCA afirmes "esto ES de IA": di "presenta señales típicas de texto generado".

## References

- references/palabras-delatan.md — lista léxica con ratios medidos
- references/patrones-estructurales.md — rasgos estructurales y umbral de veredicto
- references/fuentes.md — estudios, método y límites
