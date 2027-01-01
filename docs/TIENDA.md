# 🛍️ The Store

One page to find, install, update and remove everything PiCode can use: apps, skills, pieces for the agent, editor extensions and themes. Decisions: ADR-071 (one store for everything) and ADR-057 (the extensions page it grew from).

## What the owner sees

- **Where, in *Agent*:** the *Store* row in the left menu. The page takes the chat's place and Esc (or opening a session) brings it back.
- **Where, in *Editor*:** the extensions icon in the left bar opens the page as a tab.
- **Command:** *PiCode: Show Store*, Ctrl+Shift+X, *View › Extensions* or *Store* in *Settings*. VS Code's own list only opens from the page's ⋯ menu.
- **Before something nobody has reviewed:** a window of PiCode's own with the piece's picture, who makes it and what it will be able to do (`picodeStoreQuestion.ts`).
- **Not in any store?** ⋯ › *Add for the agent from a link* installs a package from its repository, after the same question.
- **Header:** the same one as the other pages, with the robot placing a piece and how many are installed. It hides inside a pack or a piece, which have their own banner.
- **Discover:** five large slides that only move when the person moves them, six things to do (*Run a website*, *Work with documents*…), three packs and a short shelf per kind.
- **Search:** one box for every kind at once. The chips below narrow it to one kind.
- **A piece's page:** what it does, *Try asking* (writes the example in a new chat and never sends it), what it can do on the computer, who publishes it and its badge.
- **Packs:** several pieces that go well together. Each one has its checkbox, what is already there is marked, and every piece can be removed on its own later.
- **Your skills:** *Installed › Skills* has the ones you wrote or learned, the project's, and the ones that come with PiCode and your packages. Yours and the project's can be edited and removed (to the recycle bin, after asking); the others can only be read. *Learn from this chat*, *Review my skills* and *Describe what you need…* (PiCode looks for a skill that does it) are at the top. Rows there do not say *Installed*: everything on that tab is.
- **Where the list of skills comes from:** the agent itself (`picode.store.state`), not the editor, which also finds some the agent never uses. Removing one never takes the folder where they are all kept.
- **Installed and Updates:** extensions and agent packages together, with *Update all*.

## The badges

| Badge | What it means | Installing it |
|---|---|---|
| 🛡️ *By PiCode* | We make it and look after it | Straight away |
| ✅ *Reviewed* | One of our picks: we looked at what it does before adding it | Straight away |
| ☑️ *Verified publisher* | Open VSX has confirmed who publishes it, not what it does | Asks first, and lists what it will be able to do |
| ⚠️ *Not reviewed* | Nobody at PiCode has looked at it | Asks first, and lists what it will be able to do |

The store never invents a number. Installs and ratings come from Open VSX and only show where it gives them; skills and apps have none, so none are shown. There is nothing to pay for.

## The drawings

Everything is drawn in `picodeStoreScenes.ts`, with no images: a big slide shows what the piece leaves done (a page, a week, a corrected text) with PiCode's robot next to it, and each goal has a small one.

Nothing is a flat fill (*"lo que no quiero son colores o backgrounds flat"*, 2027-01-01). Slides, goals and packs take the editor theme's background and are lit by one colour each, like the header of *Library*; the drawings are panes of glass with a light edge, in the theme's own ink, so they work in light and dark. Apps keep their real logo, and a slide about an app shows that app: its window and its logo; a pack's slide carries the logos of the apps it brings (*"si promocionamos notion por ejemplo la imagen del banner tiene que ser con su app"*, 2027-01-01).

## What is in it

- **The picks** are written by hand in `picodeStoreData.ts`: text, colour, drawing, goals and examples. Changing them takes a release.
- **Skills from outside** are pinned to the exact commit that was read, so a later change in their repository does not reach anyone without being read again. To move one forward, read the new version and change its commit.
- **Everything else** comes from Open VSX (extensions and themes), the connector list (apps) and skills.sh (skills).

## How a skill is installed

`extensions/picode/src/store-skills.ts` reads the skill's folder on GitHub at one exact commit and writes it in the profile's skills folder. What arrives is not trusted:

- only plain files of that folder, never links, with names that cannot leave it;
- at most 120 files and 6 MB, written aside first and moved into place at the end;
- it never replaces a skill the person already has, nor takes the name of one of PiCode's or of a project's: the agent uses only one of each name;
- the name inside the skill has to be the one that was asked for, and two files that Windows would take for the same one are refused;
- a small file remembers that it came from the Store, and only those can be removed from here.

## How it is built

| File | What it holds |
|---|---|
| `picodeStoreData.ts` | The picks, the packs, the slides and the rules that need no editor. With tests |
| `picodeStoreSources.ts` | Where each kind comes from, and how it is installed, updated and removed |
| `picodeStoreGallery.ts` | The questions for Open VSX. With tests |
| `picodeStoreScenes.ts` | The robot's drawings and the theme samples |
| `picodeStore.ts` | The page |

Installing goes through the services that already did it: the editor's for extensions and themes, *Connectors* for apps and PiCode's packages for the agent. Only skills needed something new.

*Connectors* is still the board of what is connected, and the page of each app leads there. The classic Extensions view is in the Store's menu, with what it does not repeat: recommendations, `@…` filters and installing a given version.

## Left for later

- Changing what the front shows without a release.
- Letting people send in their own pieces.
