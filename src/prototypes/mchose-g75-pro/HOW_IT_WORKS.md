# MCHOSE G75 Pro

An interactive 3D mechanical keyboard playground and exploded hardware teardown of the MCHOSE G75 Pro, built in WebGPU with `vgpu` and sampled Web Audio acoustics.

## Pipeline

```
Keyboard / Pointer / Demo Typist ──▶ 6-Substep Key Spring Physics & RGB Engine
                                                      │
                                      Storage Buffer (82 keys: travel + RGB)
                                                      ▼
Sampled Web Audio (Matcha / Tofu)    vgpu Render Pass (4× MSAA + Depth)
       │                                  ├──▶ 1. Contact shadow & RGB desk wash
       ▼                                  ├──▶ 2. Sculpted wedge shell + 8000mAh cells
  Dynamics Limiter &                      ├──▶ 3. Case foam, silicone pad & flex-cut PCB
  Stereo Panner                           ├──▶ 4. Punched Poron foam, IXPE/PET & PC plate
                                          └──▶ 5. 82 MX switches + Cherry PBT keycaps
```

## Key Details

- **1:1 82-key 75% exterior**: Modeled to G75 Pro proportions (321.62 × 139.48 × 42.14 mm, 6.2° sculpted wedge with lower side chamfer step), rounded Cherry PBT caps, physically carved left tri-mode slider pocket with knurled thumb, inset top 2.4G/Wired/BT plate, and oval Caps LED, physically recessed rear USB-C cavity behind F9/F10 + 3D inset `PRESS 2.4G | MCHOSE` magnetic cover behind Insert/Delete, and 6 colorways.
- **9-layer CAD Anatomy View with layer-solo reveal**: Selecting any layer peels away upper layers cleanly to inspect the 82 5-pin MX switches (opaque mint/matcha housing, 4 latch legs, glowing south optical light diffuser, exposed `[+]` POM cross stem, cylindrical pins & brass contact blades, bent gold U-wire stabilizers), 82-cutout punched PC plate + 8 silicone gaskets, punched Poron foam, IXPE + PET film, 6-strip 3D flex-cut PCB, case dampening, and twin 4000mAh Li-Po cells.
- **Batched GPU rendering**: Packs all 82 keys, switches, and punched plates into minimal draw calls driven by a per-frame WebGPU storage buffer for travel, south-facing RGB spill, and layer isolation.
- **Sampled switch banks & fallbacks**: Plays 24-slot × 140 ms real-recorded transient WAV banks for both Matcha Latte V2 and Cabbage Tofu V2 (dedicated alpha, stabilized modifier, and spacebar downstrokes and upstrokes), with transparent dynamics limiting, 42 ms minimum release separation, and WebGPU → Three.js WebGL → 2D SVG fallbacks.

## Controls

- Type on your physical keyboard or click/tap any 3D keycap to play
- Drag to orbit · Scroll or two-finger pinch to zoom · Double-click canvas to reset camera
- Floating dock — Play/stop the auto-typist demo, type custom text, swap Matcha Latte V2 / Cabbage Tofu V2 switches or mute audio, pick colorways and 7 south-facing RGB effects, or switch views (`3D`, `Top`, `Low`, `Anatomy`) and reset the camera
- DialKit (bottom-right) — Tune colorway, anatomy explode ratio & spacing, lighting, acoustics, and PBR materials

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`, Web Audio API
