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
  23-Bar Live                             ├──▶ 3. Case foam, silicone pad & flex-cut PCB
  Acoustic Meter                          ├──▶ 4. Punched Poron foam, IXPE/PET & PC plate
                                          └──▶ 5. 82 MX switches + Cherry PBT keycaps
```

## Key Details

- **1:1 82-key 75% exterior**: Modeled to G75 Pro proportions (321.62 × 139.48 × 42.14 mm, 6.2° sculpted wedge with lower side chamfer step), rounded Cherry PBT caps, physically carved left tri-mode slider pocket with knurled thumb, inset top 2.4G/Wired/BT plate, and oval Caps LED, physically recessed rear USB-C cavity behind F9/F10 + 3D inset `PRESS 2.4G | MCHOSE` magnetic cover behind Insert/Delete, and 6 colorways.
- **9-layer CAD Anatomy View with layer-solo reveal**: Selecting any layer peels away upper layers cleanly to inspect the 82 5-pin MX switches (opaque mint/matcha housing, 4 latch legs, glowing south optical light diffuser, exposed `[+]` POM cross stem, cylindrical pins & brass contact blades, bent gold U-wire stabilizers), 82-cutout punched PC plate + 8 silicone gaskets, punched Poron foam, IXPE + PET film, 6-strip 3D flex-cut PCB, case dampening, and twin 4000mAh Li-Po cells.
- **Batched GPU rendering**: Packs all 82 keys, switches, and punched plates into minimal draw calls driven by a per-frame WebGPU storage buffer for travel, south-facing RGB spill, and layer isolation.
- **Sampled switch banks & fallbacks**: Plays Keytone-style 44.1 kHz mono 16-slot (100 ms/slot) WAV banks of isolated press, release, modifier, and spacebar transients (MIT-licensed EPOMAKER × LEOBOG Hi75 studio recordings for Matcha Latte V2 and PBT linear recordings for Cabbage Tofu V2) with transparent dynamics limiting, 42 ms minimum release separation, and progressive degradation from WebGPU (`vgpu`) to Three.js WebGL and an interactive 2D SVG view.

## Controls

- Type on your physical keyboard or click/tap any 3D keycap to play
- Drag to orbit · Scroll or two-finger pinch to zoom · Double-click canvas to reset camera
- Bottom dock — Switch views (`3D`, `Top`, `Low`, `Anatomy`), swap Matcha Latte V2 / Cabbage Tofu V2 switches, cycle 7 south-facing RGB effects, adjust audio, type custom text, or run the auto-typist demo
- DialKit (bottom-right) — Tune colorway, anatomy explode ratio & spacing, lighting, acoustics, and PBR materials

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`, Web Audio API
