# 🧩 Extensiones: la tienda de PiCode

Una página para descubrir, instalar y actualizar extensiones de VS Code, con el mismo estilo que [Artefactos](ARTEFACTOS.md). Decisión: ADR-057.

## Qué ve el dueño

- **Dónde, en *Agent*:** la fila *Extensions* de la columna de sesiones, debajo de *Customization*. La página ocupa el sitio del chat y Esc (o abrir una sesión) lo devuelve.
- **Dónde, en *Editor*:** el icono *Extensions* de la barra de la izquierda abre la página como pestaña. La barra suma también un icono *Artifacts*, que solo existe en este diseño.
- **Comando:** *PiCode: Show Extensions*.
- **Pestañas:** *Discover*, *Installed* y *Updates* (con su número). Buscador y categorías en las tres.
- **Discover:** *Popular*, *Themes*, *Programming languages* y *AI*, con *See all*. Al buscar o elegir categoría sale una sola lista, con orden (más instaladas, mejor valoradas, recientes, nombre) y *Show more*. Si hay versiones nuevas, un aviso arriba con *Update all*.
- **Tarjeta:** icono, nombre, quién la publica (con marca si está verificado), descripción, instalaciones, valoración y un solo botón: *Install*, *Update*, *Restart to finish* o *Installed*. Clic: la ficha de la extensión. Menú: *Details*, *Turn off* / *Turn on*, *Uninstall*, *Copy extension ID*.
- **Menú de la página:** buscar actualizaciones, instalar desde un archivo (VSIX) y abrir la vista clásica.

## Cómo se arma

`picodeExtensions.ts` es solo una pantalla sobre los servicios de extensiones del editor (`IExtensionsWorkbenchService`): instalar, preguntar si se confía en quien publica, dependencias y actualizaciones funcionan igual que en la vista clásica. Los datos vienen de Open VSX, la galería que declara `product.json`. Las consultas y cuentas van aparte en `picodeExtensionsData.ts`, con pruebas.

Las extensiones que vienen con PiCode no se listan en *Installed*: son parte del editor.

El icono de la barra usa `workbench/common/picodeActivityPages.ts`: la barra pregunta si ese icono abre una página en vez de su vista. Solo pasa en el diseño *Editor*.

## La vista clásica sigue

Ctrl+Shift+X, la pestaña de la barra derecha en *Agent* y *Open the classic Extensions view* abren la vista de VS Code, con lo que la tienda no repite: recomendaciones, filtros `@…` y plugins de agente.

## Qué se miró antes

VS Code y Open VSX (tarjeta con instalaciones, valoración y editor verificado), JetBrains (pestañas *Marketplace* / *Installed* y *Update all*), Raycast (tienda por categorías, una acción por fila) y la página *Plugins* de Claude que envió el dueño.
