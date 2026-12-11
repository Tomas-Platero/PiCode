# 🗂️ Artifacts

Todo lo que pi crea en las sesiones (documentos, páginas, imágenes, PDF, hojas, presentaciones), en una página con tarjetas, y con Pro un enlace para compartir cada archivo. Decisión: ADR-050.

## Qué ve el dueño

- **Dónde:** en *Agent*, la fila *Artifacts* de la columna de sesiones; la página ocupa el sitio del chat y Esc (o abrir una sesión) lo devuelve. En *Editor*, *PiCode: Show Artifacts* la abre como pestaña.
- **Pestañas:** *All*, *This session* (la del chat abierto) y *Shared*. Buscador por nombre o por sesión, y filtros por tipo.
- **Fuera, las notas de trabajo de pi (3.1.6):** lo que pi escribe para organizarse dentro de la carpeta de la sesión, en `odd/`, `openspec/` o una carpeta oculta (`.atl`, `.pi`…), no sale como tarjeta. Fuera de esa carpeta se juzga por el tipo de archivo, porque el perfil guarda ahí las imágenes generadas.
- **Tarjeta:** miniatura (la imagen, las primeras líneas de un documento o de una página, o su emoji), nombre, sesión, cuándo y tamaño. Clic: abre en su visor. Menú: *Open*, *Go to session*, *Show in folder*, *Copy path*, *Share link…* / *Copy link* / *Stop sharing*.
- **Compartir de un clic** (3.1.1): al pasar el ratón, junto al menú, un botón de enlace: *Share link* si aún no está compartida, *Copy link* si ya lo está. Mientras sube, la tarjeta dice *Creating link…* y no se puede compartir dos veces; al terminar, el aviso dice que el enlace está listo y copiado.
- **Visores, todo dentro de PiCode (4.0):** imagen → el visor de PiCode; HTML → el navegador integrado; Markdown → la vista previa; txt → el editor; PDF, vídeo (mp4, webm) y audio (mp3, wav, ogg) → los visores del editor; CSV, Excel y Word → una pestaña propia, con tablas y formato sencillo y el enlace *Open in another app*. PowerPoint sigue en el programa del equipo.
- **Qué lee la vista de Excel y Word:** `office-preview.ts` abre el zip y su XML sin dependencias nuevas. Excel: hojas, texto, números, fechas y porcentajes (hasta 1.000 filas y 60 columnas). Word: títulos, negrita, cursiva, listas, tablas e imágenes. Hasta 20 MB. La pestaña no ejecuta código y todo el texto del archivo se escapa.

## Cómo se arma la lista

`extensions/picode/src/artifacts.ts` lee los transcritos de pi de la ventana (los mismos que la lista de sesiones) y empareja cada llamada con su respuesta:

| Herramienta | Cuenta como artefacto |
| --- | --- |
| `write` | el `path` que escribió, si sigue en disco |
| `read`, `ls`, `grep`, `find`, `glob` | nunca (solo miran) |
| cualquier otra (`bash`, generadores de imágenes, MCP) | ficheros con extensión de artefacto que nombra su llamada o su respuesta y que cambiaron después de la llamada |

Extensiones: png, jpg, gif, webp, svg, html, md, txt, docx, pdf, csv, xlsx, pptx, mp4, webm, mp3, wav, ogg. Un mismo fichero hecho en dos sesiones sale una vez, con la más reciente. Comando: `picode.artifacts.list`. La página vuelve a preguntar cada 5 s mientras se ve y solo repinta si algo cambió.

## Compartir

- `POST /api/v1/share` (Pro): cuerpo = los bytes, `X-File-Name` = el nombre. Tope 4 MB y 200 enlaces por cuenta.
- `GET /api/v1/share` (los míos), `DELETE /api/v1/share/:id` (solo el dueño; lo demás es 404).
- Público: `GET /api/v1/share/:id` (datos) y `GET /api/v1/share/:id/raw` (los bytes, con sandbox). `?download=1` descarga.
- Firestore: `shares/{id}` y `shares/{id}/chunks/{n}` (≤ 900 KB cada uno). Las reglas niegan todo a los clientes.
- Página pública: `PiCode-Website`, `src/app/s/[id]/page.tsx`. Política de privacidad actualizada.
- La página pública (3.1.1): *Download* delante (grande en el móvil), *Copy link*, *Share* en el móvil y *Open original*; las imágenes a pantalla completa (Esc cierra); el Markdown con formato (`src/lib/markdown-blocks.ts`, que nunca deja pasar HTML); la fecha en la zona horaria de quien lo abre; y al pegar el enlace en un chat sale el nombre y, si es una imagen, la imagen.

## Pendiente

- Ficheros que pi crea sin nombrarlos en ninguna parte (no salen).
