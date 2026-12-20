# Patrones estructurales de texto de IA en castellano

De los estudios ROBOT-TALK, AuTexTification y análisis prácticos (ver fuentes.md).

## Rítmicos y sintácticos

1. **Longitud oracional uniforme** (casi todas las oraciones entre 15 y 25 palabras). Es el rasgo estilométrico más discriminativo en español (F1=0,89 en ROBOT-TALK).
2. **Orden SVO canónico casi constante.** Los humanos varían el orden (complementos adelantados, hipérbaton).
3. **Repetición léxica.** La IA repite palabras y secuencias; los humanos usan sinónimos y pronominalización.
4. **Adjetivos y adverbios únicos en exceso; pronombres únicos en defecto.**
5. **Aperturas de párrafo formulaicas.**

## Discursivos

6. **Conectores escasos y repetitivos** («además», «asimismo», «por otro lado»); ~45% más de conectores en IA que en humanos.
7. **Ausencia de opinión, duda y primera persona.** Todo equilibrado, sin aristas.
8. **Generalidades sin un solo dato comprobable.**
9. **Regla de tres** («X, Y y Z») donde no aporta; señal más fuerte en contextos formales breves.
10. **Estructura de esquema rígido:** párrafos de manual, secciones «Retos», «Conclusiones», «Perspectivas de futuro» con fórmula «A pesar de sus logros, X afronta retos…».

## Puntuación y formato

11. **Puntuación pobre:** casi solo punto y coma; sin paréntesis, dos puntos, comillas, punto y coma.
12. **Formato de chat pegado:** títulos con #, negrita al inicio de cada viñeta, emojis como viñetas, tablas innecesarias.
13. **Restos de conversación:** «¡Claro! Aquí tienes…», «¿Quieres que lo amplíe?», «[Nombre]», placeholders sin sustituir. Señal casi definitiva cuando aparece.

## Umbral de veredicto (modo auditoría)

- 3–4 coincidencias léxicas + 1–2 estructurales → **indicios claros**.
- Solo 1–2 → **sin señales fiables**; no acusar.
- Restos de chat → señal casi definitiva por sí sola.

## Sesgo conocido

Los detectores automáticos marcan como IA más del 61% de ensayos reales de hablantes que escriben en una segunda lengua (estudio de Stanford). En texto formal y académico humano abundan las mismas fórmulas. Nunca usar una sola métrica como prueba.
