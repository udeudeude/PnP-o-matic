# Digital Card Finisher: virtual tabletop export guide

The unified interface starts with **Finished individual cards** selected, and no online tabletop service selected. Open **Online tabletops (choose a platform)** to choose only the services you need; **Select all** and **Clear all** are available for bulk changes. The checkboxes determine which platform folders appear in the downloaded ZIP. **Finished cards** independently includes `individual-cards/`, `trimmed-cards.pdf`, and `contact-sheet.pdf`. Tabletopia and VirtualTabletop.io automatically include the unique `individual-cards/` front images they require, even with Finished cards unchecked. `manifest.json` and `card-map.csv` are included with every selection.

This guide distinguishes **format preparation** from **successful import into the actual platform**. The application currently has automated Chromium tests for the PDF-to-ZIP workflow, including sprite dimensions and archive contents. Direct third-party application imports have **not** been verified.

## Tabletop Simulator

- ZIP folder: `tabletop-simulator/`.
- Each `deck-NN.png` is a face sheet with **up to 69 real cards** and one final cell reserved for its hidden image.
- The `back.png` image is the common back. A visibly labeled placeholder is supplied if no original back was present. Set **Back is Hidden** on.
- In Objects → Components → Custom → Deck, select the face and back images. For each sheet, set Width, Height and Number to `columns`, `rows` and `count` under `tabletop_simulator` in `manifest.json`. Large decks use multiple sheets.
- Sheet textures do not exceed 4096 pixels on either axis. The individual rounded-corner PNGs are separate from the opaque simulation atlas.

Official references: [Custom Deck](https://kb.tabletopsimulator.com/custom-content/custom-deck/) and [Asset Creation](https://kb.tabletopsimulator.com/custom-content/asset-creation/).

## Tabletop Playground

- ZIP folder: `tabletop-playground/` includes `cards-NN.png` grid atlases, `back.png`, `card-map.csv` and instructions.
- The grids have **no reserved hidden-card cell**. Enter each sheet's Rows and Columns from `tabletop_playground` in `manifest.json`; a large deck may require several sheet objects.
- For duplicates, `card-map.csv` lists the number of copies of each unique front. The older Tabletop Playground editor permits repeated image indices without repeating pixels in the atlas. The beta editor can alternatively build a sheet from the unique images in `individual-cards/`.
- Card backs and direct imports have **not** yet been verified within the application.

Official references: [Cards, Tiles and Tokens](https://tabletopplayground.com/knowledge-base/cards-tiles-and-tokens/) and [Creating a Card Deck](https://tabletopplayground.com/knowledge-base/creating-a-card-deck/).

## Screentop.gg

- ZIP folder: `screentop/`.
- Each `cards-NN.png` is a **grid without a reserved hidden cell**, with transparent corners. Upload it as an Asset called `pnp_cards_NN`.
- Set Rows and Columns to the exact `rows` and `columns` under `screentop` in `manifest.json`. The first cell is top left and image indices run left to right.
- Upload `back.png` as a one-row, one-column asset. Create a Blank Tile with matching card proportions, then set up card variants and assign their sheet positions.
- This export **does not yet include a verified bulk-variant script or fully configured game**. Quantity data is in the root manifest; variants must be configured in the editor.

Reference workflows: [Screentop.gg](https://screentop.gg/create) and [Dextrous export directions](https://docs.dextrous.com.au/p/Axpk2QQAXlFbiO/Screentop-gg).

## Board Game Arena Studio

- ZIP folder: `board-game-arena/`.
- Each `cards-NN.webp` (or `.png` if the browser cannot encode WebP) is a sprite sheet without a reserved hidden cell. Copy images into your game's `img/` directory.
- `sprites.css` generates a named selector for **every unique card face**, including multiple sheets and PNG fallback. Copy the card images and `back.png` into the game's `img/` directory, and append these CSS rules to the game's `YourGameName.css` **at the project root**. Apply `pnp-bga-card pnp-bga-face-N` to face elements; use `pnp-bga-card pnp-bga-back` for backs. The default card width is at most 180 pixels and may be changed in your game CSS.
- `manifest.json` records the stylesheet filename (`board_game_arena_css`), atlas dimensions and source face order. See the [official stylesheet documentation](https://doc.studio.boardgamearena.com/framework-documentation/front-end/game-interface-stylesheet/) for use with a game card manager. The game must separately implement its own state and actions.
- The exporter prepares graphical assets, **not a playable Board Game Arena implementation**. The service does not provide general unrestricted game uploads.

Official reference: [Board Game Arena Studio: Images](https://doc.studio.boardgamearena.com/framework-documentation/front-end/game-art/).

## PlayingCards.io

- ZIP folder: `playingcards-io/`.
- The folder contains one numbered image per card instance, **including duplicate copies**, and `back.png`. Individual quantities can be overridden by entering `face:copies` pairs such as `1:3, 5:2` in the web app; faces not mentioned use the default copies setting.
- In a custom deck, use the card-image uploader to import the images in file-name order, then configure the common back. The default source `individual-cards/` folder instead includes only one image per unique face.
- The root `manifest.json` version 5 records `face_quantities`, `deck_cards`, and cross-platform grid mappings. `card-map.csv` is also available at archive root and in each manual-import folder. No automatic room creation or game rules are included.

## Tabletopia

- ZIP folder: `tabletopia/` holds `back.png`, `card-map.csv` and directions. Unique front images are shared in `individual-cards/` to avoid writing additional large copies into the archive.
- In Tabletopia Workshop, upload these front images, set the common back and use `card-map.csv` for per-face copy quantities.
- Tabletopia accepts PNG for transparency. This is **not** a Tabletopia project or verified automatic import.

## VirtualTabletop.io

- ZIP folder: `virtualtabletop-io/` includes `back.png`, `card-map.csv` and a Deck Editor walkthrough. Individual transparent fronts are in `individual-cards/`.
- As of December 2026, VirtualTabletop.io's Deck Editor supports a custom deck created from one image per card with a shared back. Use the map to assign the required copies.
- No native room/widget JSON or game logic is generated, and no direct import has been tested.
- Reference: [Cards and Decks](https://github-wiki-see.page/m/ArnoldSmith86/virtualtabletop/wiki/Cards-and-Decks).

## General constraints

1. Verify measurements in the cut-line preview before exporting. A manufacturer's template may not have any recognizable machine-readable cut line.
2. Source assets are processed locally in the browser. External JavaScript libraries are currently loaded from a content delivery network, so the first use requires connectivity.
3. Large decks require substantial storage and ZIP compression memory. The exporter processes only one decoded full-resolution card face at a time, and skips PNG/PDF generation for unselected outputs. When both are selected, Tabletop Playground and Screentop store separate files containing the same encoded sprite pixels. Disable one to avoid that duplication. A selected archive and the PDFs it includes can still exhaust browser memory.
4. A successful export test does not establish a successful import into a third-party platform. Test a small deck inside the target platform before relying on it for a playtest.
5. Platform `back.png` files are flattened onto opaque white and limited to 2048 pixels on the longest side to avoid unnecessary full-size back canvases. A full-resolution, alpha-preserving `individual-cards/shared-back.png` is included separately only when **Finished cards** is selected and a genuine shared back was supplied.
