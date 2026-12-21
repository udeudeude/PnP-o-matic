# Digital card finishing (web app)

This module belongs in PnP-o-matic, alongside the existing macOS print-and-play imposition tool. Do not replace or modify the Mac app.

## Main workflow

1. **Choose card files:** one PDF, a ZIP archive (including a saved project), or several images. Folder and original Mac project imports are under **Use a folder or reopen a project**.
2. **Choose one output:** **Print sheets** (nine-up PDF), **Finished cards** (trimmed files in a ZIP), or **Online play** (pick a tabletop platform). Selecting a new task replaces the previous output choice rather than silently adding to it.
3. **Combine only when wanted:** open **Combine outputs** to include print and finished-card files together, or check online platforms to include their assets. Print-only makes a PDF, not a ZIP. Combined outputs produce a ZIP.
4. **Check the preview, adjust if needed, then export.** Cut, back, quantity, print, and professional settings remain under **Adjust cut, backs and printing**.

Saved editable projects retain their active export selections, and the original Mac application is unchanged.

## Current implementation

The browser application is in [index.html](./index.html). It also uses [image-source.js](./image-source.js) to import entire PNG/JPEG decks without requiring a separate PDF conversion. It uses [deck-layout.js](./deck-layout.js), [card-quantities.js](./card-quantities.js), [template-detect.js](./template-detect.js), the [bounded-canvas export pipeline](./export-pipeline.js), and the [resource preflight estimator](./export-budget.js). It is committed alongside the original macOS application without replacing it.

Depending on the selected destinations, a digital ZIP can include:

- Individually trimmed, transparent rounded-corner PNGs.
- A vector-preserving (where supported) trimmed PDF, and a nine-per-page contact sheet.
- Tabletop Simulator face-sheet grids with the last cell reserved as the hidden face, and a common back.
- Screentop.gg sprite sheets with grid metadata, and Board Game Arena artwork sprites in WebP where supported.
- PlayingCards.io numbered image files with validated default and per-face duplicate quantities.
- Tabletop Playground ready-sized sprite grids with a separate card back, and machine-readable card quantities.
- Tabletopia and VirtualTabletop.io manual-import packs with card maps and shared card backs that reuse the unique face PNGs rather than duplicating them in the archive.
- A version 5 manifest with `selected_targets` and `card-map.csv` with copy counts and instance ranges.
- Shared platform artwork, import instructions, and a machine-readable manifest.

**Direct imports into the third-party services are not yet verified.** The Screentop.gg output currently requires manual variant mapping and Board Game Arena requires game programming. See [PLATFORMS.md](./PLATFORMS.md) for precise instructions and current limits.

**PNG/JPEG artwork input:** Select several image files in the Artwork picker (or a single PDF). Images are sorted by natural filename order, so `card-2.png` precedes `card-10.png`. An image named `back.png` or `shared-back.png` is placed last and selected automatically as the common back. All images must have identical displayed dimensions after JPEG orientation is applied; combining images with PDFs, mismatched card sizes, duplicate names and oversized inputs fails with an explanatory message rather than silently stretching artwork. PNG and JPEG dimensions are now inspected from compressed headers **before** image decoding, so a tiny file claiming an enormous bitmap or a wrong-sized image fails before memory-intensive embedding. This is a safety check, not a guarantee against every corrupt image or device memory limit. Images are embedded locally in a temporary PDF at **300 pixels per inch**, consistent with The Game Crafter's published templates, without resampling; JPEG EXIF orientation values 1–8, including quarter-turn rotations and mirror flips, are applied during PDF placement without recompressing the original JPEG. This also allows an EXIF-rotated front and an upright back to coexist when their displayed dimensions match. Before importing artwork, remove any manufacturer dieline or safe-zone guide layers that should not print. An **825 × 1125** source image is recognized as *compatible in dimensions* with The Game Crafter poker-card files and suggests **3.175 mm** bleed when the original default 3 mm settings are untouched. It does not prove manufacturing provenance, and the corner radius still requires inspection. The resulting trimmed PDF contains raster images where the source is raster; vector preservation applies to original vector PDFs.

**Original Mac project migration:** In Source files, open **Open a project from the original Mac app**, select the `.pnpomatic` project, then select the referenced PDFs/images or their folder. Choose **Open Mac project**. The original Mac file stores paths, not artwork, so missing or ambiguous source files must be supplied explicitly. The imported card order and individual backs can then be edited and saved in the unified **portable ZIP** format. This does not overwrite the original Mac project. Projects with blank front slots, unsupported source image formats, and native-only printing settings need further migration; warnings appear before printing. For native 3 mm bleed and nondefault page-box/Fill settings, use the original native app until the shared print engine supports their exact output.\n\n**Selective exports:** New projects select finished cards only; none of the seven online tabletop services are selected until requested. The platform checkboxes include only the destinations you choose, and **Combine outputs** supports explicit multi-output jobs. Choosing only **Tabletop Simulator**, for example, omits the finished card PDFs, per-face PNGs, Screentop/Playground sprites, and every other platform's repeated card imagery. Choosing only **Finished cards** creates transparent PNGs, the vector-clipped PDF and contact sheet without generating any platform atlases. **Tabletopia** and **VirtualTabletop.io** require unique card fronts in `individual-cards/`, so those files are included when either is selected even if Finished cards is not. The root `manifest.json` and `card-map.csv` are always included. Choose at least one output. This reduces redundant encoding and final ZIP size but does not make very large browser exports constant-memory.

**Mobile memory cleanup and calibration races:** Replacing artwork or a PDF template explicitly destroys the previous PDF.js document and releases its worker/cache. Superseded live previews and failed card renders free their temporary canvas backing stores. Typing a manual measurement immediately cancels a pending automatic trim detector, even before leaving the field; starting ZIP export cancels pending detection so trim cannot change mid-deck. These safeguards reduce stale geometry and memory pressure but do not eliminate the memory cost of high-resolution ZIP creation in Safari.

**Manufacturer-template image preflight:** PNG/JPEG templates now have their compressed file headers inspected before the browser creates an image object or decodes pixels, using the same 50-million-pixel ceiling as artwork imports. Zero dimensions, malformed headers, and files that declare excessive image sizes are rejected before image allocation; a subsequent valid template can still be loaded. This prevents one specific mobile-memory failure path, not every corrupt image, JPEG metadata incompatibility, or resource exhaustion. The automated regression uses synthetic files, not a real manufacturer production template.

**Colored-guide coherence:** Before treating a red/magenta PDF or image template as a possible die line, the detector now requires four geometrically aligned, mostly continuous sides. Four unrelated colored bars are rejected, including when their projected row and column counts resemble a rectangle; short gaps and curved corners remain supported. False positives are dangerous because they can change cut dimensions, so ambiguous guides must be measured manually. Detection is a candidate suggestion, not proof of manufacturer specifications.

**Interruptible export:** A Cancel export button remains available while cards are being processed. Cancellation is honored between renders and before/after final archive generation; the current card render and JSZip compression cannot be interrupted mid-operation. Cancelled exports leave no downloadable archive, unlock controls, and can be retried. Replacing a valid artwork PDF with a corrupt or empty PDF now clears the previous document and disables exporting until a valid replacement is loaded.

**Bounded tabletop backs:** Platform `back.png` images now have an opaque white background and a maximum 2048-pixel longest side. With only tabletop outputs selected, a supplied shared back is also rendered at that bounded size rather than first being encoded as a full-resolution, unused PNG. When **Finished cards** is selected, `individual-cards/shared-back.png` retains the original export resolution and alpha; tabletop back images remain smaller. This reduces back-related temporary canvas allocation, not the memory required for full-resolution card faces, sprites or ZIP assembly.

**Archive compression:** PNG, WebP and PDF outputs now use ZIP STORE entries, skipping redundant DEFLATE passes over files whose payloads are already compressed. CSV, JSON and text instructions remain ZIP-compressed. This reduces compression work for larger decks but may change archive size and does not eliminate in-memory ZIP assembly. The browser suite verifies actual ZIP archive methods and checks file integrity.

**All-page geometry preflight:** Before encoding any images or reserving ZIP assets, export checks every face and the optional shared back for identical finished pixel dimensions and the 50-million-pixel rendering ceiling. An inconsistent page near the end of a large PDF now fails before expensive card rendering starts. The check is interruptible between page metadata reads; it does not remove the memory cost of a valid large export. Browser regressions now exercise the repository's saved page-box and nonzero-origin PDFs, not only PDFs generated within the test itself.

**Large-deck safeguards:** The app now displays a preflight estimate of uncompressed pixel workload, gives a lower-resolution suggestion when resources are likely to be strained, and requests explicit confirmation before high-risk exports. These numbers are *not* predictions of ZIP size or guarantees about Safari memory. The export engine still constructs its final ZIP in memory, so very large decks can exhaust browser resources. Automated tests exercise a 210-page distinct-card export in Chromium at 144 pixels/inch and a cancelled high-risk export in both Chromium and Linux WebKit; actual Apple devices and higher-resolution large decks remain unverified.

**Deployment:** The published browser version is at [PnP-o-matic](https://udeudeude.github.io/PnP-o-matic/). Automated Chromium, Linux WebKit and unit tests run under [GitHub Actions](https://github.com/udeudeude/PnP-o-matic/actions/workflows/web-tests.yml); a passing Mac preview build does not replace hands-on Mac testing.


Preview rendering now caps both width and height (850 × 1200 pixels) for PDF artwork, PDF templates, and image templates. This prevents unusually tall or wide files from allocating oversized temporary canvases on mobile browsers; it does not cap full-resolution exports.\n\nRecent improvements: image-template uploads, cautious circular radius estimates from colored arcs, 320-pixel touch-screen layouts, a persistent user-tappable ZIP link for Safari, per-face quantity overrides, and PDF CropBox/TrimBox alignment in the vector and raster pipelines. Rotated source PDFs (0°, 90°, 180°, and 270°) now retain consistent display-oriented trim controls and vector PDF orientation; all cards must still have the same finished displayed size. Browser tests compare pixels from PNG and vector PDF exports across all four page rotations. The browser acceptance suite now runs in Chromium and Linux WebKit. This is **not** a claim of real iPhone, iPad, or macOS Safari testing; see [STATUS.md](./STATUS.md).

## Goal
Convert one-card-per-page, print-ready PDFs with bleed into accurately trimmed digital card assets. Accept a manufacturer's template PDF, PNG, or JPEG (for example Panda Game Manufacturing or The Game Crafter), extract or manually calibrate the finished cut rectangle and corner radius, and reuse that profile for a deck.

## Required processing
1. Upload a manufacturer template (PDF, PNG, or JPEG) and an artwork PDF; keep source files local in the browser.
2. Inspect PDF page boxes, trim/crop marks and template guides. For PNG/JPEG template images, require matching artwork proportions. Never infer an authoritative die line from a PDF page edge alone.
3. Show zoomable overlays and numerical adjustments for cut rectangle, rotation, radius, and bleed. Require user confirmation when automatic detection is uncertain.
4. Apply one calibrated transform to every page, with per-page exceptions if necessary.
5. Produce individually named transparent rounded-corner PNGs at user-selectable resolution, with antialiased edges.
6. Produce a trimmed, one-card-per-page PDF preserving vector content when feasible. A conventional PDF crop box is rectangular; for visible rounded corners, use a clipping path or raster mask rather than claiming the crop box alone makes rounded corners.
7. Include a deck manifest, shared backs, quantities, page order, and import instructions in a ZIP.
8. Provide preview, transparency checkerboard, page count, aspect-ratio validation, and edge alignment checks.

## Platform exports
- **Tabletop Simulator:** rectangular deck atlas and separate back image, with grid dimensions and card order documented. Rounded alpha PNGs are separate deliverables, not a replacement for its atlas.
- **Tabletop Playground:** individual front/back images and compatible sheets as needed.
- **Tabletopia:** individual front/back image assets and instructions.
- **PlayingCards.io:** individual card assets and import guidance.
- **Screentop.gg:** card assets and sheet arrangement appropriate to its editor; verify current importer specifications before encoding a fixed format.
- **Board Game Arena:** individual card artwork, optional spritesheets, dimensions, and machine-readable manifest for developers. This is *not* a one-click playable game export: game logic and platform integration are separate.
- **VirtualTabletop.io:** images plus optional structured metadata; full playable configuration is out of scope.

## Acceptance tests
- Geometry tests with deliberately offset die lines and unequal bleed.
- Pixel alpha tests at all four corners; no white matte fringe.
- Multiple page sizes and rotations, shared backs, and repeated quantities.
- Visual comparison against the manufacturer's exact cut line.
- Verify PDF vectors remain vectors where claimed.
- Test large decks and Safari on iPad, including memory limits.
- Verify each platform's current import format with a real sample upload before labeling an export compatible.

## Implementation boundaries
Keep a separate core geometry/crop module and exporter adapters. Avoid inventing template geometry or platform specifications. Keep all source files on-device by default.
