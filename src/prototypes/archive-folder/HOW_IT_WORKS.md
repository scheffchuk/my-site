# Archive Folder

Interactive 3D frosted archive folio holding two scalloped postage stamps with pointer-driven spring tilt and staggered fan-out motion.

## Architecture

```
Pointer / Keyboard / DialKit
        │
        ▼
  ArchiveFolderStage (Motion springs + useMotionValue 3D tilt)
    ├── Frosted hinged cover (decoupled backdrop-filter plane)
    ├── Two SVG-perforated stamps (staggered peek & fan-out)
    └── Matte rear cover
  FinishSwatchGroup (RadioGroup + layoutId selection ring)
```

## Key Details

- **Zero-rerender tilt**: Pointer position writes directly to `useMotionValue` + `useSpring` on the 3D assembly, smoothly returning to neutral when opened or on pointer leave.
- **Choreographed layers**: Opening staggers the frosted cover (`0 ms`), primary stamp (`35 ms`), and secondary stamp (`70 ms`); closing tucks stamps first so they never clip the cover.
- **WebKit stability**: Keeps a flat z-index stack and separates the rotating hinge plane from the `backdrop-filter` surface, with exact SVG paths for stamp perforations.
- **Controls**: Click or press `Enter`/`Space` to toggle the folio, arrow keys to switch finishes, or open DialKit (bottom-right) to tune blur, angles, and live spring curves.

## Stack

`motion`, `@ui-sdk/react`, `dialkit`
