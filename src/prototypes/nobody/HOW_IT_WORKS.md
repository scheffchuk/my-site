# Nobody

An interactive 3D studio portrait rendered in WebGPU with `vgpu`, adapting MIT-licensed anatomical portrait assets from `EddizEge/nobody` into a real-time compute-deformed skin, eye, garment, and 62,000-strand hair pipeline.

## Pipeline

```
Pointer / Tools / Age & Temp ──▶ Simulation (Gaze, Blink, Pupil Reflex, Soft-Tissue Spring, Particles)
                                                    │
    Baked MIT Assets (4-age head, shirt,            ▼
    mouth, 62k hair, KM skin & iris maps)    vgpu Frame Pipeline
                      │                        ├──▶ 1. Compute pass: 27,841-vert 4-age morph, blink & cheek pull
                      ▼                        ├──▶ 2. Key-light shadow map (1024×1024, 16-tap Poisson PCF)
          GPU Storage & Texture Arrays         ├──▶ 3. HDR 4× MSAA pass: studio backdrop, mouth, LTC skin,
                                               │       Snell-refracted eyes, knitted shirt, 62k hair, particles
                                               └──▶ 4. Post-film pass: studio bloom, filmic tone curve & grain
```

## Key Details

- **4-age GPU skin & morphing**: A `vgpu` compute pass deforms all 27,841 head vertices on the GPU every frame across four anchor ages (`8`, `24`, `58`, `90`), combining continuous age morph targets, eyelid blink deltas, breathing, cold shivering, and Gaussian soft-tissue cheek pulling with local blanching and post-release blood flush.
- **LTC 3-softbox studio lighting**: Skin blends 4-age Kubelka-Munk spectral albedo and tangent-space pore/crease detail maps under three calibrated rectangular area softboxes (key, fill, and rim with blocker) evaluated via Heitz Linearly Transformed Cosines, dual-lobe GGX specular, wrapped RGB subsurface scattering, and crimson ear back-transmission under the flashlight.
- **Refracted eyes & 62k hair strands**: Eyeballs track the cursor with micro-saccades, Snell corneal refraction (`IOR 1.336`), polar fibrous iris maps scaled dynamically by the Watson-Yellott pupil reflex, corneal caustics, red sclera veins, and rectangular softbox catchlights. All 62,010 scalp, beard, brow, and eyelash strands anchor live to the deformed head buffer so lashes close with every blink and strands bend in the hair-dryer cone.
- **Progressive fallbacks**: Runs natively on WebGPU via `vgpu` and `@vgpu/wgsl`, falls back cleanly to a matching Three.js WebGL2 shader pipeline loading the same baked assets when WebGPU is unavailable, and degrades to a static SVG portrait if WebGL is disabled.

## Controls

- Drag on his face to grab and pull soft tissue · Drag beside him to orbit · Scroll or pinch to zoom · Double-click or press `0` / `Home` to reset view
- `1` Flashlight (pupil constriction & crimson ear scatter) · `2` Splash water (wet film, drops & wince) · `3` Hair dryer (wind bend & drying) · `Esc` return to hand
- Left slider — Room temperature (`-15°C` snow, shiver & visible breath ↔ `45°C` sweat & heat flush)
- Bottom slider — Age (`8` to `90`)
- DialKit (bottom-right) — Display mode (`Studio Portrait`, `Clay Sculpture`, `Skin Albedo`, `Mesh Wireframe`), skin optics, studio lighting, and stiffness

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`
