# build/release-notes/ — 📝 El texto de cada canal

**La descripción que va encima del changelog en cada página de release.** El resumen agrupado por tipo de cambio (novedades, arreglos, rendimiento…) lo genera `build/release.mjs release-notes` a partir de los commits; este fichero es su voz, que va justo encima.

| Fichero | Canal | Se usa cuando |
| --- | --- | --- |
| `stable.md` | 🟢 stable | Sale una versión (`vX.Y.Z`). |

📖 Cómo se insertan y el resto de reglas de release: [`docs/CI.md`](../../docs/CI.md).

**Cuándo se toca:** solo si cambia lo que queremos contar en cada release.
