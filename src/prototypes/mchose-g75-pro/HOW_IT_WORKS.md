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

- **True 82-key 75% hardware geometry**: Modeled to MCHOSE G75 Pro proportions (321.62 × 139.48 × 42.14 mm, sculpted 6.2° wedge chassis with side lower-pan chamfer) with rounded multi-ring lofted R1–R4 Cherry-profile keycaps, convex spacebar crown, recessed left tri-mode knurled slider with printed 2.4G/Wired/BT icons and Caps-Lock LED window, rear recessed USB-C + flush `PRESS 2.4G | MCHOSE` magnetic receiver cover, and 6 official colorways (Black Green side-printed gradient, Glacier Blue, White Yellow, White Pink, Black Pink side-printed gradient, and Matcha Cream).
- **Interactive 9-layer Anatomy View**: Smoothly explodes the leaf-spring gasket stack vertically—keycaps, upper frame, 82 precision box-stem MX switches (stepped 5-pin housing, sloped translucent chimney with latch legs and clear optical light diffuser, animated `[+]` dustproof POM stem, and bent-wire stabilizers), 82-cutout punched PC flex-cut plate with 8 silicone gasket socks, die-cut Poron plate foam, IXPE switch pad + PET film, white 1.2mm per-key flex-cut PCB with live south-facing RGB LEDs, case foam + ribbed silicone pad, and sculpted wedge lower shell with dual 4000mAh Li-Po packs—while keeping typing and RGB effects active.
- **Batched GPU architecture**: Packs all 82 keycaps, switches, and punched plate webs into minimal batched draw calls driven by a per-frame WebGPU storage buffer for sub-millisecond press travel, south-facing RGB spill, and layer isolation highlights.
- **Sampled studio switch acoustics & fallbacks**: Plays real MIT-licensed 32kHz sliced keystroke WAV banks (distinct alpha downstrokes, upstrokes, wide modifiers, and spacebar hits with real-time thock EQ shaping and stereo panning) for Matcha Latte V2 (creamy muted thock) and Cabbage Tofu V2 (crisp marbly HiFi pop), while progressively degrading from WebGPU (`vgpu`) to Three.js WebGL and an interactive 2D SVG view.

## Controls

- Type on your physical keyboard or click/tap any 3D keycap to play
- Drag to orbit · Scroll or two-finger pinch to zoom · Double-click canvas to reset camera
- Bottom dock — Switch views (`3D`, `Top`, `Low`, `Anatomy`), swap Matcha Latte V2 / Cabbage Tofu V2 switches, cycle 7 south-facing RGB effects, adjust audio, type custom text, or run the auto-typist demo
- DialKit (bottom-right) — Tune colorway, anatomy explode ratio & spacing, lighting, acoustics, and PBR materials

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`, Web Audio API
