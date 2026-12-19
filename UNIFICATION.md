# PnP-o-matic unification acceptance contract

**Product decision:** one application, one task-oriented interface, one shared card-processing engine, accessible from a browser and from a Mac. No release of a replacement may remove a useful feature of either existing implementation.

## Verified source inventory (18 December 2026)

This is an **inventory of code and documented behavior**, not evidence that every feature works on a real device. Native and browser engines are *currently separate*. Browser's nine-per-page **contact sheet is not equivalent** to the Mac's duplex-ready, full-size imposition.

| Capability to retain | Mac baseline | Browser baseline | Unified release requirement |
| --- | --- | --- | --- |
| Sources | Multi-page PDF; images readable by ImageIO; per-slot drag/drop | Single PDF; multiple PNG/JPEG; ZIP and folder import | All source types supported where the platform permits; natural filename sorting and explicit errors |
| Front/back import | Separate files, alternating pages, half-and-half, repeat one back, fill missing backs from previous | Last PDF/image as common back; named `back.png` and `shared-back.png` | Expose both import families without implying a common back is the only option |
| Editing | Rearrange paired or separately, locked pairing, clear, Option-drag copy-fill, Undo/Redo | Source ordering and duplicate quantities; no full card-slot editor | Preserve Mac card-level editing in both browser and Mac |
| Save work | Editable `.pnpomatic` project; relative paths, relinking, unsaved-changes prompts | Downloadable exported ZIP; no editable project | Save and reopen editable projects, including placement and output settings |
| Printed sheets | Exact 3 × 3 print PDF; duplex front/back mirroring by selected flip edge | Nine-per-page **contact sheet** only | Genuine duplex-ready nine-up print output from shared engine, not merely a contact sheet |
| Page setup | Letter/A4, portrait/landscape, card size presets and custom sizes | Contact sheet fixed to US Letter | Retain paper, orientation, card sizes, real-size warnings |
| Print control | Cut marks at margins or full page; 0/3 mm bleed gutters, page-box selection; proportional Fit/Fill | Manufacturer-aware trim and rounded corners; independent bleed measurements | Preserve both print marks/bleed modes and finished-card trimming |
| Preview | Paired nine-slot sheets, linked highlights, exact PDFKit output preview | Cut overlays, actual finished-card preview, before/after modes | Both preview families available without requiring separate imports |
| Finished cards | Not present | Transparent rounded PNGs, vector-clipped trimmed PDF, contact sheet | Retain original resolution, transparency, PDF vectors where supported |
| Virtual tabletop exports | Not present | Tabletop Simulator, Tabletop Playground, Tabletopia, Screentop, Board Game Arena, PlayingCards.io, VirtualTabletop.io | All existing platform packs, selected independently, with current limitations clearly described |
| Quantities | One instance per deck position | Default copies and per-face overrides | Copies and source card identities retained across *all* outputs |
| Reliability | Core Swift unit and generated-PDF tests; macOS 11+ build and universal packaging | Node planning tests and Chromium/Linux WebKit acceptance tests | Both old test suites stay green; import/export end-to-end regression tests in both environments |

## Migration sequencing and gates

1. **Stabilize the baseline.** Keep the native release path untouched, repair browser regressions, and add automated coverage for ZIP, folder, and progressive disclosure.
2. **Specify canonical deck/project model.** Cards have stable identities, ordered fronts and backs, copy counts, page-box and trim metadata, source references, and edit history. Importers are adapters; print and digital exporters must consume the *same deck*.
3. **Unify processing.** Choose a browser-executable engine that the Mac host can run without different rendering algorithms. Port existing native imposition geometry with golden duplex fixtures before changing the Mac UI.
4. **Unify workflow.** Upload → identify card organization → choose any combination of print / finished cards / online tabletop → inspect → export. Avoid presenting choices that cannot actually be completed.
5. **Mac parity.** Host the same interface and engine within a Mac application, preserving native project files, filesystem conveniences, exact preview and familiar shortcuts where possible.
6. **Release gate.** Run old and new fixture suites, test physical long/short-edge duplex registration and actual macOS Safari/WebKit, exercise editing and Save/Reopen, and verify third-party imports separately before claiming compatibility. Leave old working releases available.

## Critical preservation tests

- Print 1, 8, 9, 10, 17, 54, and 55 cards; front-only and duplex; Letter/A4; portrait/landscape; both duplex flip edges.
- Verify mirrored *positions*, never mirrored artwork; no overlap when 3 mm bleed is enabled; printable trim segments match preview.
- Exercise all native import formats, pairing/rearrangement/clear, Undo/Redo, repeat-back behavior, editable project round-trips and missing-artwork relinking.
- Exercise browser PDF/images/ZIP/folder, selected export targets, quantity overrides, back detection, transparency, PDF vector clipping and output memory limits.
- Check error and cancellation recovery without stale previews or downloadable assets; use a narrow touch viewport and keyboard navigation.
- Compare browser and Mac outputs for the same canonical deck, not merely similar-looking screenshots.

## Current known limitations

- Two engines and interfaces remain. No shared-engine parity can yet be claimed.
- Browser contact sheet does not implement native print layout, paper choices, precise cut guides, or mirrored duplex backs.
- Mac app does not yet contain the digital finishing or platform exporters.
- The web app loads external libraries on first visit; full offline behavior is not established.
- Manufacturer templates are suggestions rather than guaranteed trim geometry; direct third-party imports and real-device printer registration require testing.
- Preserve the current native code and installer while implementing replacements. Do **not** delete working features or assert that a visually simplified interface is feature parity.
