# updates/experimental/ — El feed de las instalaciones experimental

**Los documentos que lee el actualizador de una instalación PiCode Experimental.** Su última versión es el puente que instala PiCode y se lleva los datos ([`docs/UN-CANAL.md`](../../docs/UN-CANAL.md)). El servidor de actualizaciones lo sirve desde `master`.

| Ruta | Qué hace |
| --- | --- |
| `win32/x64/user/latest.json` | La última build para el canal. |
| `win32/x64/archive/latest.json` | La versión archivada del propio canal. |
| `whats-new.json` | El resumen «What changed» de las releases que el canal ya borró, para que la ventana What's New enseñe también las versiones que alguien se saltó. |

📖 Cómo se genera: [`updates/README.md`](../README.md) y [`docs/DISTRIBUTION.md`](../../docs/DISTRIBUTION.md).

**Cuándo se toca:** nunca a mano. Lo escribe `build/release.mjs update-feed` desde el pipeline de release (`--force` no se pasa jamás: si el generador se niega, la release se detiene).
