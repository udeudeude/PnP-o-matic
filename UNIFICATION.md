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

## Current engineering status (19 December 2026)

- The shared browser/Mac WebKit print surface maps alternating, half-deck and separately selected front/back PDFs or image collections into duplex pairs. One separate back repeats on all fronts; multiple backs pair in order and missing backs remain blank. Distinct per-card backs now export to print and digital, with actual back assets and explicit limitations for single-back tabletop platforms.
- The browser now exports vector-preserving nine-up PDF sheets using a portable JavaScript layout/print module. Letter/A4, portrait/landscape, long/short-edge duplex mirroring, quantity expansion and margin/full-sheet cut guides have source tests and browser acceptance tests. This is distinct from the existing small contact-sheet export.
- The browser's nine-up exporter currently uses **finished/trimmed card faces**, not extended original source bleed. The native editor's 0/3 mm bleed gutters, PDF page-box choices, separate/alternating/halves import, fully editable slot grid, and editable project files must still be migrated. Do not claim print parity from geometry tests alone.
- A separate, **non-replacing preview target** `PnPUnifiedMacHost` has been introduced. It hosts the exact browser HTML and JavaScript modules inside a native Mac WebKit window, with file selection, preview windows and native save dialogs. The original Mac executable and installer remain intact; this preview is not a replacement until on-device WebKit behavior and missing native-editor features are verified.
- The shared browser/Mac WebKit interface now includes an editable deck order: drag or arrow-based rearrangement, paired or independent front/back moves, remove cards, Undo/Redo (50 steps), and paginated rows. Printing and digital export consume the same edited front order in single-sided/shared-back mode. Source-face identities retain quantity overrides when moved. Independent per-card backs now export as individually mapped PNGs, while unsupported tabletop single-back assignments remain manual. This editor is not yet the full native slot editor.
- **Editable portable projects (19 December 2026):** The shared browser and Mac preview can now save/reopen a self-contained ZIP containing normalized PDF source artwork, current card order and pair assignments, original source identities, quantities, output settings, and any selected manufacturer template. A reopened project is editable, not merely an export. The portable ZIP is **not** the native legacy `.pnpomatic` project format; direct import of legacy native projects, original external-file relinking, full slot copy-fill behavior and persistent Undo history across restarts remain outstanding. Chromium/WebKit end-to-end ZIP save/reopen and JavaScript roundtrip tests passed. The native unified preview has passed macOS build and packaging checks, but interaction on the user's Mac remains unverified.
- The existing native AppKit engine and browser JavaScript engine still coexist. The unified Mac preview executes the browser engine; the legacy Mac editor has not been migrated to it yet.
- Browser PNG/PDF/ZIP/folder imports and digital/tabletop exports continue to be tested. High-resolution shared platform backs now scale instead of cropping, and placeholder-back artwork remains centered. Shared deck-order editing with copy overrides has passed Chromium/WebKit browser acceptance tests (19 December 2026); the unified Mac preview built successfully. Live device/real-printer validation is still missing.
- The browser loads JavaScript libraries from an external content delivery network; no claim of fully offline usage on either access path is warranted.
- Manufacturer templates are suggestions rather than guaranteed trim geometry. Actual third-party platform imports, physical duplex registration, complete native project editing on the shared surface and Mac WebKit download/file-picker behavior require hands-on verification.

## Next integration priorities

1. Verify and harden the new Mac WebKit build and actual file import, PDF preview, Blob download and ZIP export; never remove the original Mac editor to make this milestone look complete.
2. Add full slot replacement and selected-source copy-fill behavior to the shared card editor; the native-style **fill missing backs from previous** operation is now implemented. Harden distinct-back assets for tabletop platforms, while clearly requiring manual setup when a platform only supports one common back.
3. Bridge the existing native `.pnpomatic` project format to the portable ZIP model (including relinking and native-only project settings), migrate remaining advanced slot behaviors and true source-bleed printing, and add cross-platform fixture comparisons. Portable ZIP save/reopen already works in browser acceptance tests; do not mistake it for full legacy native project compatibility.
4. Consolidate user-facing controls only after the corresponding capabilities really work in both environments.

- **Individual digital backs (cycle 8):** Paired sources (alternating, split, or separate files) can now produce digital ZIPs as well as duplex print PDFs. The ordered deck supplies back-page references and quantities to both exporters. For decks with different backs, the ZIP stores `individual-backs/back-NNN.png`, pairs them in `card-map.csv` and `manifest.json`, and preserves matching source pages in the trimmed vector PDF. Unmatched cards remain without backs. Repeated single backs still use the shared-back path. Platform packs retain existing grids, but their `back.png` is **only a placeholder** when a deck has distinct backs: individual-back assignment or deck splitting remains manual; no unsupported direct third-party import is claimed. Back images count toward memory preflight. New browser pixel checks cover distinct backs and digital-only alternating pages; on-device verification remains outstanding.

- **Visual card arrangement (cycle 9):** The shared browser/Mac WebKit card list now creates small thumbnails for the visible front and back of each card, with independent buttons that open the correct source page in the full preview. The images follow paired and independent ordering changes and Undo/Redo; an 80-page cache is cleared when the source changes. Rendering is deferred until the editor opens and stale renders are ignored. Browser regressions inspect actual front/back pixels and ordering; the original native Mac editor remains unchanged. Physical Mac and printer verification remain separate release gates.

- **Blank-back filling (cycle 10):** The shared editor provides a one-click **Fill blank backs** command only when a preceding back can supply artwork to a missing back. It copies the most recent previous back forward, preserving leading blanks and explicit intervening backs. The operation changes the canonical deck with a single Undo step, works with saved portable projects, and feeds the same print/digital export pipeline. JavaScript and browser acceptance tests include the pairing and actual duplex artwork. This is not yet arbitrary per-slot copy/replacement or native `.pnpomatic` compatibility; on-device verification remains outstanding.
