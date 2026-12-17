# Digital Card Finisher: deployment and operation

The implementation lives in `web/` alongside the existing macOS utility. It is a static site: no server-side processing or user account is needed.

## One-time GitHub Pages activation (repository administrator)

The GitHub Actions token cannot create the Pages site for this repository. A real deployment attempt on December 17, 2026 failed at `actions/configure-pages@v5` with `Resource not accessible by integration`. This is a repository setting/permission issue, not evidence of successful deployment.

1. Open [PnP-o-matic Pages settings](https://github.com/udeudeude/PnP-o-matic/settings/pages).
2. Under **Build and deployment**, choose **GitHub Actions** as the source. This creates/enables Pages with the necessary repository permission.
3. Open [Actions: Deploy Digital Card Finisher](https://github.com/udeudeude/PnP-o-matic/actions/workflows/web-pages.yml) and choose **Run workflow**.
4. Check the deployment job and the URL it reports. The anticipated URL is `https://udeudeude.github.io/PnP-o-matic/`; do not assume it exists before the job succeeds.
5. Deployment is manual until the first Pages site has been enabled and its workflow verified. Do not repeatedly run a known-failing workflow.

## Using the web app

1. Choose artwork PDF (one card per page).
2. Optional: select a PDF, PNG, or JPEG template. The app checks for explicit PDF TrimBox metadata, then can examine red/magenta cut outlines on a single-card, same-sized PDF template or aspect-matched PNG/JPEG template. Rounded arcs can provide a tentative corner-radius estimate. Both operations require visual verification, and neither claims to understand arbitrary die-cuts.
3. Alternatively, select a manufacturer preset or enter exact bleed and corner radius manually.
4. Switch between **finished card**, **source with cut-line overlay**, and **template** before exporting.
5. If the final page is a shared back, choose that option. Otherwise Tabletop Simulator receives a clearly marked placeholder back. Set **Default copies per face** and optionally supply pairs such as `1:3, 5:2` to override quantities for individual faces. The app validates indices, quantities and total deck size before enabling export.
6. Export ZIP. A **Cancel export** button stops between card renders and before final assembly (an active render or ZIP compression must finish before cancellation takes effect). If Safari does not begin the delayed download automatically, use the persistent **Download finished ZIP** link. It contains a one-card-per-page PDF, a contact sheet PDF, transparent rounded PNGs, platform assets, a Tabletop Simulator texture sheet and back, a manifest and instructions.

Panda standard cards use 3 mm bleed and 2.5 mm corner radius according to the [Panda Design Guidebook](https://pandagm.com/tool_file/design-guidebook/#page=17). The Game Crafter's [template documentation](https://help.thegamecrafter.com/article/39-templates) specifies a cut line 1/8 inch from the artwork edge; verify the radius for the particular component.

## Accuracy and platform limits

- Red/magenta detection is only a candidate outline. It does not replace the manufacturer's actual die geometry.
- Source PDF pages rotated 0, 90, 180, or 270 degrees are supported in both raster and vector output, with display-oriented bleed controls. A nontrivial CropBox is supported: the exporter intersects CropBox with MediaBox, trims within that visible rectangle, and preserves vector commands. Browser pixel-alignment tests exercise all four rotations and differing page boxes.
- PDF output retains original vector artwork inside a rounded clipping path. Its PDF page boundary remains rectangular; PNG corners have true alpha transparency.
- Tabletop Simulator card sheets reserve the last grid cell for its hidden face and stay within 4096 pixels per side. Face order is preserved even when card copies differ.
- Other tabletop platform folders contain image assets, *not* playable game packages. Board Game Arena requires development of game logic independently.
- Browser integration tests run in Chromium and Linux WebKit. Linux WebKit is not physical iPad/iPhone Safari; hardware testing remains a separate acceptance milestone.
- A bad replacement artwork PDF does not leave the preceding valid document available for accidental export. Upload a valid PDF to recover.
