# 🚀 Releases

Cómo viaja un cambio desde que se escribe hasta que le llega a todo el mundo. Las reglas de cada
pieza viven en su sitio: la decisión en [ADR-048](DECISIONS.md), el workflow en [`CI.md`](CI.md),
los feeds en [`DISTRIBUTION.md`](DISTRIBUTION.md) y [`updates/README.md`](../updates/README.md).

## 🗺️ El viaje de un vistazo

```mermaid
flowchart LR
    dev["💻 Trabajo nuevo<br/>(rama + PR)"]
    local["🧪 Build local<br/>PiCode portable"]
    ok{"¿Todo bien?"}
    rel["🏷️ tag vX.Y.Z<br/>en master"]
    out["📦 release + feed<br/>updates/stable/"]
    dev --> local --> ok
    ok -- no --> dev
    ok -- sí --> rel --> out
```

1. El trabajo entra por **pull request** (ninguna rama acepta push directo salvo Admin).
2. Se prueba en una **build local**: `npm run build` saca PiCode portable, con sus datos dentro de
   su carpeta, así que no toca los del PiCode instalado.
3. Cuando el dueño lo da por bueno, un PR de release sube las dos versiones de `product.json` y,
   tras el merge en `master`, el tag:

   ```bash
   git tag v2.5.0 && git push origin v2.5.0
   ```

4. El workflow **Release** hace el resto.

Las que traen solo novedades de pi o Gentle AI las publica el [agente diario](AGENTE-DIARIO.md), con sus frenos.

## 🔢 Las dos versiones de `product.json`

Hay que mover **las dos** en cada release, o el pipeline se para:

| Campo | Qué es | Regla |
| --- | --- | --- |
| `picodeVersion` | El nombre de la release (`2.5.0`). Lo que ve el usuario. | Debe ser **mayor** que el de la última release. El tag es `v<picodeVersion>`. |
| `version` | El número del editor (`1.148.0`). Lo que compara el updater. | Debe ser **mayor** que el que tiene el feed. Si no crece, nadie recibe la actualización. |

## 🩹 Cómo le llega a cada persona

Cada release es una versión completa; además, si no toca el motor, las dependencias, pi ni la
identidad del producto, el pipeline publica un **zip pequeño** con solo lo que cambió respecto a la
release anterior, lo prueba (build vieja + zip = build nueva) y lo anuncia en el feed junto a la
etiqueta **Hotfix**, **Minor update** o **Release**. Quien está en la versión anterior (portable) baja
el pequeño; los demás, el completo. Todo el detalle, en [`HOTFIX.md`](HOTFIX.md).

## 🛡️ Lo que el pipeline vigila solo

| Guardia | Si falla |
| --- | --- |
| El tag coincide con `v<picodeVersion>` | Se para: re-tag o corrige `product.json` |
| `picodeVersion` es más nueva que la última release | Se para: sube `picodeVersion` |
| `version` es más nueva que la del feed | Se para: sube `version` |
| El generador del feed acepta la versión (nunca `--force`) | Se para |
| El feed queda en vivo en `master` | Se reintenta 10 veces; si no, falla el run |
| El zip pequeño: firmado, equivalente a la build nueva | No se publica; la release sale entera |

Y además, en cada release:

- 🗑️ **Una sola release en GitHub**: la anterior se borra (con su tag) *después* de publicar la
  nueva, así nunca se queda vacío.
- 📝 **Notas de release**: la descripción ([`build/release-notes/stable.md`](../build/release-notes/)),
  encima un resumen agrupado por tipo de cambio con iconos y debajo el changelog de GitHub.
- 📦 **Solo pack portable** en local; el instalador, solo si se pide.

## ⏳ Cuándo le llega al usuario

El updater espera `update.minReleaseAge` (**120 h** por defecto) desde la publicación antes de
ofrecer la versión: una release puede tardar **hasta 5 días** en llegar. Es a propósito; nunca se
toca la fecha del feed para acelerarlo.

## ✅ Lista rápida de una release

- [ ] Probado en una build local.
- [ ] `picodeVersion` y `version` subidas en `product.json`.
- [ ] PR fusionado en `master`.
- [ ] Tag `v<picodeVersion>` empujado.
- [ ] Run de **Release** en verde y resumen revisado (versión, SHA-256, feed en vivo).
- [ ] En GitHub solo queda esa release.

## 🌉 Quien venía de beta o experimental

Esos canales ya no publican nada: el pipeline para si `picodeVersion` lleva sufijo (`3.1.0-beta`).
Su última versión, el puente, pasa a esa gente a estable sola. El detalle, en [`UN-CANAL.md`](UN-CANAL.md).
