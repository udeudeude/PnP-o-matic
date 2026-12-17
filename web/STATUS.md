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
