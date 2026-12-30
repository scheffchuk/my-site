# Nobody

An interactive procedural 3D studio portrait rendered in WebGPU with `vgpu`, featuring Kubelka-Munk spectral skin optics, continuous 8-to-90 age morphing, soft-tissue cheek pulling, cursor-tracking eyes, and physical studio tools.

## Pipeline

```
Pointer / Tools / Age & Temp ──▶ Simulation (Gaze, Blink, Pupil Reflex, Soft-Tissue Spring, Particles)
                                                    │
Kubelka-Munk 31-λ LUT (256×64)        vgpu Render Pass (4× MSAA + Depth)
           │                              ├──▶ 1. Studio cyclorama backdrop & film grain
           ▼                              ├──▶ 2. Age-morphed bust + spectral SSS skin + wet film
  Melanin × Blood × O₂                    ├──▶ 3. Articulated eyeballs (refracted iris + pupil reflex)
                                          ├──▶ 4. Procedural scalp, brows & blinking eyelashes
                                          └──▶ 5. Instanced splash drops, snow & cold breath vapor
```

## Key Details

- **Spectral skin optics**: A 31-wavelength (400–700 nm) two-layer Kubelka-Munk solver bakes hemoglobin, melanin, and oxygenation reflectance into a GPU lookup texture, paired with wrap subsurface scattering, dual-lobe GGX specular, world-millimeter pore relief, and crimson backlight transmission through thin ears and nostrils.
- **Continuous 8–90 age morphing**: Analytic young and aged vertex morph targets blend smoothly on the GPU across four anchor ages (`8`, `24`, `58`, `90`), coordinating cranial scale, facial creases, jowl laxity, freckles, age spots, beard stubble, receding hairline, hair silvering, and tissue rebound damping.
- **Live gaze & soft tissue**: Dragging directly on the face stretches cheeks and lips with viscoelastic rebound, local pressure blanching, and post-release blood flush; eyes track the cursor with saccades, natural blinking, and Watson-Yellott pupil constriction under the flashlight.
- **Progressive fallbacks**: Runs natively on WebGPU via `vgpu` and `@vgpu/wgsl`, falls back seamlessly to a matching Three.js WebGL2 shader pipeline when WebGPU is unavailable, and degrades to a static SVG portrait if WebGL is disabled.

## Controls

- Drag on his face to grab and pull soft tissue · Drag beside him to orbit · Scroll or pinch to zoom · Double-click or press `0` / `Home` to reset view
- `1` Flashlight (pupil constriction & crimson ear scatter) · `2` Splash water (wet film, drops & wince) · `3` Hair dryer (wind bend & drying) · `Esc` return to hand
- Left slider — Room temperature (`-15°C` snow, shiver & visible breath ↔ `45°C` sweat & heat flush)
- Bottom slider — Age (`8` to `90`)
- DialKit (bottom-right) — Display mode (`Studio Portrait`, `Clay Sculpture`, `Skin Albedo`, `Mesh Wireframe`), skin optics, studio lighting, and stiffness

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`
