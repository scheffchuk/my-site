# Archive Folder

## What It Does

Interactive 3D frosted archive folio built with Motion (`motion/react`) holding two scalloped postage stamps that peek out on fine-pointer hover, track pointer-driven 3D spring tilt with zero React re-renders, and fan outward with staggered spring physics when opened. Includes three theme-aware finish swatches with a `layoutId` gliding selection ring and a DialKit control panel with a live spring/easing curve editor.

## Architecture

```
[Pointer / Keyboard / DialKit]
            │
            ▼
  ArchiveFolderPrototype (MotionConfig + client state: isOpen, finish, DialKit knobs)
            │
            ├──▶ ArchiveFolderStage (@ui-sdk/react Toggle + motion/react springs)
            │         ├── folderSlot (motion.div: responsive open shift)
            │         └── folderAssembly (motion.div: useMotionValue + useSpring 3D tilt)
            │                   ├── folderBack (solid matte rear cover)
            │                   ├── stampSecondary & stampPrimary (motion.div + SVG silhouettes)
            │                   │        ▲
            │                   │   public/prototypes/archive-folder/stamp-*.jpg (swappable assets)
            │                   └── folderFront (motion.div hinged frosted cover)
            │
            ├──▶ FinishSwatchGroup (@ui-sdk/react RadioGroup + motion.button + layoutId ring)
            └──▶ DialRoot (bottom-right, live spring/easing control, persisted to localStorage)
```

## Frontend / API

- **Client-only rendering**: zero backend routes; stamp artwork is served as optimized static JPEGs from `public/prototypes/archive-folder/stamp-*.jpg` and exposed via `DEFAULT_ARCHIVE_STAMPS` / `stamps` prop for one-line asset swapping.
- **Motion & State**:
  - `isOpen` (controlled `Toggle`), `finish` (`"obsidian" | "accent" | "vermilion"`, controlled `RadioGroup`), and fine-pointer `isHovered` / `hoveredStamp` drive `computeFolioTargets` for cover `rotateY`, stamp `x`/`y`/`rotate`/`scale`, and mobile `slotX`. Clicking outside the folder on the stage backdrop closes an open folio while leaving finish swatches and DialKit interactions unobstructed.
  - Pointer tilt writes directly to `useMotionValue(0)` + `useSpring(..., TILT_SPRING)` on `.folderAssembly` (`rotateX`/`rotateY`), avoiding React re-renders on `pointermove` and smoothly springing back to neutral on leave or open.
  - Opening staggers cover (`0ms`) → primary stamp (`35ms`) → secondary stamp (`70ms`); closing tucks stamps immediately (`0ms`) while the cover follows (`35ms`).
  - DialKit exposes a native `TransitionConfig` spring/easing editor (`motion`) alongside `frostedBlur`, `coverOpacity`, `peekAngle`, `openAngle`, `tiltStrength`, and `stampSpread`, persisted under `skill-hunter:archive-folder:motion`. Clicking outside the DialKit panel (guarded against slider/panel drags originating inside DialKit) collapses it via `controller.setOpen(false)`.
  - `FinishSwatchGroup` animates hover/tap scale via `motion.button` and glides the active selection border across swatches via `motion.span` `layoutId="archive-folder-swatch-ring"`.
- **Keyboard & Accessibility**: `Enter`/`Space` toggles the folio open or closed via `@ui-sdk/react/toggle`; arrow keys cycle finishes inside `@ui-sdk/react/radio` `RadioGroup` with a single tab stop; `<MotionConfig reducedMotion="user">` and `useReducedMotion()` disable 3D tilt and collapse spring sweeps to `0.01s`.
- **Responsive**: sizes fluidly via a CSS base unit (`--folio-u: clamp(0.45px, min(calc((100dvh - 160px) / 560), calc((100vw - 32px) / 560)), 0.8px)`) that accounts for both viewport width and available viewport height (including the sticky header, swatch controls, and the 3D cover's upward/downward perspective overhang so the opened cover never clips under the header). `ArchiveFolderStage` observes `.folderSlot` via `ResizeObserver` to keep Motion pixel targets synchronized with CSS geometry at any scale, while `matchMedia("(max-width: 767px)")` toggles `centerOnOpen` (`slotX = -107 * scale`) on narrow screens. `.folderAssembly` keeps flat stacking (`transform-style: flat`) with direct `perspective: calc(1200 * var(--folio-u))` while `.folderFront` stays above the stamps in an invariant `z-index` stack (`folderBack: 1`, `stampSecondary: 10`, `stampPrimary: 20`, `folderFront: 40`) and decouples its rotating plane from `.folderFrontSurface`'s `backdrop-filter` and `background-color` for WebKit stability. Stamp perforations are rendered as an exact vector SVG path (`stamp-silhouette.ts`) with static `drop-shadow` filters.

## Key Dependencies

- `motion` (`motion/react`: `motion`, `MotionConfig`, `useMotionValue`, `useSpring`, `useReducedMotion`)
- `@ui-sdk/react/toggle` and `@ui-sdk/react/radio` (accessible toggle and radio group primitives)
- `dialkit` (`DialRoot`, `useDialKitController` with native `SpringConfig`/`TransitionConfig` control, randomize, reset, and persistence)
- `next-themes` (`useTheme` to synchronize the DialKit panel with light/dark Appearance)

## Component Tree

```
PrototypePage (RSC: src/app/[locale]/(skill-hunter)/skill-hunter/[slug]/page.tsx)
└── ArchiveFolderPrototype (client: src/prototypes/archive-folder/archive-folder-prototype.tsx)
    └── MotionConfig (motion/react)
        ├── ArchiveFolderStage (archive-folder-stage.tsx)
        │   ├── motion.div.folderSlot
        │   │   ├── motion.div.folderAssembly (useSpring tilt)
        │   │   │   ├── folderBack
        │   │   │   ├── motion.div.stampSecondary (SVG scalloped silhouette + artwork)
        │   │   │   ├── motion.div.stampPrimary (SVG scalloped silhouette + artwork)
        │   │   │   └── motion.div.folderFront (frosted cover + title + hairlines)
        │   │   └── Toggle (@ui-sdk/react/toggle)
        ├── FinishSwatchGroup (finish-swatch-group.tsx)
        │   └── RadioGroup / Radio (render=motion.button + layoutId swatchRing)
        └── DialRoot (dialkit)
```

## Error Handling

- Pointer tilt math guards against zero-sized bounding rects and disables itself on non-mouse pointers, when `tiltStrength <= 0`, or when `prefers-reduced-motion: reduce` is active.
- `toMotionTransition` normalizes both DialKit `spring` (visual duration/bounce or stiffness/damping/mass) and `easing` (`type: "tween"`) configs safely into Motion `Transition` objects.
- `DialKit` persistence errors are isolated inside the library; finish changes validate against the known `FolioFinishId` union.

## File Structure

- `src/prototypes/archive-folder/metadata.ts` — English prototype metadata
- `src/prototypes/archive-folder/types.ts` — finish, stamp, knob, target, and tilt types
- `src/prototypes/archive-folder/data.ts` — swappable `DEFAULT_ARCHIVE_STAMPS`, copy, finishes, default spring & knobs
- `public/prototypes/archive-folder/stamp-tokyo-bay.jpg`, `stamp-autumn-ginkgo.jpg` — original vintage Japanese stamp illustrations
- `src/prototypes/archive-folder/folder-motion.ts` — pure pointer tilt, DialKit-to-Motion transition adapter, state target math, CSS variable builder, random preset generator
- `src/prototypes/archive-folder/stamp-silhouette.ts` — exact SVG path generator for scalloped stamp perforations
- `src/prototypes/archive-folder/archive-folder.module.css` — 3D perspective, frosted blur, SVG stamp layout, site-token finishes, swatch ring, mobile scaling
- `src/prototypes/archive-folder/archive-folder-stage.tsx` — Motion-driven 3D folio layers, spring pointer tilt, and accessible trigger
- `src/prototypes/archive-folder/finish-swatch-group.tsx` — 3-finish swatch radio group with Motion spring feedback and `layoutId` selection ring
- `src/prototypes/archive-folder/archive-folder-prototype.tsx` — thin entry component wiring `MotionConfig`, state, and DialKit
- `src/prototypes/archive-folder/HOW_IT_WORKS.md` — this document
