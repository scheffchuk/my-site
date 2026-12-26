# Frost Alarm

A physical 3D outdoor frost monitor built in WebGPU with `vgpu`, translating a Braun-inspired segmented LCD and tactile mechanical slide switch into an interactive molded instrument.

## Pipeline

```
State (armed, frame 0..13, beat) ──▶ Offscreen 2D LCD Canvas (920×540)
                                              │
Pointer / UI SDK Switch ──▶ Spring Physics    ▼  copyExternalImageToTexture
                                │      vgpu Render Pass (4× MSAA + Depth)
                                ├──▶ 1. Grounded contact shadow plane
                                ├──▶ 2. Molded ABS chassis + micro-grain PBR
                                ├──▶ 3. Recessed bezel, LCD reflector & switch bay
                                ├──▶ 4. Articulated 3D ribbed slider thumb
                                └──▶ 5. Specular acrylic cover glass (alpha blend)
```

## Key Details

- **Procedural 3D hardware**: Built from exact millimeter-proportional geometry with real recessed bezel and switch cavities, chamfered enclosure seams, 7 molded grip ribs on the sliding thumb, and a detailed rear casing for 360° inspection.
- **Segmented LCD choreography**: Preserves the 48×16 dot-matrix forecast curve, slanted 7-segment readouts (`34.8°F` outdoor, `28.5°F` forecast low), ghost segments, drop-shadow reflector depth, and the 13-frame arming sweep with blinking bell and threshold crossing marker.
- **Direct + accessible control**: Click or tap the 3D switch directly at any camera angle (raycast in device-local space), drag to orbit with inertia, or toggle via keyboard (`Space`) with a focusable `@ui-sdk/react/switch` and `aria-live` announcements.
- **Fallbacks**: Progressively degrades from WebGPU (`vgpu`) to a Three.js WebGL renderer sharing the same procedural meshes and textures, then to a 2D SVG + UI SDK fallback.

## Controls

- Drag anywhere — Orbit 3D hardware unit (inertia + gentle hover tilt)
- Click 3D switch / `Space` — Toggle Frost Alarm (`OFF` / `34.0°F`)
- `1` / `2` / `3` — 3/4 Hero, Straight Front, and Rear camera views · `R` — Reset view
- DialKit (bottom-right) — Tune housing finish, frost threshold, temperature offset, °F/°C, materials, and switch spring physics

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`, `next/font`
