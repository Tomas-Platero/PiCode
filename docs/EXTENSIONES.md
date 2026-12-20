# 🧩 Extensions: PiCode's store

A page to discover, install and update VS Code extensions, in the same style as [Artifacts](ARTEFACTOS.md). Decision: ADR-057.

## What the owner sees

- **Where, in *Agent*:** the *Extensions* row in the sessions column, below *Customization*. The page takes the chat's place and Esc (or opening a session) brings it back.
- **Where, in *Editor*:** the *Extensions* icon in the left bar opens the page as a tab. The bar also gains an *Artifacts* icon, which only exists in this layout.
- **Command:** *PiCode: Show Extensions*.
- **Tabs:** *Discover*, *Installed* and *Updates* (with its number). Search and categories in all three.
- **Discover:** *Popular*, *Themes*, *Programming languages* and *AI*, with *See all*. When searching or choosing a category, one list appears, with sorting (most installed, highest rated, recent, name) and *Show more*. If there are new versions, a notice at the top with *Update all*.
- **Card:** icon, name, who publishes it (with a mark if verified), description, installs, rating and a single button: *Install*, *Update*, *Restart to finish* or *Installed*. Click: the extension's details. Menu: *Details*, *Turn off* / *Turn on*, *Uninstall*, *Copy extension ID*.
- **Page menu:** check for updates, install from a file (VSIX) and open the classic view.

## How it is built

`picodeExtensions.ts` is just a screen over the editor's extension services (`IExtensionsWorkbenchService`): installing, asking whether the publisher is trusted, dependencies and updates work the same as in the classic view. The data comes from Open VSX, the gallery declared in `product.json`. Queries and counts live separately in `picodeExtensionsData.ts`, with tests.

Extensions that come with PiCode are not listed in *Installed*: they are part of the editor.

The bar icon uses `workbench/common/picodeActivityPages.ts`: the bar asks whether that icon opens a page instead of its view. That only happens in the *Editor* layout.

## The classic view stays

Ctrl+Shift+X, the right bar tab in *Agent* and *Open the classic Extensions view* open VS Code's view, with what the store does not repeat: recommendations, `@…` filters and agent plugins.

## What was looked at beforehand

VS Code and Open VSX (card with installs, rating and verified publisher), JetBrains (*Marketplace* / *Installed* tabs and *Update all*), Raycast (store by categories, one action per row) and Claude's *Plugins* page that the owner sent.
