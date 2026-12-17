# Digital Card Finisher: virtual tabletop export guide

This guide distinguishes **format preparation** from **successful import into the actual platform**. The application currently has automated Chromium tests for the PDF-to-ZIP workflow, including sprite dimensions and archive contents. Direct third-party application imports have **not** been verified.

## Tabletop Simulator

- ZIP folder: `tabletop-simulator/`.
- Each `deck-NN.png` is a face sheet with **up to 69 real cards** and one final cell reserved for its hidden image.
- The `back.png` image is the common back. A visibly labeled placeholder is supplied if no original back was present. Set **Back is Hidden** on.
- In Objects → Components → Custom → Deck, select the face and back images. For each sheet, set Width, Height and Number to `columns`, `rows` and `count` under `tabletop_simulator` in `manifest.json`. Large decks use multiple sheets.
- Sheet textures do not exceed 4096 pixels on either axis. The individual rounded-corner PNGs are separate from the opaque simulation atlas.

Official references: [Custom Deck](https://kb.tabletopsimulator.com/custom-content/custom-deck/) and [Asset Creation](https://kb.tabletopsimulator.com/custom-content/asset-creation/).

## Tabletop Playground

- ZIP folder: `platform-assets/` (numbered transparent front PNGs and optional common back).
- In the current Tabletop Playground beta editor, choose a Card object, **Create Card Sheet**, select the front images and use a single back image. The editor can build the grid itself.
- The older editor also supports a grid atlas, but it has a different interface. Manual assembly may be required.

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
- The `board_game_arena` entries in `manifest.json` specify the grid dimensions and first card index. Use them when defining CSS backgrounds. The game must also implement its own state and actions.
- The exporter prepares graphical assets, **not a playable Board Game Arena implementation**. The service does not provide general unrestricted game uploads.

Official reference: [Board Game Arena Studio: Images](https://doc.studio.boardgamearena.com/framework-documentation/front-end/game-art/).

## PlayingCards.io

- ZIP folder: `playingcards-io/`.
- The folder contains one numbered image per card instance, **including duplicate copies**, and `back.png`. Individual quantities can be overridden by entering `face:copies` pairs such as `1:3, 5:2` in the web app; faces not mentioned use the default copies setting.
- In a custom deck, use the card-image uploader to import the images in file-name order, then configure the common back. The default source `individual-cards/` folder instead includes only one image per unique face.
- The root `manifest.json` version 3 records `face_quantities` in artwork page order and `deck_cards` as the total number of card instances. No automatic room creation or game rules are included.

## Tabletopia

- ZIP folder: `platform-assets/`.
- Use the individual front images and optional common back in the Tabletopia Workshop deck editor.
- Upload and deck configuration must be performed in Tabletopia. This application does not create a Tabletopia game project.

## VirtualTabletop.io

- ZIP folder: `platform-assets/` with root `manifest.json`.
- Images and card quantities are ready for use as assets. Widget definitions and game logic must be authored separately.

## General constraints

1. Verify measurements in the cut-line preview before exporting. A manufacturer's template may not have any recognizable machine-readable cut line.
2. Source assets are processed locally in the browser. External JavaScript libraries are currently loaded from a content delivery network, so the first use requires connectivity.
3. Large decks require substantial storage and ZIP compression memory. The exporter processes only one decoded full-resolution card face at a time, but the generated archive and contact-sheet PDF still scale with deck size.
4. A successful export test does not establish a successful import into a third-party platform. Test a small deck inside the target platform before relying on it for a playtest.
