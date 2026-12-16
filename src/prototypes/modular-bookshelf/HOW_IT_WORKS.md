# Modular Bookshelf

## What It Does

Interactive front-elevation 606 universal shelving system paired with a categorized reading list. Six modular bays in alternating 912mm wide and 667mm narrow proportions hold vertically typeset book spines with paper, hardcover, cloth, and creased-spine lighting, a sticky/bottom-sheet detail drawer with procedural Swiss-editorial covers, full keyboard navigation across shelves, and live DialKit tuning controls.

## Architecture

```
[Pointer / Keyboard / DialKit]
            │
            ▼
  ModularBookshelfPrototype (@ui-sdk/react Tabs + client state: view, selectedId, DialKit knobs)
            │
            ├──▶ TabsPanel ("shelf") ──▶ BookshelfWall
            │         ├── 6× Bay (912:667 paired on ≥601px, stacked on mobile)
            │         │     ├── ETrackRail (front-elevation SVG with channels, ribs, screws)
            │         │     ├── BookSpine[] (@ui-sdk/react Toggle + vertical-rl typography)
            │         │     ├── Bookend (bent steel on narrow right bays)
            │         │     ├── ShelfLabel (clipped category card)
            │         │     └── FoldedShelfTray (folded sheet SVG with pins, cheeks, lip shadow)
            │         └── BookDetailsDrawer (sticky desktop / fixed mobile sheet + BookCover)
            │
            ├──▶ TabsPanel ("list") ──▶ ReadingListView
            │         └── 6× Category Section ──▶ BookCover + bibliographic metadata
            │
            └──▶ DialRoot (bottom-right, live CSS custom property knobs, persisted to localStorage)
```

## Frontend / API

- **Client-only rendering**: zero backend routes; library entries live in `DEFAULT_LIBRARY_BOOKS` (swappable via the `books` prop on `ModularBookshelfPrototype`). Each entry supports an optional `coverSrc` + `coverCrop` for drop-in cover artwork, falling back to deterministic procedural SVG covers (`BookCover`).
- **State & Controls**:
  - `view` (`"shelf" | "list"`, controlled `@ui-sdk/react/tabs` with gliding `TabsIndicator`).
  - `selectedId` (`string | null`): clicking a spine opens its detail drawer and lifts the book; clicking the selected spine again or pressing `Escape` closes it.
  - `DialKit` exposes `scale`, `leanAngle`, `selectLift`, `spineGap`, `shadowDepth`, and `surface` (`"adaptive"` following site Appearance vs `"gallery"` light plaster), plus `Pick Random Book`, `Randomize`, and `Reset`, persisted under `skill-hunter:modular-bookshelf:knobs`.
- **Keyboard & Accessibility**:
  - `TabsList` supports Left/Right arrow navigation between Shelf and List views.
  - Book spines use `@ui-sdk/react/toggle` (`aria-pressed`) with roving `ArrowLeft`, `ArrowRight`, `Home`, `End`, and `Escape` across `shelfOrder`; when details are open, arrow keys advance the detail drawer live.
  - `prefers-reduced-motion: reduce` disables spine lift and tab indicator transitions.
- **Responsive**:
  - Mobile (`≤600px`): bays stack in a centered `300px` column (`--s-base: 0.68`, stepping down to `0.63` below `375px` and `0.55` below `360px`); selected details render as a fixed bottom sheet with safe-area padding and `44×44px` close target.
  - Desktop (`≥601px`): bays pair side by side at exact `912 : 667` flex ratios overlapping `-13px` across a shared center E-Track rail (`--s-base: 0.62` up to `0.76` at `≥660px`); at `≥700px` the wall bleeds `18px` past the `600px` text column so outer rails align flush with the text margins.

## AI Usage

None. All spine typesetting, book packing, and cover layouts are computed deterministically on the client.

## Key Dependencies

- `@ui-sdk/react/tabs`, `@ui-sdk/react/toggle`, `@ui-sdk/react/button` (accessible tabs with sliding indicator, pressed-state book toggles, and close action)
- `lucide-react` (`X`, `ArrowUpRight`)
- `dialkit` (`DialRoot`, `useDialKitController` for live shelf geometry and surface controls)
- `next-themes` (`useTheme` to synchronize the DialKit panel with site Appearance)

## Component Tree

```
PrototypePage (RSC: src/app/[locale]/(skill-hunter)/skill-hunter/[slug]/page.tsx)
└── ModularBookshelfPrototype (client: modular-bookshelf-prototype.tsx)
    ├── Tabs (@ui-sdk/react/tabs)
    │   ├── TabsList + TabsTab ("Shelf" | "List") + TabsIndicator
    │   ├── TabsPanel ("shelf") ──▶ BookshelfWall
    │   │   ├── ETrackRail
    │   │   ├── BookSpine (@ui-sdk/react/toggle)
    │   │   ├── FoldedShelfTray
    │   │   └── BookDetailsDrawer (BookCover + @ui-sdk/react/button)
    │   └── TabsPanel ("list") ──▶ ReadingListView
    │       └── BookCover
    └── DialRoot (dialkit)
```

## Error Handling

- Books with unknown categories fall back to the final bay; audio volumes without explicit spine designs synthesize deterministic, non-overlapping multi-line spine dimensions via `synthesizeAudioSpine`.
- `Pick Random Book` guards against empty catalogs; `DialKit` surface values validate against `"adaptive" | "gallery"`.

## File Structure

- `src/prototypes/modular-bookshelf/metadata.ts` — English prototype metadata
- `src/prototypes/modular-bookshelf/types.ts` — book, spine, bay, and knob types
- `src/prototypes/modular-bookshelf/data.ts` — swappable `DEFAULT_LIBRARY_BOOKS`, `SHELF_CATEGORIES`, `DEFAULT_SHELF_KNOBS`
- `src/prototypes/modular-bookshelf/spine-layout.ts` — pure hash, procedural audio spine typesetting, bay packing, CSS var builder, and randomizer
- `src/prototypes/modular-bookshelf/shelf-hardware.tsx` — front-elevation SVG `ETrackRail` and `FoldedShelfTray`
- `src/prototypes/modular-bookshelf/book-cover.tsx` — swappable cover image + deterministic Swiss-editorial SVG cover renderer
- `src/prototypes/modular-bookshelf/book-spine.tsx` — interactive vertical-typeset spine toggle with binding lighting
- `src/prototypes/modular-bookshelf/book-details-drawer.tsx` — sticky desktop / fixed mobile book details drawer
- `src/prototypes/modular-bookshelf/reading-list-view.tsx` — categorized reading list panel
- `src/prototypes/modular-bookshelf/modular-bookshelf.module.css` — 606 wall geometry, material tokens, spine lighting, and responsive layout
- `src/prototypes/modular-bookshelf/modular-bookshelf-prototype.tsx` — thin entry component wiring Tabs, keyboard nav, and DialKit
- `src/prototypes/modular-bookshelf/HOW_IT_WORKS.md` — this document
