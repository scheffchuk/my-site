# MCHOSE G75 Pro

An interactive 3D mechanical keyboard playground and exploded hardware teardown of the MCHOSE G75 Pro, built in WebGPU with `vgpu` and procedural Web Audio acoustics.

## Pipeline

```
Keyboard / Pointer / Demo Typist ──▶ 6-Substep Key Spring Physics & RGB Engine
                                                      │
                                      Storage Buffer (82 keys: travel + RGB)
                                                      ▼
Web Audio Synth (Matcha / Tofu)      vgpu Render Pass (4× MSAA + Depth)
       │                                  ├──▶ 1. Contact shadow & RGB desk wash
       ▼                                  ├──▶ 2. Bottom shell + 8000mAh dual battery
  23-Bar Live                             ├──▶ 3. Case foam, silicone pad & flex-cut PCB (82 SMD LEDs)
  Acoustic Meter                          ├──▶ 4. Poron plate foam, IXPE/PET film & PC flex-cut plate
                                          └──▶ 5. 82 switches + stabilizers + Cherry PBT keycaps
```

## Key Details

- **True 82-key 75% hardware geometry**: Modeled to MCHOSE G75 Pro proportions (321.62 × 139.48 × 42.14 mm, 6.2° typing angle) with rounded multi-ring lofted R1–R4 Cherry-profile keycaps, convex spacebar crown, left tri-mode slider & status LED, rear USB-C + magnetic 2.4GHz receiver bay, and 5 official colorways (Glacier Blue, White Yellow, White Pink, Black Pink side-printed gradient, and Matcha Cream).
- **Interactive 9-layer Anatomy View**: Smoothly explodes the leaf-spring gasket stack vertically—keycaps, upper frame, 82 moving switches + stabilizers, frosted PC flex-cut plate, Poron plate foam, IXPE + PET film, 1.2mm flex-cut PCB with live south-facing RGB LEDs, case foam + silicone pad, and dual 4000mAh battery cells—while keeping typing and RGB effects active.
- **Batched GPU architecture**: Packs all 82 keycaps and switches into minimal batched draw calls driven by a per-frame WebGPU storage buffer for sub-millisecond press travel, south-facing RGB spill, and layer isolation highlights.
- **Procedural switch acoustics & fallbacks**: Synthesizes factory-lubed Matcha Latte V2 (creamy thock) and Cabbage Tofu V2 (crisp HiFi marble) down/up strokes with stereo panning and stabilizer modeling, while progressively degrading from WebGPU (`vgpu`) to Three.js WebGL and an interactive 2D SVG view.

## Controls

- Type on your physical keyboard or click/tap any 3D keycap to play
- Drag to orbit · Scroll or two-finger pinch to zoom · Double-click canvas to reset camera
- Bottom dock — Switch views (`3D`, `Top`, `Low`, `Anatomy`), swap Matcha Latte V2 / Cabbage Tofu V2 switches, cycle 7 south-facing RGB effects, adjust audio, type custom text, or run the auto-typist demo
- DialKit (bottom-right) — Tune colorway, anatomy explode ratio & spacing, lighting, acoustics, and PBR materials

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`, Web Audio API
