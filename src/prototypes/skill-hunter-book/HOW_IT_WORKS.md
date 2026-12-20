# Skill Hunter Book

Interactive 3D showcase of Chrollo Lucilfer’s conjured book with drag-to-spin inertia and Front, Spine, and Back camera snaps.

## Architecture

```
Pointer drag / Angle buttons
        │
        ▼
  SkillHunterBookPrototype
    ├── WebGPU (vgpu + custom WGSL PBR shader)
    ├── Fallback 1: Three.js WebGL (lazy-loaded)
    └── Fallback 2: Inline SVG front cover
        ▲
  Procedural offscreen canvases (albedo, bump, roughness)
```

## Key Details

- **Procedural PBR**: Generates cover, spine, cloth, and page-edge albedo, bump, and roughness bitmaps on offscreen `<canvas>` elements with zero external image assets.
- **Physics & motion**: Drag to spin freely with damped angular coasting; fine-pointer hover gently tilts and cracks the front cover open (disabled under reduced motion).
- **Graceful fallback**: Starts on a custom `vgpu` WGSL PBR shader, falling back automatically to Three.js WebGL and then inline SVG if unavailable.

## Stack

`vgpu`, `@vgpu/wgsl`, `three` (fallback)
