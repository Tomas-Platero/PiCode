# 🗂️ Artifacts

Todo lo que pi crea en las sesiones (documentos, páginas, imágenes, PDF, hojas, presentaciones), en una página con tarjetas, y con Pro un enlace para compartir cada archivo. Decisión: ADR-050.

## Qué ve el dueño

- **Dónde:** en *Agent*, la fila *Artifacts* de la columna de sesiones; la página ocupa el sitio del chat y Esc (o abrir una sesión) lo devuelve. En *Editor*, *PiCode: Show Artifacts* la abre como pestaña.
- **Pestañas:** *All*, *This session* (la del chat abierto) y *Shared*. Buscador por nombre o por sesión, y filtros por tipo.
- **Tarjeta:** miniatura (la imagen, las primeras líneas de un documento o de una página, o su emoji), nombre, sesión, cuándo y tamaño. Clic: abre en su visor. Menú: *Open*, *Go to session*, *Show in folder*, *Copy path*, *Share link…* / *Copy link* / *Stop sharing*.
- **Visores:** imagen → el visor de PiCode; HTML → el navegador integrado; Markdown → la vista previa; txt y csv → el editor; PDF, docx, xlsx y pptx → el programa del equipo.

## Cómo se arma la lista

`extensions/picode/src/artifacts.ts` lee los transcritos de pi de la ventana (los mismos que la lista de sesiones) y empareja cada llamada con su respuesta:

| Herramienta | Cuenta como artefacto |
| --- | --- |
| `write` | el `path` que escribió, si sigue en disco |
| `read`, `ls`, `grep`, `find`, `glob` | nunca (solo miran) |
| cualquier otra (`bash`, generadores de imágenes, MCP) | ficheros con extensión de artefacto que nombra su llamada o su respuesta y que cambiaron después de la llamada |

Extensiones: png, jpg, gif, webp, svg, html, md, txt, docx, pdf, csv, xlsx, pptx. Un mismo fichero hecho en dos sesiones sale una vez, con la más reciente. Comando: `picode.artifacts.list`. La página vuelve a preguntar cada 5 s mientras se ve y solo repinta si algo cambió.

## Compartir

- `POST /api/v1/share` (Pro): cuerpo = los bytes, `X-File-Name` = el nombre. Tope 4 MB y 200 enlaces por cuenta.
- `GET /api/v1/share` (los míos), `DELETE /api/v1/share/:id` (solo el dueño; lo demás es 404).
- Público: `GET /api/v1/share/:id` (datos) y `GET /api/v1/share/:id/raw` (los bytes, con sandbox). `?download=1` descarga.
- Firestore: `shares/{id}` y `shares/{id}/chunks/{n}` (≤ 900 KB cada uno). Las reglas niegan todo a los clientes.
- Página pública: `PiCode-Website`, `src/app/s/[id]/page.tsx`. Política de privacidad actualizada.

## Pendiente

- Markdown con formato en la página pública.
- Ficheros que pi crea sin nombrarlos en ninguna parte (no salen).
