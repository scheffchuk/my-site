# Skill Hunter Book

## What It Does

Interactive 3D showcase of Chrollo Lucilfer's conjured book (*Skill Hunter*) with drag-to-spin physics and Front / Spine / Back camera snap controls. Renders with a custom WebGPU PBR shader in `vgpu` and falls back automatically to Three.js WebGL and then inline SVG.

## Architecture

```
[Pointer / Angle Buttons]
          │
          ▼
  SkillHunterBookPrototype (client state: view, viewNonce, useWebGLFallback)
          │
          ├── navigator.gpu ok ──▶ SkillHunterBookVgpu (vgpu + book-pbr.wgsl)
          │                                │ onUnavailable / GPU error
          └── fallback ───────────────────▶┴──▶ SkillHunterBook (Three.js WebGL)
                                                       │ WebGL failed / pre-paint
                                                       └──▶ Front Cover SVG (book-artwork.ts)
                                                              ▲
                   book-bitmaps.ts (procedural offscreen canvases: albedo, bump, roughness)
```

## Frontend / API

- **Client-only rendering**: no backend API routes or external assets; all cover/page/cloth PBR bitmaps are generated procedurally on offscreen `<canvas>` elements.
- **State**: `view` (`"front" | "spine" | "back"`), `viewNonce` (re-triggers spring snap to the currently active angle after a manual drag), and `useWebGLFallback` (switches renderer once if WebGPU is unavailable or errors).
- **Interaction**: pointer drag spins freely with damped angular coasting and reports the nearest resting face via `onViewChange`; fine-pointer hover tilts, lifts, and slightly opens the front cover (disabled under `prefers-reduced-motion: reduce`); keyboard `Enter`/`Space` supported on the canvas container.
- **Responsive**: scales the book stage cleanly from `260×340` on 375px mobile to `320×420` from `sm:` up; angle controls and status caption stack centered below without horizontal overflow.
- **Runtime hygiene**: `IntersectionObserver` cancels `requestAnimationFrame` when offscreen; unmount disposes GPU/Three.js buffers, textures, geometries, observers, and event listeners.

## Key Dependencies

- `vgpu` and `@vgpu/wgsl` (loaded via `wgslTurbopackRule` in `next.config.ts`)
- `three` (dynamically imported client-side fallback when WebGPU is unavailable)
- `@/components/ui/button` (angle selector buttons)

## Component Tree

```
PrototypePage (RSC: src/app/[locale]/(skill-hunter)/skill-hunter/[slug]/page.tsx)
└── SkillHunterBookPrototype (client: src/prototypes/skill-hunter-book/skill-hunter-book-prototype.tsx)
    ├── SkillHunterBookVgpu (default WebGPU renderer)
    │   └── Front Cover SVG fallback (during init)
    ├── SkillHunterBookWebGLFallback (dynamic import of SkillHunterBook on WebGPU unavailable)
    │   └── Front Cover SVG fallback (if WebGL fails)
    └── Angle Control Group (Front / Spine / Back buttons + renderer readout)
```

## Error Handling

- Missing `navigator.gpu`, adapter/device failure, or `gpu.onError` triggers `onUnavailable`, seamlessly mounting the lazy-loaded Three.js WebGL fallback.
- WebGL creation failure, texture generation error, or `webglcontextlost` falls back to the crisp inline SVG cover (`FRONT_SVG_DATA_URI`) with no uncaught runtime errors.

## File Structure

- `src/prototypes/skill-hunter-book/metadata.ts` — English prototype metadata
- `src/prototypes/skill-hunter-book/skill-hunter-book-prototype.tsx` — thin stage wrapper and Front / Spine / Back controls
- `src/prototypes/skill-hunter-book/HOW_IT_WORKS.md` — this document
- `src/components/skill-hunter/` — shared 3D book renderer, WGSL shader, geometries, procedural artwork/bitmaps (also used by `SkillHunterEntry` on `/`)
