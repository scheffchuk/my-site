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
                                          └──▶ 5. 82 MX box-stem switches + Cherry keycaps
```

## Key Details

- **1:1 82-key 75% exterior**: Modeled to G75 Pro proportions (321.62 × 139.48 × 42.14 mm, 6.2° sculpted wedge with lower side chamfer step), rounded Cherry PBT caps, left recessed knurled tri-mode slider with top 2.4G/Wired/BT icons and Caps LED, rear recessed USB-C behind F9/F10 + flush `PRESS 2.4G | MCHOSE` magnetic cover behind Insert/Delete, and 6 colorways.
- **9-layer CAD Anatomy View**: Explodes keycaps, top frame, 82 5-pin box-stem MX switches with cylindrical pins, clear diffusers, and bent-wire stabilizers, punched 82-cutout PC plate + 8 silicone gasket socks, punched Poron plate foam, IXPE + PET film, 3D flex-cut PCB, case dampening, and twin 4000mAh Li-Po cells while keeping typing and RGB live.
- **Batched GPU rendering**: Packs all 82 keys, switches, and punched plates into minimal draw calls driven by a per-frame WebGPU storage buffer for travel, south-facing RGB spill, and layer isolation.
- **Sampled switch banks & fallbacks**: Plays MIT-licensed 32 kHz sliced WAV banks (`creamy-generic` / `leobog-reaper` stand-in linear recordings shaped via real-time thock EQ) with progressive degradation from WebGPU (`vgpu`) to Three.js WebGL and an interactive 2D SVG view.

## Controls

- Type on your physical keyboard or click/tap any 3D keycap to play
- Drag to orbit · Scroll or two-finger pinch to zoom · Double-click canvas to reset camera
- Bottom dock — Switch views (`3D`, `Top`, `Low`, `Anatomy`), swap Matcha Latte V2 / Cabbage Tofu V2 switches, cycle 7 south-facing RGB effects, adjust audio, type custom text, or run the auto-typist demo
- DialKit (bottom-right) — Tune colorway, anatomy explode ratio & spacing, lighting, acoustics, and PBR materials

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`, Web Audio API
