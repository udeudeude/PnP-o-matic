# Manufacturer templates and verified source links

This catalog distinguishes manufacturer documentation from an actual tested production dieline. **Do not treat a nominal size or colored safety guide as a verified cut path.**

## The Game Crafter: official poker card template

- Official documentation: https://www.thegamecrafter.com/developer/TGC.html
- Official template base: https://s3.amazonaws.com/www.thegamecrafter.com/templates/
- Direct manufacturer assets:
  - https://s3.amazonaws.com/www.thegamecrafter.com/templates/poker-card.png
  - https://s3.amazonaws.com/www.thegamecrafter.com/templates/poker-card.svg
  - https://s3.amazonaws.com/www.thegamecrafter.com/templates/poker-card.psd
  - https://s3.amazonaws.com/www.thegamecrafter.com/templates/poker-card.ai
- Poker canvas: 825 × 1125 pixels at 300 pixels per inch, nominal 2.5 × 3.5 inch finished card and 0.125 inch bleed on each edge.
- App setting: The Game Crafter preset, 3.175 mm on all four edges. **Corner radius requires measurement from the actual cut guide**; do not invent a universal radius.
- The SVG is a useful vector reference; the web app currently accepts PDF, PNG, and JPEG templates, not SVG uploads. Use the official PNG for direct upload.

## Panda Game Manufacturing

- Official tools and standard templates: https://pandagm.com/tools/
- Official custom PDF template generator: https://test.pandagm.com/generator/
- Standard blackjack cards: 63 × 88 mm; other sizes include 44 × 67, 57 × 87, 70 × 70, and 70 × 120 mm.
- Published general guidance: 3 mm bleed and a standard 2.5 mm corner radius. A custom generated PDF must be inspected because its cut geometry and page dimensions can differ.
- App setting: Panda preset, 3 mm on each edge, 2.5 mm radius, then upload the generator's PDF and inspect the overlay.

## Validation status

Manufacturer sources identified; real downloaded card-template files have **not** been run through the browser detector in this commit. The source links above are not evidence of a passing template recognition test. The Game Crafter's official PNG and Panda's generated PDF are the priority acceptance fixtures. Do not distribute altered copies of manufacturer artwork without checking their terms.
