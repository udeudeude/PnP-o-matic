# Digital Card Finisher development status

This log is the durable handoff for hourly development. Update it with evidence, not estimates. Do not declare an export compatible with a third-party service until an actual import has been verified.

## Cycle 1 — December 17, 2026

### Implemented
- Fixed a release-blocking PDF.js page-indexing error: the browser API counts pages from 1, while pdf-lib counts from 0.
- Added explicit PDF TrimBox detection, with asymmetric bleed retained at six decimal places in millimeters.
- Added conservative same-sized red/magenta cutline detection for PDF templates, manufacturer presets, and source artwork cut-line overlay.
- Replaced imprecise quadratic corner curves with circular cubic approximations shared by PNG and vector PDF paths.
- Vector PDF now clips card artwork to rounded corners and retains the original last-page card back.
- Tabletop Simulator sheets now reserve the final hidden slot, never exceed 4096 pixels on a side, and include a back image even when the original PDF omits one.
- Rejects inconsistent finished card sizes instead of stretching cards.
- Added executable Node tests, a headless Chromium PDF-to-ZIP test with real synthetic PDF fixtures, and a real browser cutline-detection test.

### Verification
- [Successful complete browser and unit test run](https://github.com/udeudeude/PnP-o-matic/actions/runs/49981148900) confirmed true-alpha PNG corners, card artwork at center, valid PDF trim dimensions, rounded vector clip operators, correctly sized Tabletop Simulator texture, and red-outline detection in Chromium.
- Later changes refine circular corner accuracy; continue testing on the latest commit. A successful earlier run is not a substitute for the current commit's test results.
- Tests so far use synthetic PDFs, not actual manufacturer artwork.

### Deployment blocker
GitHub Pages is **not enabled** for this repository. GitHub Actions cannot create the site with its current token (`Resource not accessible by integration`). Pages deployment was changed to manual-trigger only to avoid repeated failing runs. A repository administrator must use [Settings → Pages](https://github.com/udeudeude/PnP-o-matic/settings/pages) and select **GitHub Actions** before the first successful deployment. See [DEPLOYMENT.md](./DEPLOYMENT.md).

### Next high-impact work
1. Verify current browser suite and fix all regressions.
2. Replace in-memory all-card canvases with a bounded-memory streaming pipeline for large decks and Safari.
3. Use genuine Panda and The Game Crafter templates to calibrate detector quality and support PNG templates where appropriate.
4. Deliver verified platform-specific grids, import guides, spritesheets and WebP exports where supported, beginning with Tabletop Playground, Screentop.gg and Board Game Arena art assets.
5. Test Safari/iPad behavior, add ZIP archive integrity tests, and validate a real platform import.
6. Complete a published release once the Pages setting is enabled.

## Cycle 2 — December 17, 2026

### Implemented
- Refactored browser export into `web/export-pipeline.js` so it releases each full-resolution card canvas after encoding, instead of keeping every decoded card in memory. One back, a contact-sheet thumbnail, and one sheet per platform are retained at a time. JSZip still holds compressed output and PDF buffers, so this is not true constant-memory export.
- Kept accurate individual transparent PNGs and vector-clipped source PDFs while moving contact-sheet generation to incremental, downsized image embedding.
- Added real export folders for **Screentop.gg** (non-reserved sprite grids and back), **Board Game Arena Studio** (WebP sprite sheets with PNG fallback, grid manifest, back), and **PlayingCards.io** (one numbered PNG per requested copy).
- Added a generalized sprite layout planner with a 4096-pixel texture cap, instructions for all seven target services, and honest format-versus-import distinctions in `PLATFORMS.md`.
- Added a 72-card repeated-quantity browser integration test crossing the 69-card Tabletop Simulator sheet boundary, plus sprite layout tests for counts 1–100. It verifies archive contents, card quantities, platform sprite dimensions, hidden-slot metadata, and generated image files.

### Verification
- [Latest passing web test run from implementation](https://github.com/udeudeude/PnP-o-matic/actions/runs/49989886395) completed **both browser and unit-test jobs successfully**. This tested the new exporter with synthetic PDF fixtures in Chromium, including a 72-card deck and the new platform asset folders.
- No successful third-party platform import is yet claimed. Browser QA is Chromium-only; Safari/iPad remains unverified.
- PDF rendering of genuine Panda or The Game Crafter design files still needs testing. Official public documentation confirms Panda's 3 mm card bleed and 2.5 mm standard corner radius, and The Game Crafter's one-eighth-inch cut inset, but those facts are not substitutes for running a real manufacturer template through the detector.

### Current blockers and next highest priorities
1. The Pages setting is still not enabled for this repository; see `DEPLOYMENT.md`. Do not retry the known-failing deployment workflow without a setting change.
2. Real manufacturer template PDFs (including an explicitly rounded trim line and PDF page-box variants) and image-only templates need measured fixtures and comparison.
3. Confirm actual imports into Screentop, Tabletop Simulator and the other platforms; the Screentop bulk-variant script is still missing.
4. Safari/iPad browser test coverage and predictable memory behavior under truly large, high-resolution decks.
5. Add a user-visible export-size warning or options to limit repeated full-resolution PlayingCards.io files in extremely large decks.

## Cycle 3 — December 17, 2026

### Implemented
- Added native PNG/JPEG manufacturer-template uploads alongside PDFs, with a template preview. Image cutline coordinates are mapped into source-artwork PDF points only when the page aspect ratio matches; mismatched images are rejected without changing trim.
- Added conservative circular corner-radius estimation from four matching red/magenta cutline arcs. Square borders and incomplete corner outlines do not trigger radius inference; every suggestion remains subject to user inspection.
- Fixed the 320-pixel-wide touch layout so preview controls wrap instead of overflowing horizontally.
- Added a persistent, directly clickable **Download finished ZIP** link for iOS Safari, where delayed scripted downloads can be suppressed. Changing source, trim, or quantities invalidates stale exports; controls are locked during generation.
- Expanded browser testing to Chromium **and Linux WebKit**, with rounded raster-template integration checks, small-screen touch navigation, manual ZIP downloads and invalidation.

### Verification
- [Successful three-job browser and unit test run](https://github.com/udeudeude/PnP-o-matic/actions/runs/49998273603): JavaScript/unit checks, Chromium full PDF-to-ZIP suite, and Linux WebKit full PDF-to-ZIP suite all completed successfully.
- Synthetic PNG/PDF fixtures verify scaled trim, curved corner-radius estimates, alpha transparency, vector clipping and deck exports.
- Linux WebKit is useful Safari-engine coverage but **not equivalent to testing an actual iPhone, iPad or macOS Safari**. Those remain unverified.

### Remaining highest-impact work
1. Obtain and inspect genuine Panda and The Game Crafter production templates, including non-red guides, image-only templates, CropBox variants and complex sheet layouts.
2. Test representative downloads on real iOS/macOS Safari, especially memory pressure and high-resolution multi-hundred-card decks. The browser ZIP and PDFs still scale with output size.
3. Verify at least one actual third-party platform import; no such import is claimed.
4. Enable GitHub Pages using the administrator setting documented in `DEPLOYMENT.md`, then verify the public application before release.
5. Expand resilient export estimates, error handling, regression fixtures and visual polish.

## Cycle 4 — December 17, 2026

### Implemented
- Added a dedicated, dependency-free `card-quantities.js` parser for **per-face copy counts**: users can set a default number of copies and override individual faces using `1:3, 5:2`. Validation rejects repeated face indices, invalid syntax, zero or excessively large quantities, and out-of-range faces.
- Export now processes different copy counts without re-rendering repeated card images. It preserves face order in Tabletop Simulator sheets and PlayingCards.io numbered card instances.
- Extended the machine-readable archive manifest to version 3 with `face_quantities`, `deck_cards`, and `quantity_overrides`, preserving `copies` as the default setting for backward context.
- Added live card-count feedback, disabled export on invalid quantities, and ensured changing quantities invalidates stale download links.
- Updated platform and deployment instructions and added browser acceptance coverage for three copies of the first face and one copy of the second face, including exact image-identity checks.

### Verification
- [GitHub Actions Digital Card Finisher Tests](https://github.com/udeudeude/PnP-o-matic/actions/runs/50007548230): **all three jobs successful**: Node/unit tests, Chromium PDF-to-ZIP browser integration, and Linux WebKit PDF-to-ZIP browser integration.
- Locally executed the standalone quantity parser's Node tests: all four passed. The browser suite also verifies nonuniform expansion, rejected duplicate overrides, ZIP entries and manifest correctness.
- A separate general repository CI run was superseded/cancelled after subsequent commits; it is not claimed as passing. No actual Safari device or third-party tabletop import has been tested.

### Next priorities
1. Exercise real manufacturer templates rather than only synthetic test fixtures; document detector failure cases and add appropriately licensed fixtures.
2. Add safe handling of 90°/180°/270° rotated PDF pages with verified raster/vector alignment and manufacturer-template tests; CropBox intersections are now supported.
3. Improve large-deck memory safeguards and run realistic multi-hundred-card stress tests.
4. Verify real imports into third-party services; the image formats are prepared but have not yet been imported successfully in service.
5. GitHub Pages still requires administrator activation before public deployment can be verified; avoid rerunning a workflow known to fail until that setting changes.

### Additional PDF page-box correction in cycle 4

- Implemented a shared MediaBox/CropBox intersection helper used to interpret the visible artwork rectangle.
- TrimBox insets are now measured relative to the *visible* PDF rectangle, not incorrectly relative to MediaBox when CropBox differs.
- Vector PDF export embeds only the exact finished bounding box using pdf-lib's vector page embedding, preserving original drawing commands and the rounded clipping path.
- Added an integration fixture with MediaBox 300 × 400 points, inset CropBox 250 × 330 points and TrimBox 200 × 280 points. It checks trim measurements, PNG dimensions/pixels, and the rendered vector PDF's artwork placement.
- [Final cycle-4 three-job test run passed](https://github.com/udeudeude/PnP-o-matic/actions/runs/50008294619) in unit tests, Chromium and Linux WebKit. An initial browser test failed only because it used strict floating-point equality for PDF points; this was corrected to a 0.001-point tolerance, and the complete revised suite passed.

Outstanding work remains genuine manufacturer templates, actual platform imports, rotated pages, large-deck stress tests, device-level Safari, and the repository-admin GitHub Pages activation. None is represented as verified.

## Cycle 5 — December 17, 2026

### Implemented
- Added deterministic 0°/90°/180°/270° geometry conversions to `deck-layout.js`, including negative/large rotation normalization, display-to-source bleed mapping, correct display dimensions, the source clip box, and vector form placement.
- PDF TrimBox detection now honors a page's `/Rotate` flag. Template TrimBoxes are compared in **display space**, so matching templates and artwork may have different raw page orientations.
- Rounded vector PDF export now correctly reorients each clipped source page rather than rejecting rotated artwork. Manual bleed controls refer to the **orientation visible in the preview**. The existing mixed-size guard still rejects genuinely inconsistent finished card dimensions.
- Added Node regression tests for asymmetric bleed round trips across all rotations and mathematical coverage of the resulting vector bounding boxes.
- Added an end-to-end browser acceptance fixture with color-coded quadrants, different raw page orientations, explicit rotated TrimBoxes, and a per-pixel comparison between each transparent PNG and the rendered vector-trimmed PDF. An additional test iteration puts a 90° rotated page **first**, to exercise automatic TrimBox detection directly.

### Verification
- [Initial complete three-job rotation run](https://github.com/udeudeude/PnP-o-matic/actions/runs/50016370425) passed Node geometry tests and both Chromium and Linux WebKit PDF-to-ZIP tests. The browser test compared image samples across all four rotations and confirmed vector-PDF orientation and trim dimensions.
- [Stronger rotated-first follow-up run](https://github.com/udeudeude/PnP-o-matic/actions/runs/50016768472) **also passed all three jobs**: Node/unit, Chromium integration, and Linux WebKit integration. It verifies auto-detection of TrimBox when the first artwork page is itself rotated 90°.
- Rotated-PDF support has not been tested against actual manufacturer production files, and Linux WebKit is not physical Safari. These distinctions remain important.

### Highest-impact remaining work
1. Acquire real Panda and The Game Crafter card production templates with appropriately authorized use, and compare exact cut geometry to detection results; reject false positives and wrong page shapes.
2. Stress-test high-resolution, multi-hundred-card exports and implement better Safari memory safeguards.
3. Verify end-to-end imports in the actual tabletop services (not merely their output image formats).
4. Test physical iPhone, iPad and Mac Safari, and improve touch interaction based on results.
5. GitHub Pages still requires repository-administrator activation; do not retry the known-failing deploy until the setting changes.


## Cycle 6 — December 17, 2026

### Implemented
- Added a dedicated `export-budget.js` module that estimates per-card raster dimensions, the uncompressed distinct-image and repeated-instance workloads, and a conservative decoded-canvas envelope. It explicitly does **not** present these estimates as the resulting ZIP size or a guarantee about device memory use.
- Shows the estimate in the export panel and recommends a lower resolution when workload thresholds are exceeded. High-risk exports now require explicit confirmation *before* allocating full-resolution card canvases; declining leaves the application usable and avoids generating an archive.
- Added standalone estimator tests for small decks, hundreds of faces, large copy counts, maximum resolution, and invalid inputs, including checks that changing quantities does not increase distinct-face rendering work.
- Added an automated **210-distinct-card, 144 pixels/inch** Chromium PDF-to-ZIP stress case, checking all four Tabletop Simulator groups (69/69/69/3), three Screentop sprite groups (100/100/10), 210 individual images, 210 PlayingCards.io images, first/last alpha transparency, and persistent ZIP download.
- Added Chromium and Linux WebKit acceptance coverage verifying a user can decline an estimated multi-gigabyte raw-workload export without triggering rendering.

### Evidence and limits
- [Cycle-6 passing GitHub Actions run](https://github.com/udeudeude/PnP-o-matic/actions/runs/50028179116) completed **all three jobs successfully**: unit and syntax tests, Chromium PDF-to-ZIP integration (10/10 browser cases including the 210-card stress case), and Linux WebKit PDF-to-ZIP integration (the 210-card stress case is intentionally Chromium-only; the high-risk cancellation test runs in both engines).
- The browser stores the final ZIP and PDF buffers in memory, so **large-deck exports remain bounded by browser and device RAM/storage**. No iOS hardware stress result has been obtained.
- Manufacturer template precision and direct import to external game services remain unverified. The Game Crafter's official documentation confirms a one-eighth-inch cut inset, and Tabletop Simulator's official documentation confirms that the last sheet cell is a hidden-card slot; documentation alone does not constitute an import test.
- GitHub Pages is still awaiting administrator activation, so public deployment remains unverified.

### Highest-priority next work
1. Record the new test run and fix any failures, especially WebKit confirmation handling and the 210-card archive checks.
2. Run higher-resolution multi-hundred-card stress tests with browser memory instrumentation and a lower-memory archive strategy.
3. Obtain genuine Panda and The Game Crafter template files, measure detected cut geometry against those files, and expand detection as warranted.
4. Verify at least one direct import into Screentop, Tabletop Simulator, or another target service.
5. Test on physical Safari and enable public Pages deployment once repository settings permit it.

## Cycle 7 — December 17, 2026

### Implemented
- Cross-checked current official Tabletop Playground card-sheet guidance, Tabletopia's PNG upload requirements, and VirtualTabletop.io's custom Deck Editor, instead of inferring interchangeability between virtual tabletops.
- Added a **dedicated Tabletop Playground pack** with ordinary (no hidden slot) card sprite grids and a shared-back image. It reuses the Screentop encoded sprite pixels in browser memory instead of rendering a second sheet, although storing both formats does enlarge the final ZIP.
- Added **Tabletopia** and **VirtualTabletop.io** manual-import folders with shared backs, quantity maps, and explicit instructions. They reference the already-exported unique PNG faces in `individual-cards/` instead of duplicating hundreds of images in the ZIP.
- Added a consistent `card-map.csv` at archive root and in each relevant platform folder. It records face number, image filename, copy count, and inclusive first/last card-instance numbers.
- Bumped the manifest to version 4, adding `tabletop_playground`, `tabletopia`, `virtualtabletop_io`, and the root card-map path. Preserved existing Tabletop Simulator, Screentop, Board Game Arena and PlayingCards.io exports.
- Extended the full browser integration test to compare Tabletop Playground and Screentop image bytes, check root/individual platform map content and quantity ranges, and verify the new ZIP structure. Fixed an initially over-escaped line-ending expectation before testing.

### Verification and limits
- **Verified:** [GitHub Actions run 50038105427](https://github.com/udeudeude/PnP-o-matic/actions/runs/50038105427) completed successfully on the implementation commit: unit and syntax checks, Chromium PDF-to-ZIP integration, and Linux WebKit PDF-to-ZIP integration all passed. The browser suite checks the new Tabletop Playground sheet bytes and exact quantity maps across platform packs. This is automated file-format validation, not an in-platform import.
- **No actual third-party app import is claimed.** The folders contain assets plus manual setup guides, not native playable-room definitions. Direct imports into Tabletop Playground, Tabletopia, and VirtualTabletop.io still need service-level verification.
- Real Panda and The Game Crafter production templates, physical Safari devices, and Pages deployment remain unverified. Administrator activation of Pages is still required; do not rerun the known-blocked deploy without a setting change.

### Next priorities
1. Confirm the Chromium and Linux WebKit results for the new platform pack integration tests and fix failures before proceeding.
2. Reduce ZIP size for large decks with optional export-target selection and fewer duplicated images; continue high-resolution memory testing.
3. Test real manufacturer card templates. The Game Crafter's native artwork format is PNG/JPEG, not PDF, so consider direct multi-image deck import rather than requiring users to preconvert files.
4. Validate real platform imports and physical Safari; enable and verify Pages when administrator settings permit.


## Cycle 8 — December 17, 2026

### Implemented
- Added an explicit **Cancel export** button that remains available during card rendering and is touch-friendly in the export panel. An `AbortSignal` now propagates to the exporter, which checks for cancellation before reading source pages, between card faces and repeated card placements, between PDF assembly stages, and before and after ZIP generation. Canvas allocations are released in the existing finally path. Cancellation discards partial results, restores controls, and supports a new attempt.
- Correctly bounded the cancellation claim: JavaScript cannot interrupt an already-running Canvas render or JSZip's final compression call. A cancellation requested during one of those stages takes effect at the next checkpoint; memory already allocated by that stage may remain until it completes.
- Corrected a dangerous stale-state bug: replacing good artwork with an invalid/empty PDF now clears the old PDF, preview and estimate, disables export and navigation, and permits clean recovery on valid reupload. Previously the old valid document could remain exportable under a newly selected corrupt file. Clearing the file picker also clears the artwork state. Removing a template, or uploading one that cannot be decoded, clears stale template bytes and previews while leaving already entered trim measurements unchanged for inspection.
- Added a unit test for pre-cancelled export; added browser regressions for deterministic mid-deck cancellation, the visible Cancel button, successful retry, invalid-PDF replacement and clearing the artwork picker. Updated the test workflow and user documentation, and corrected obsolete deployment instructions that incorrectly claimed rotated vector PDFs were unsupported.

### Verification
- **Verified:** [GitHub Actions run 50048682006](https://github.com/udeudeude/PnP-o-matic/actions/runs/50048682006) completed with all three jobs successful: JavaScript unit/syntax checks, Chromium PDF-to-ZIP browser integration, and Linux WebKit PDF-to-ZIP browser integration. The new browser cases exercise mid-export cancellation, user-facing cancellation and retry, corrupt PDF replacement and removal. The primary ZIP acceptance test also now validates every archive entry's CRC32 checksum. Earlier superseded test runs were cancelled by the workflow concurrency policy.
- Manufacturer PDFs, physical Apple Safari, real platform imports, larger high-resolution deck stress and GitHub Pages activation remain outstanding.

### Next priorities
1. Build optional platform-target selection to avoid duplicated heavyweight assets in large ZIPs, and test higher-resolution decks.
2. Instrument high-resolution memory and download behavior in WebKit and, when available, actual Apple devices.
3. Benchmark real downloaded Panda and The Game Crafter templates and reject false-positive dieline geometry.
4. Verify actual third-party imports and hardware Safari. GitHub Pages administrator setup remains necessary.

## Cycle 9 — December 17, 2026

### Implemented
- Added eight **Include in ZIP** switches: finished cards plus each of the seven tabletop targets. All are on by default so earlier output sets remain available. Export is disabled when nothing is selected. Selection changes invalidate an old ZIP and all switches are locked during export.
- Conditioned output generation at its source, not just deletion after ZIP creation: Tabletop Simulator-only exports skip per-card PNG encoding, vector-PDF generation, the contact-sheet PDF and all unrelated sprite sheets. Board Game Arena-only exports also skip PNG sprite encoding, producing WebP when supported. Choosing finished cards alone skips every tabletop grid. Tabletopia and VirtualTabletop.io automatically include the unique PNG fronts they require.
- Preserved the root card quantity map and manifest across every export. Bumped the manifest to **version 5** with explicit `selected_targets`. The preflight estimate no longer counts repeated instances when no selected target needs repeated card placements.
- Added selection validation unit tests and a Chromium/Linux WebKit browser acceptance case exercising Tabletop Simulator-only, finished-cards-only and Tabletopia-only ZIPs, including CRC integrity and absence of unselected assets. Updated guides for the selective archive behavior.
- Reviewed The Game Crafter's [official template instructions](https://help.thegamecrafter.com/article/39-templates) and Panda's [manufacturer tools](https://pandagm.com/tools/). Both provide relevant design guidance, but actual downloaded manufacturer template-file detection has **not** been tested.

### Verification and limitations
- **Verified:** [GitHub Actions run 50059289089](https://github.com/udeudeude/PnP-o-matic/actions/runs/50059289089) completed **all three jobs successfully**: JavaScript unit and syntax tests, Chromium browser acceptance (13/13 passing, including the 210-card stress case), and Linux WebKit browser acceptance (12 passing, 1 deliberately skipped Chromium-only stress case). The new selective-archive case passes in both engines, checking target omissions, PNG/PDF dependencies, exact selection in the manifest, and ZIP integrity.
- All browser fixture PDFs are synthetic. There is still no verified import into any third-party platform, no physical Apple Safari test, and no public GitHub Pages deployment. Enabling Pages in repository settings remains outside the available integration.
- Selective outputs reduce redundant rendering/encoding and ZIP size. They do **not** eliminate JSZip's in-memory final archive or the memory limits of Safari.

### Next priorities
1. Confirm all three browser/unit CI jobs, repair any failures, and capture a final passing run.
2. Test official Panda generator and The Game Crafter template **files**, not just their instructions.
3. Expand high-resolution large-deck/physical Safari verification and reduce archive buffering.
4. Conduct real in-service imports; activate Pages through repository administration before claiming a public release.

## Cycle 10 — December 17, 2026

### Implemented
- Added multi-file PNG/JPEG source deck input. Files are naturally ordered by filename and a named `back.png` or `shared-back.png` becomes the final shared-back page. Imported images keep their original pixel data and are placed into an in-browser PDF at 300 pixels per inch; mismatched image sizes, duplicate names, mixed PDFs/images, empty or extremely large input files are rejected before export.
- Recognizes an **825 × 1125** image canvas as matching The Game Crafter's documented poker-card artwork dimensions, and proposes its **1/8-inch (3.175 mm)** edge cut when the original 3 mm defaults have not been customized. This is a size-based suggestion, not verified manufacturer-template recognition; corner radius still requires inspection.
- Prevents a stale asynchronous import from activating artwork after the user selects a replacement source. Prior downloads and preview state are immediately invalidated on selection change.
- Added image-source unit tests, and a Chromium/Linux WebKit PDF-to-ZIP browser acceptance case using three 825 × 1125 PNG images in deliberately scrambled filename order. The browser test checks named shared-back selection, color identity and order, finished dimensions, alpha transparency, PDF output, and ZIP checksums.
- Documentation now distinguishes raster source PDFs from vector-preserving original-PDF exports and describes the 300-pixel-per-inch import assumption.

### Verification and remaining limitations
- **Verified:** [Digital Card Finisher Tests run 50073091648](https://github.com/udeudeude/PnP-o-matic/actions/runs/50073091648) passed all three jobs on the corrected source importer: **29/29 unit checks**, **14/14 Chromium browser cases**, and **13/13 Linux WebKit browser cases** (the 210-distinct-card stress case remains intentionally Chromium-only and was skipped in WebKit). The new PNG deck test checked natural file ordering, automatic back assignment, 3.175 mm bleed, correct finished image/PDF dimensions, alpha corners, and ZIP checksum integrity. The first run exposed an inconsistent PDF MIME label in a unit fixture; a follow-up run exposed two obsolete error-message expectations. Both were corrected and the complete suite rerun successfully.
- Genuine manufacturer template **files** have still not been evaluated; The Game Crafter dimension and 300-pixel-per-inch claims were verified against their official published specifications, not a real downloaded template.
- No actual third-party platform import or physical Apple Safari test, and GitHub Pages remains disabled. Existing large-deck memory limitations continue.

## Cycle 11 — December 17, 2026

### Inspected defect and code changes
- Inspected the previous run's **successful** [complete browser/unit test run](https://github.com/udeudeude/PnP-o-matic/actions/runs/50073091648), source importer, current workflow runs, and mobile preview lifecycle.
- Found an import-time memory-safety hole: the 50-million-pixel limit was enforced **after** pdf-lib embedded and potentially inflated PNG data. A tiny malicious or malformed image could consume excessive memory before rejection; unequal-size cards likewise were embedded before being checked.
- Implemented a compressed-header preflight for PNG IHDR and JPEG frame markers. The importer now checks positive dimensions, 50-million-pixel limit and exact face sizes **before** embedding. The decoder's dimensions are compared to the header afterward.
- Added unit regressions for huge PNG/JPEG declarations, malformed image headers, zero dimensions, and wrong-size second images. Tests verify that disallowed images never reach pdf-lib's embed methods. Existing PNG/JPEG ordering and 300-pixel-per-inch conversion remain covered.
- Replacing an artwork PDF or PDF template now destroys the previous PDF.js document worker and cached page resources. Preview rendering also frees its temporary canvas backing store on success, supersession, or failure. The persistent visible canvas stays available.
- Updated the user guide to explain early compressed-image rejection and the extent of Safari memory cleanup.

### Verification and limits
- **Verified:** [GitHub Actions run 50084826072](https://github.com/udeudeude/PnP-o-matic/actions/runs/50084826072) finished with all three jobs successful on the image-header and preview-cleanup code commit: **32/32 unit tests**, **14/14 Chromium browser tests**, and **13/13 Linux WebKit browser tests** (one Chromium-only 210-card stress test intentionally skipped in WebKit). Logs show zero failures in every job. These browser checks exercise genuine browser image-decoding and export paths using synthetic fixtures; they are not physical Apple Safari tests.
- GitHub Actions runs for superseded intermediate commits were canceled by the existing concurrency rule. These cancellations do not constitute test failures or passes.
- The compressed-header preflight does **not** establish safety for every corrupt image, and explicit PDF.js cleanup does not make high-resolution ZIP assembly constant-memory.
- Manufacturer-file detection with genuine production templates, direct service imports, physical Apple Safari and public GitHub Pages deployment remain unverified. Earlier Pages activation was blocked by repository administration settings; no successful live deployment has been established.

### Next highest-impact work
1. Confirm all jobs in the current integration run; repair regressions rather than accepting a partial pass.
2. Address asynchronous template-selection races and stale auto-detection, which could apply the wrong cutline if the template is replaced mid-load.
3. Obtain genuine manufacturer template files; test actual service imports and physical Apple devices.
4. Reduce final ZIP buffering for large decks; complete public deployment when Pages activation is available.

## Cycle 12 — December 17, 2026

### Defect repaired
- Inspected the latest repository code and the [previous browser test failure](https://github.com/udeudeude/PnP-o-matic/actions/runs/50096829356). Its new template-race test attempted to replace PDF.js's read-only `getDocument` export, so the intended delay never occurred; both Chromium and Linux WebKit timed out before exercising the race.
- Replaced that ineffective mock with a delayed `File.arrayBuffer()` read. The regression now genuinely verifies that an obsolete manufacturer-template selection cannot replace a newer PDF, change its cut dimensions, or leave exporting disabled.
- Repaired two real concurrency hazards: entering trim values now cancels an in-flight auto-calibration on the `input` event, even before focus changes; starting an export cancels any pending detector so it cannot rewrite geometry partway through a deck.
- Failed card and source previews now release their temporary canvas backing stores, reducing memory retained after rendering exceptions.
- Extended browser acceptance to verify a mid-typing override and an export begun while TrimBox detection is pending, including the generated PDF's exact width.

### Verification
- [Passing Digital Card Finisher Tests, run 50098153290](https://github.com/udeudeude/PnP-o-matic/actions/runs/50098153290), on [code commit 373cb34](https://github.com/udeudeude/PnP-o-matic/commit/373cb34ea5b65001a32f7e189d66ad44634dae04): **32/32 unit tests, 16/16 Chromium browser cases, 15/15 executed Linux WebKit cases**, one intentionally skipped WebKit large-deck stress case, zero failures. This supersedes a preceding run that exposed an invalid test assertion; the assertion was corrected and the complete suite rerun.
- Browser tests use synthetic PDFs and controlled asynchronous races. No physical Apple Safari, real manufacturer template, or verified third-party import was obtained.

### Remaining work
1. Acquire and evaluate authentic Panda and The Game Crafter templates against measured cut positions and radii.
2. Reduce high-resolution ZIP assembly memory use; test hundreds of cards and physical Apple devices.
3. Perform actual imports into all seven target tabletop services; format-level checks are not in-service import evidence.
4. Enable GitHub Pages through repository Settings → Pages and verify a deployed public site. The previously denied deployment workflow should not be retried until access is corrected.

## Cycle 13 — December 17, 2026

### Highest-impact defect repaired
- Reviewed the prior successful tests and the colored manufacturer-template detector. Found that simple row/column projection peaks could label **four disconnected red artwork decorations** as a rectangular cut guide, silently replacing correct trim with bad geometry.
- Repaired `web/template-detect.js`: every proposed die line must now have at least 70% aligned red/magenta support along **each of the four sides**, with a two-pixel raster tolerance and exclusions for a genuinely detected circular corner radius. Projection peaks alone are no longer enough.
- Added unit regressions for falsely connected bars and genuine guides containing repeated short gaps. Added a real Chromium/Linux WebKit browser test replacing a correct template with a misleading PDF: the detector now refuses the fake cutline and preserves the previous numeric trim measurements.
- The check intentionally favors refusal over guessing. Dashed or multicolor guides may still require manual measurement. A *connected* colored border in artwork cannot reliably prove it is a manufacturing cut guide.

### Verification
- [GitHub Actions run 50109723848](https://github.com/udeudeude/PnP-o-matic/actions/runs/50109723848) passed on implementation/test commit [96d9168](https://github.com/udeudeude/PnP-o-matic/commit/96d9168e09646d877bebf2de69f168ffad3356d0): **34/34 unit tests**, **16/16 Chromium browser tests**, **15/15 executed Linux WebKit browser tests**, with one intentional WebKit-only stress-test skip; **zero failures**. The tests include the new false-guide browser regression and the existing PDF-to-ZIP acceptance cases.
- These are synthetic manufacturing-guide PDFs, not actual downloaded Panda or The Game Crafter templates. They validate behavior against known geometry, not manufacturer compliance.

### Remaining priorities
1. Obtain genuine manufacturer template files for accuracy/rejection benchmarking; test more colors, dotted lines and rounded dies without accepting ambiguous artwork decorations.
2. Validate actual imports into Tabletop Simulator, Tabletop Playground, Tabletopia, PlayingCards.io, Screentop.gg, Board Game Arena and VirtualTabletop.io. None is yet claimed as imported.
3. Exercise high-resolution multi-hundred-card ZIP generation on physical iPhone/iPad/macOS Safari and reduce archive buffering.
4. Complete GitHub Pages activation and live deployment only once repository settings allow it. Do not mistake passing tests for a deployed website.

## Cycle 14 — December 17, 2026

### Highest-impact defects repaired
- Inspected current source, previous regression results and the latest full browser workflow. Identified that camera JPEGs carrying EXIF rotation were imported sideways because pdf-lib embeds their original pixel buffers without automatically reorienting them. Added bounded little- and big-endian EXIF APP1 parsing and affine PDF placement for **all eight** standard orientations, including mirrored images, without recompressing JPEG artwork.
- Source images now compare their **displayed** dimensions after EXIF orientation, so a landscape-encoded, rotated front can match a genuinely portrait common back. Malformed or irrelevant EXIF metadata is ignored, and a later non-EXIF APP1 segment cannot erase an earlier orientation. Every image still undergoes the existing size/header checks before embedding.
- A first browser run of the new JPEG tests exposed a separate **real intermittent failure** in an existing cutline workflow: selecting artwork and a template in quick succession could leave both PDFs loaded yet skip auto-calibration. Root cause: template selection invalidated the artwork load's detection revision before the artwork became ready, while the template loader found no artwork and skipped its own calibration.
- Repaired this ordering race. Once the source becomes ready, it resumes template calibration if the template finished loading first, but suppresses automatic changes when the user has edited trim fields or selected a preset in the meantime. Added a deterministic delayed-artwork regression to cover both correct calibration and manual override.
- Updated the UI upload guidance and the web README to explain automatic camera-JPEG orientation and display-size matching.

### Verification
- [Digital Card Finisher Tests run 50122330915](https://github.com/udeudeude/PnP-o-matic/actions/runs/50122330915) **passed on implementation and documentation commit `db37952022141a1016bf5571bd60be7692f83206`**: **37/37 unit tests**, **18/18 Chromium browser tests**, and **17/17 executed Linux WebKit browser tests**, with the established Chromium-only 210-card stress test skipped in WebKit. Zero failures. The new end-to-end browser test generated a real JPEG with EXIF orientation 6 and verified all four quadrant colors, matching portrait back dimensions, transparent PNG output and the resulting PDF dimensions.
- The preceding [failed browser run 50121763064](https://github.com/udeudeude/PnP-o-matic/actions/runs/50121763064) caught the timing-dependent missing cutline calibration while **the JPEG orientation browser test itself passed**. The race was fixed and the full test matrix subsequently passed. A failed intermediate run is not counted as verification.
- The independent general CI workflow was still running at the time this entry was prepared. Its eventual result must be checked separately, and documentation-only commits should not be described as tested until their workflows complete.
- We verified neither true Apple Safari on physical devices nor manufacturer-specific real production files. Linux WebKit is a proxy, not the same as physical Apple browser testing.

### Highest-impact remaining work
1. Acquire and evaluate genuine Panda and The Game Crafter dieline files, including dashed multicolor templates and incompatible sizes, without silently accepting ambiguous artwork.
2. Conduct actual imports into Tabletop Simulator, Tabletop Playground, Tabletopia, PlayingCards.io, Screentop.gg, Board Game Arena and VirtualTabletop.io. All seven remain *format-prepared*, not proven in-service.
3. Exercise high-resolution hundreds-of-cards exports on physical iOS/macOS Safari and reduce memory held by final ZIP creation.
4. Activate GitHub Pages in repository Settings → Pages and verify a real public URL. No deployment is claimed.

## Cycle 15 — December 17, 2026

### Highest-impact defect repaired
- Reviewed the current repository and previous passing browser/unit results. Found a mobile-memory safety gap in manufacturer-template uploads: PNG/JPEG templates were decoded into browser `Image` objects **before** checking their pixel dimensions. A tiny malicious or malformed compressed file declaring a huge bitmap could trigger enormous Safari allocations before the onload-time 50-million-pixel guard ran.
- Reused the image-deck compressed-header validator for template uploads: `CardImageSource.inspectImageHeader` inspects actual PNG/JPEG dimensions and JPEG EXIF display orientation, and rejects invalid headers, zero-sized images, or images claiming more than 50 million pixels **before** `URL.createObjectURL` or browser image decoding.
- Added regression tests for valid headers, invalid and oversized PNG/JPEG headers, EXIF-displayed dimensions, plus a real-browser test proving an oversized template never reaches object-URL allocation and a valid replacement still loads. The normal PNG template detection pathway is preserved.
- Updated the guide to explain the safeguard and its limits. The change improves resistance to decompression bombs without guaranteeing safety for every malformed image or eliminating other high-resolution export-memory costs.

### Verified results
- Implementation and tests: [commit 03806e0](https://github.com/udeudeude/PnP-o-matic/commit/03806e0aa3d8748e6c3cc8f51112b2bc1951a0f5).
- [Digital Card Finisher Tests run 50134441145](https://github.com/udeudeude/PnP-o-matic/actions/runs/50134441145) passed **38/38 unit tests, 19/19 Chromium browser tests, and 18/18 executed Linux WebKit browser tests**, with one intentionally skipped WebKit-only high-card-count stress test. Zero failures. Its browser tests explicitly confirm that oversized PNG templates are rejected before `createObjectURL`, followed by successful valid-template recovery.
- [Independent general CI run 50134441221](https://github.com/udeudeude/PnP-o-matic/actions/runs/50134441221) passed, including validation, test, macOS universal build and package verification.
- Browser checks use generated fixtures. A successful Linux WebKit run is **not** a physical Apple Safari test.

### Research and remaining blockers
- Cross-checked the existing Tabletop Simulator sheet format against its [official custom-deck guidance](https://kb.tabletopsimulator.com/custom-content/custom-deck/) and the Tabletop Playground grid workflow against its [current knowledge base](https://tabletopplayground.com/knowledge-base/cards-tiles-and-tokens/). These describe supported asset layouts; no import into either actual service was executed.
- Still need genuine accessible production dielines from Panda and The Game Crafter, not merely third-party decorative card templates; real in-service imports for all seven tabletop targets; physical Apple Safari and higher-resolution stress tests; and a public GitHub Pages deployment. The Pages administration setting has previously blocked activation. No unsupported claim of compatibility or deployment is made.

## Cycle 16 — December 17, 2026

### High-impact reliability improvement
- Reviewed the export pipeline and prior successful browser/integration runs. Found that every PNG, WebP and PDF was being passed through a second ZIP DEFLATE compression, despite these payloads already using internal compression. This adds avoidable CPU work to high-resolution, multi-hundred-card exports, especially on mobile Safari.
- Changed `web/export-pipeline.js` to use per-entry ZIP `STORE` for finished PNGs, common backs, tabletop sheets/sprites, WebP images and finished PDFs. Compact CSV, JSON and text files still use ZIP DEFLATE. This follows [JSZip's documented per-entry compression override](https://stuk.github.io/jszip/documentation/api_jszip/file_data.html).
- Added an end-to-end check that parses the actual downloaded ZIP's central directory, asserting method 0 (STORE) for images/PDFs and method 8 (DEFLATE) for textual metadata, while preserving existing CRC32 checks and pixel/PDF geometry checks. Updated the user guide to describe the tradeoff: faster archive processing is expected but was not benchmarked, ZIP size can change, and ZIP assembly still buffers output in memory.

### Verification
- [Implementation and test commit 07dbe243](https://github.com/udeudeude/PnP-o-matic/commit/07dbe2437f756271157c15cb27b156f5bd8a2116) is on the main branch.
- [Digital Card Finisher Tests, run 50146444248](https://github.com/udeudeude/PnP-o-matic/actions/runs/50146444248) passed **38/38 unit tests, 19/19 Chromium browser tests, and 18/18 executed Linux WebKit browser tests**. One 210-card stress test was intentionally skipped in WebKit. No failures. The browser regression verifies the ZIP compression methods, archive integrity and existing PNG transparency/vector PDF checks.
- [Independent general CI, run 50146444494](https://github.com/udeudeude/PnP-o-matic/actions/runs/50146444494) passed, including the macOS build and packaging steps.
- These are automated browser and build results, not physical Apple Safari testing or a measured speed/memory benchmark.

### Still outstanding
1. Real Panda and The Game Crafter manufacturing templates with measured calibration accuracy and clear handling of uncertain guides.
2. Actual in-service imports for Tabletop Simulator, Tabletop Playground, Tabletopia, PlayingCards.io, Screentop.gg, Board Game Arena and VirtualTabletop.io; artwork packaging alone is not proof of compatibility.
3. Physical iPhone/iPad/macOS Safari tests and high-resolution large-deck memory limits. ZIP generation still buffers the final archive.
4. Public GitHub Pages activation and live verification; the existing repository administration setting blocked deployment. Do not claim a public site until it is live.

## Cycle 17 — December 17, 2026

### High-impact defect addressed
- Identified an expensive failure mode: geometry mismatches on a late source page (or the shared back) were discovered only after generating many earlier card PNGs, sheets, and temporary PDF data. High-resolution decks could consume substantial time and memory before producing no usable output.
- Added all-page geometry validation before creating the ZIP or rendering any card, including the shared back and per-page 50-million-pixel limit. Reports inspection progress and honors cancellation between page reads. Valid decks still use their established export path.
- Added four isolated tests for a late mismatched face, incompatible back, giant later page, and cancelled inspection. Added a Chromium/WebKit browser regression using the committed real PDF fixture files for nonzero MediaBox origin, distinct Media/Crop/Trim boxes, raster/vector output alignment, and an intentionally mixed-size PDF rejected before PNG encoding.

### Verification and limitations
- Cycle-17 baseline verification subsequently passed: [Digital Card Finisher Tests 50157870738](https://github.com/udeudeude/PnP-o-matic/actions/runs/50157870738) (42 unit, 20 Chromium, 19 Linux WebKit executed, one WebKit stress-case skip) and [general CI 50157870671](https://github.com/udeudeude/PnP-o-matic/actions/runs/50157870671) (including macOS build and packaging).
- The baseline PDF files are procedural repository fixtures, not commercial manufacturer dielines. No third-party import or physical Apple Safari check was performed.
- Pages activation and public deployment remain outstanding; the GitHub Pages workflow is still manual until site settings change.

## Cycle 18 — December 17, 2026

### High-impact precision defect repaired
- Inspected the latest source, the previous successful page-box regression, and current official tabletop documentation. Found that all-page preflight compared **rounded raster pixel dimensions only**. At 72 pixels/inch, 180.0-point and 180.2-point cards both produce 180-pixel widths, so physically mismatched pages could silently be accepted into a supposedly uniform printed PDF.
- Export now requires **finished PDF-point dimensions** to agree within 0.01 point in addition to identical integer raster dimensions. This applies to all faces and the optional shared back. The preflight also rejects nonfinite or nonpositive trim geometry before allocating ZIP data or canvases.
- Added four unit regressions for fractional-point face/back mismatches, tolerated harmless floating-point jitter, and invalid/nonfinite geometry. Expanded the actual browser PDF-fixture test with a two-page 180.0/180.2-point input, verifying rejection before image encoding in Chromium and Linux WebKit.
- The first browser attempt relied on a transient loading-status sentence and timed out in both browsers; that **test readiness check** was repaired to wait for the actual two-page preview and enabled export control. No change to the precision check was needed to resolve this test failure.

### Verification
- [Latest complete Digital Card Finisher Tests, run 50168928828](https://github.com/udeudeude/PnP-o-matic/actions/runs/50168928828) passed on [browser-test correction commit 9d0f4f2](https://github.com/udeudeude/PnP-o-matic/commit/9d0f4f228239ab76b69596380146f309e1766d1d): **46/46 unit tests, 20/20 Chromium browser cases, 19/19 executed Linux WebKit cases**, one intentional WebKit stress-test skip, zero failures. Browser tests include the exact point-precision mismatch check with real generated PDF bytes and verify no image encoding occurs before rejection.
- An earlier [run 50168427073](https://github.com/udeudeude/PnP-o-matic/actions/runs/50168427073) failed because the added browser test observed a transient status label, not because the underlying geometry behavior failed; the revised complete test matrix passed.
- The separate [macOS/general CI run 50168928709](https://github.com/udeudeude/PnP-o-matic/actions/runs/50168928709) was in progress when this entry was prepared; do not claim it passed without checking. Documentation-only commits may supersede its run.

### Unverified work and next priorities
1. Import and measure real Panda and The Game Crafter manufacturer files; test against authoritative cut geometry, including non-red or dashed dielines. Official [The Game Crafter guidance](https://help.thegamecrafter.com/article/39-templates) confirms 300 pixels/inch and one-eighth-inch cut inset, but is not a substitute for calibrating a real file.
2. Carry out in-application imports for the seven tabletop targets; formats and offline ZIP validation alone do not establish service compatibility.
3. High-resolution, hundreds-of-cards memory testing on physical iPhone, iPad and Mac Safari; ZIP assembly still buffers finished output.
4. Enable GitHub Pages in repository settings, then verify a publicly served application. Do not repeat the earlier denied Pages workflow without changed settings.


## Cycle 19 — December 17, 2026

### High-impact trim-input defect repaired
- Inspected current `main`, the previously successful cycle-18 test record, the export form and its browser acceptance suite. Found that `Number('') === 0` caused a **blank bleed or corner-radius control** to be silently accepted as zero. Clearing a field with the mobile keyboard could produce an incorrectly cropped card or square corners, without any preflight error.
- Numeric form reads now explicitly treat empty values as invalid. Existing geometry validation therefore blocks export, displays the preflight error and invalidates any previously generated ZIP while the field is incomplete. Restoring valid measurements re-enables exporting.
- Added a real PDF-to-ZIP Chromium and WebKit browser regression covering the left/right/top/bottom bleed and corner-radius fields one at a time. It first produces and verifies a finished ZIP, then clears each control and checks that export is disabled, the stale download is hidden and the warning is visible. Restoring all fields permits another completed export.

### Verification
- [Digital Card Finisher Tests run 50179060236](https://github.com/udeudeude/PnP-o-matic/actions/runs/50179060236) passed on [browser regression commit 563fd5a](https://github.com/udeudeude/PnP-o-matic/commit/563fd5a00489ca367a69dd500fb2d59d27769280): **46/46 unit tests, 21/21 Chromium browser cases, 20/20 executed Linux WebKit cases**. The one other WebKit stress case was intentionally skipped. No failures.
- This is browser integration evidence, not an actual Apple Safari-device test.
- The separate [general macOS/repository integration run 50179060227](https://github.com/udeudeude/PnP-o-matic/actions/runs/50179060227) was in progress when checked. Its result is not claimed here.

### Remaining release blockers
- Genuine manufacturer-template files and measured cutline comparison, including non-red guides.
- Actual card/deck imports into the seven named tabletop platforms.
- Physical iPhone/iPad/macOS Safari and high-resolution large-deck memory testing.
- Public GitHub Pages activation by the repository administrator followed by end-to-end site verification. The known-denied deployment workflow should not be retried without changed settings.


## Cycle 20 — December 17, 2026

### Mobile PDF-preview memory defect repaired
- Inspected current `main`, previous test results and the source/finished-card preview rendering paths. Found that PDF previews limited **width only**, while image-template previews had both width and height limits. A narrow, 14,000-point-high PDF could therefore request a temporary canvas more than 35,000 pixels tall in Safari/WebKit. This is avoidable preview memory pressure, independently of the user's selected final export resolution.
- Added a shared, validated `CardLayout.previewScale()` that bounds PDF artwork, PDF template and PNG/JPEG template preview dimensions to **850 × 1200 pixels** or less; the usual 2.5× enlargement for ordinary small pages is retained.
- Updated `web/index.html` to use the same two-dimensional bound in finished-card and source/cutline PDF preview modes. This does not reduce resolution of finished cards, PDFs, or platform assets.
- Added a unit test for extremely tall/wide pages, tiny pages and invalid dimensions. Added a real-PDF browser regression with a 180 × 14,000-point page, measuring the visible preview canvas after rendering in both finished and source modes.

### Verification
- [Implementation and tests commit dbbc73d](https://github.com/udeudeude/PnP-o-matic/commit/dbbc73d2ed015e749e45cd1d613d2468e73a433f).
- [Digital Card Finisher Tests run 50189460163](https://github.com/udeudeude/PnP-o-matic/actions/runs/50189460163) **passed all three jobs**: **47/47 unit tests, 22/22 Chromium browser tests, 21/21 executed Linux WebKit browser tests**, with the established 210-card stress test intentionally skipped in WebKit. Zero failures. Both browser engines executed and passed the new unusually tall PDF preview test.
- The independent [general integration run 50189460170](https://github.com/udeudeude/PnP-o-matic/actions/runs/50189460170) had passed its initial tests and was still building the macOS application when last checked; its final result was not yet verified.
- Browser tests include Linux WebKit but not physical Apple Safari or in-service tabletop imports. The PDF used in the new regression was generated by the test, not an actual manufacturer's die-line file.

### Remaining priorities
1. Verify genuine Panda and The Game Crafter manufacturer templates against authoritative trim/corner geometry.
2. Execute actual imports into all seven named tabletop services; preparation of assets and manifests is not a compatibility certification.
3. Measure high-resolution, multi-hundred-card exports on physical iPhone, iPad and Mac Safari, including final ZIP memory pressure.
4. Activate GitHub Pages using repository settings and independently verify the live URL before public release.

## Cycle 21 — December 17, 2026

### Board Game Arena encoder reliability
- Inspected current main, cycle-20 verification and the asset exporter. Found that when a browser's optional WebP canvas encoder calls back with null (or throws), the entire ZIP export fails, despite the documented PNG fallback. This can affect Safari/WebKit and memory-constrained devices.
- Added `encodeBgaSprite` to accept real WebP, reuse the already encoded PNG from Screentop or Tabletop Playground, accept a browser's automatic PNG fallback, or explicitly retry PNG after a null/throwing WebP encoder. A failing PNG encoder still aborts honestly rather than writing invalid artwork.
- Added six unit tests covering normal WebP, automatic PNG, null WebP, throwing WebP, existing PNG reuse, and total encoder failure.
- Added a complete browser PDF-to-ZIP regression that deliberately makes WebP encoding return null, then inspects the resulting Board Game Arena sprite name, PNG signature and archive manifest in Chromium and Linux WebKit.

### Verification
- [Digital Card Finisher Tests run 50198544982](https://github.com/udeudeude/PnP-o-matic/actions/runs/50198544982) **passed all three jobs on commit bcc47ede**: 53/53 unit tests, 23/23 Chromium browser tests, and 22/22 executed Linux WebKit tests, with one intentional WebKit-only stress-test skip. Zero failures. The new full browser regression deliberately forced WebP encoding to return null and verified the Board Game Arena PNG sprite's actual bytes, filename and archive manifest in both engines.
- [General CI run 50198545020](https://github.com/udeudeude/PnP-o-matic/actions/runs/50198545020) **passed** on the same commit, including Swift tests, the universal macOS build and package verification.
- The [implementation and browser regression commit](https://github.com/udeudeude/PnP-o-matic/commit/6753df066dc5c5fee1db2282b25f06faca1cf005) and [test-matrix registration commit](https://github.com/udeudeude/PnP-o-matic/commit/bcc47ede831ebab301c1ab1854cc7cbc10713312) are on main. No actual Board Game Arena Studio import or physical Apple Safari device test has been conducted.
- Previous cycle-20 general CI [run 50189952096](https://github.com/udeudeude/PnP-o-matic/actions/runs/50189952096) also completed successfully, including the macOS build and packaging.

### Remaining release blockers
- Genuine manufacturer templates and measured cutline accuracy; imports in each of the seven tabletop services; physical Apple Safari and high-resolution multi-hundred-card memory testing; and administrator activation of GitHub Pages with a verified live site.

## Cycle 22 — December 17, 2026

### Board Game Arena integration defect repaired
- Inspected the passing cycle-21 WebP/PNG fallback and official Board Game Arena Studio guidance. Previous exports lacked usable CSS sprite declarations: users had to manually compute exact offsets for every face across possibly many grids, risking displaying incorrect cards.
- Export now generates `board-game-arena/sprites.css`, with face-specific classes, correct percentage positioning for single-row/column and multi-sheet grids, and references to the actual PNG/WebP extension. The manifest records the stylesheet location.
- Added four Node mapping and rejection tests plus actual PDF-to-ZIP browser assertions for normal encoding and forced PNG fallback. Updated the integration instructions. The stylesheet is prepared source, not an actual Board Game Arena import or playable game.

### Verification and remaining blockers
- [Digital Card Finisher Tests run 50206305690](https://github.com/udeudeude/PnP-o-matic/actions/runs/50206305690) completed successfully on [cycle-22 implementation commit 2244f44](https://github.com/udeudeude/PnP-o-matic/commit/2244f44c688e65e7cd08b7369ca2e6eaa730f021): **57/57 Node unit tests**, **23/23 Chromium browser tests**, **22/22 executed Linux WebKit browser tests**, with one intentional WebKit stress-test skip and zero failures. The browser suite checks the actual generated ZIP for CSS naming and correct PNG fallback.
- [General CI run 50206306208](https://github.com/udeudeude/PnP-o-matic/actions/runs/50206306208) passed on that commit, including tests, the universal macOS application build and package verification. Linux WebKit does not replace a physical Apple Safari device test.
- Official [BGA Studio CSS guidance](https://doc.studio.boardgamearena.com/framework-documentation/front-end/game-interface-stylesheet/) requires project-root CSS and artwork in `img/`.
- Genuine manufacturer templates and measured calibration, actual third-party imports, physical Apple Safari and high-resolution large-deck memory tests, and public GitHub Pages activation remain unverified.

## Cycle 23 — December 17, 2026

### High-resolution shared-back memory defect repaired
- Inspected current main, the completed cycle-22 CI record and the output paths. Found that a high-resolution shared back remained decoded for the duration of a tabletop export, then received a second *full-resolution* opaque canvas and an unused print-resolution PNG encode even when Finished cards was deselected. Placeholder backs were also allocated at the complete print resolution. On mobile devices the extra canvases could be hundreds of megabytes.
- Platform-specific backs are now opaque PNGs bounded to **2048 pixels on the longest side**, with proportional scaling. For platform-only exports, an actual shared back is rendered at the bounded scale to begin with; no unnecessary high-resolution transparent PNG is encoded. When Finished cards is selected, the full-resolution, alpha-preserving `individual-cards/shared-back.png` is still produced separately, and tabletop copies are downsampled. Tabletopia-only and VirtualTabletop-only packs no longer include an unused transparent shared-back copy.
- Added pure dimension tests, including landscape/portrait, tall/thin and invalid dimensions; added a complete 600-pixel-per-inch browser PDF-to-ZIP test asserting a properly opaque, bounded Tabletop Simulator and Board Game Arena back and absence of unnecessary print-resolution encoding. Extended the selective Tabletopia pack test to assert no unused shared-back PNG. Updated the user guide and platform guide.
- This reduces avoidable decoded canvas and encoding work. The reduction has **not** been benchmarked on physical Apple devices, and card faces, atlases and final in-memory ZIP assembly remain potential memory bottlenecks.

### Verification
- [Digital Card Finisher Tests run 50214326465](https://github.com/udeudeude/PnP-o-matic/actions/runs/50214326465) passed at [commit 679ee2c](https://github.com/udeudeude/PnP-o-matic/commit/679ee2c6b48ebd2845f77d748d0eac403f767ab2): **58/58 Node unit tests, 24/24 Chromium browser tests, 23/23 executed Linux WebKit tests**, one intentional WebKit stress-test skip, zero failures. Both browser engines passed the new 600-pixel-per-inch shared-back PDF-to-ZIP regression.
- The independent general [CI run 50214326522](https://github.com/udeudeude/PnP-o-matic/actions/runs/50214326522) was still building the macOS application at the time of this entry. Its result is not claimed until independently checked. Documentation commits may supersede that run.
- This is not physical macOS/iPhone/iPad Safari testing or evidence that any of the seven tabletop services successfully imported a deck.

### Remaining release blockers
1. Calibrate with genuine downloaded production files from [Panda's official PDF template generator](https://pandagm.com/generator/) and [The Game Crafter](https://help.thegamecrafter.com/article/39-templates), checking measured cut geometry.
2. Perform direct imports into Tabletop Simulator, Tabletop Playground, Tabletopia, PlayingCards.io, Screentop.gg, Board Game Arena and VirtualTabletop.io.
3. Test high-resolution, multi-hundred-card decks on actual Apple Safari devices, including final ZIP buffering limits.
4. Activate GitHub Pages in repository settings and verify the public application. The existing denied deployment workflow must not be retried without changing its Pages settings.
