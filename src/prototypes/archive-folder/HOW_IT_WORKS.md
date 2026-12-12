# Archive Folder

## What It Does

Interactive 3D frosted archive folio holding two scalloped postage stamps that peek out on fine-pointer hover, respond to pointer-driven 3D tilt, and fan outward when opened. Includes three theme-aware finish swatches and a DialKit control panel for tuning glass blur, hinge angles, timing, and fan spread.

## Architecture

```
[Pointer / Keyboard / DialKit]
            │
            ▼
  ArchiveFolderPrototype (client state: isOpen, finish, DialKit knobs -> CSS vars)
            │
            ├──▶ ArchiveFolderStage (@ui-sdk/react Toggle + preserve-3d folio)
            │         ├── folderBack (solid matte rear cover)
            │         ├── stampSecondary & stampPrimary (inline SVG scalloped silhouettes)
            │         │        ▲
            │         │   public/prototypes/archive-folder/stamp-*.jpg (swappable assets)
            │         └── folderFront (backdrop-filter frosted hinged cover)
            │
            ├──▶ FinishSwatchGroup (@ui-sdk/react RadioGroup: accent / vermilion / obsidian)
            └──▶ DialRoot (bottom-right, persisted to localStorage)
```

## Frontend / API

- **Client-only rendering**: zero backend routes; stamp artwork is served as optimized static JPEGs from `public/prototypes/archive-folder/stamp-*.jpg` and exposed via `DEFAULT_ARCHIVE_STAMPS` / `stamps` prop for one-line asset swapping.
- **State**: `isOpen` (controlled `Toggle`), `finish` (`"obsidian" | "accent" | "vermilion"`, controlled `RadioGroup`), pointer `tilt` (`rotateX`/`rotateY`, reset on open or leave), and persisted `DialKit` knobs mapped to CSS custom properties (`--folio-duration`, `--folio-blur`, `--folio-front-opacity`, `--folio-peek-angle`, `--folio-open-angle`, `--folio-spread`).
- **Keyboard & Accessibility**: `Enter`/`Space` toggles the folio open or closed via `@ui-sdk/react/toggle`; arrow keys cycle finishes inside the `@ui-sdk/react/radio` `RadioGroup` with a single tab stop; `prefers-reduced-motion: reduce` disables 3D tilt and sweeps.
- **Responsive**: renders at full `320×400` scale on desktop (`>= 768px`) and scales geometry + perspective proportionally via `--folio-scale` (`0.64` below `768px`, `0.6` below `380px`) with a GPU-composited `translate3d` shift when open. `.folderAssembly` keeps flat stacking (`transform-style: flat`) with direct `perspective` (`1200px` / `768px` / `720px`) while `.folderFront` stays above the stamps in an invariant `z-index` stack (`folderBack: 1`, `stampSecondary: 10`, `stampPrimary: 20`, `folderFront: 40`) and decouples its rotating plane from `.folderFrontSurface`'s `backdrop-filter` and `background-color`, so iOS Safari preserves true 3D cover foreshortening with zero mid-transition z-index popping or surface opacity flashes. Stamp perforations are rendered as an exact vector SVG path (`stamp-silhouette.ts`) with static `drop-shadow` filters so only `transform` animates and repeating CSS mask tiles cannot shift phase mid-transition in WebKit.

## Key Dependencies

- `@ui-sdk/react/toggle` and `@ui-sdk/react/radio` (accessible toggle and radio group primitives)
- `dialkit` (`DialRoot`, `useDialKitController` for live parameter tuning, randomize, reset, and persistence)
- `next-themes` (`useTheme` to synchronize the DialKit panel with light/dark Appearance)

## Component Tree

```
PrototypePage (RSC: src/app/[locale]/(skill-hunter)/skill-hunter/[slug]/page.tsx)
└── ArchiveFolderPrototype (client: src/prototypes/archive-folder/archive-folder-prototype.tsx)
    ├── ArchiveFolderStage (archive-folder-stage.tsx)
    │   └── Toggle (@ui-sdk/react/toggle)
    │       ├── folderBack
    │       ├── stampSecondary (SVG scalloped silhouette + artwork)
    │       ├── stampPrimary (SVG scalloped silhouette + artwork)
    │       └── folderFront (frosted cover + title + hairlines)
    ├── FinishSwatchGroup (finish-swatch-group.tsx)
    │   └── RadioGroup / Radio (@ui-sdk/react/radio)
    └── DialRoot (dialkit)
```

## Error Handling

- Pointer tilt math guards against zero-sized bounding rects and disables itself on non-mouse pointers or when `prefers-reduced-motion: reduce` is active.
- `DialKit` persistence errors are isolated inside the library; finish changes validate against the known `FolioFinishId` union.

## File Structure

- `src/prototypes/archive-folder/metadata.ts` — English prototype metadata
- `src/prototypes/archive-folder/types.ts` — finish, stamp, knob, and tilt types
- `src/prototypes/archive-folder/data.ts` — swappable `DEFAULT_ARCHIVE_STAMPS`, copy, finishes, default knobs
- `public/prototypes/archive-folder/stamp-tokyo-bay.jpg`, `stamp-autumn-ginkgo.jpg` — original vintage Japanese stamp illustrations
- `src/prototypes/archive-folder/folder-motion.ts` — pure pointer tilt, CSS variable builder, random preset generator
- `src/prototypes/archive-folder/stamp-silhouette.ts` — exact SVG path generator for scalloped stamp perforations
- `src/prototypes/archive-folder/archive-folder.module.css` — 3D transforms, frosted blur, SVG stamp layout, site-token finishes, mobile scaling
- `src/prototypes/archive-folder/archive-folder-stage.tsx` — interactive 3D folio trigger and layers
- `src/prototypes/archive-folder/finish-swatch-group.tsx` — 3-finish swatch radio group
- `src/prototypes/archive-folder/archive-folder-prototype.tsx` — thin entry component wiring state and DialKit
- `src/prototypes/archive-folder/HOW_IT_WORKS.md` — this document
