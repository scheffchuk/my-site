# Nobody

A procedural 3D digital human drawn live on your GPU, integrating the MIT-licensed [EddizEge/nobody](https://github.com/EddizEge/nobody) off-main-thread WebGPU worker engine (112 WGSL shaders, 51,855-tetrahedron soft-body physics, 197,162 compute-rasterized hairs, 34,800-particle PBF water, knitted cloth simulation, and procedural Web Audio) inside Skill Hunter with a progressive Three.js WebGL2 and static SVG fallback chain.

## Pipeline

```
Pointer / Multi-Touch / HUD / DialKit ──▶ Host Bridge (nobody-ref-engine.ts + nobody-ref-audio.ts)
                                                     │
    Worker Pool (2–6 hesap-worker.js) ───► IndexedDB │ OffscreenCanvas (sahne-worker.js)
    Procedural bake on first visit         Cache     ▼
    (165k head, 197k hair, 51k tets,       WebGPU Frame Loop (112 WGSL shaders, adaptive 10-tier kademe)
     4-age skin, eyes, cloth, mouth)         ├──▶ 1. 480 Hz stable neo-Hookean VBD soft-body + 23 FACS muscles
                                             ├──▶ 2. Eyelid-cornea sliding wrap + neck/shoulder posture
                                             ├──▶ 3. 32-point studio softbox shadow atlas + UV-space ray-traced bounce
                                             ├──▶ 4. 31-wavelength Kubelka-Munk skin + 3D cellular micro-relief + SSS
                                             ├──▶ 5. Visibility-buffer skin, refracted cornea/iris eyes, teeth & cloth sim
                                             ├──▶ 6. 197,162-strand software compute hair A-buffer + dedicated hair TAA
                                             └──▶ 7. 34.8k PBF water/droplets, breath/snow, tiled bokeh DoF, bloom & film
```

## Key Details

- **1:1 Procedural WebGPU Worker Engine**: Runs entirely off the main thread on an `OffscreenCanvas` (`public/prototypes/nobody/engine/sahne-worker.js`) fed by 2–6 compute workers (`hesap-worker.js`). A live rim-lit silhouette appears immediately and unlocks the illuminated Age-58 portrait progressively as soon as core anatomy, eyes, mouth, skin, and touch physics compile, while multi-age morphs, tools, and equilibrium fields finish in the background and persist to IndexedDB (`nobody-acilis`) for faster repeat visits.
- **Runtime & Host Optimizations**: Build-time patches (`scripts/build-nobody-engine.mjs`) cache `GPUBindGroup` and `GPUTextureView` descriptors across render/compute passes, cap XPBD soft-body catch-up substeps with an idle equilibrium fast-path, let the knitted T-shirt sleep between impulses and gate sub-pixel collar fuzz to close-ups, keep age-scrubbing GPU tables resident, and cleanly destroy the `GPUDevice` on teardown. The host bridge inlines the bundle manifest, coalesces `pointerrawupdate` events per animation frame, and sizes the canvas with `devicePixelContentBoxSize`.
- **Soft-Body Tissue, Compute Hair & Spectral Skin**: Pull either cheek (or both cheeks with two fingers) to deform 51,855 tetrahedra solved at 480 Hz via Vertex Block Descent + Chebyshev acceleration with blood blanching/reperfusion and 23 FACS facial muscles. Skin uses a 31-wavelength Kubelka-Munk model, millimeter-scale 3D cellular relief, and UV-space ray-traced bounce; 197,162 hairs render through a 3-nearest-layer compute A-buffer without triangles.
- **Procedural Web Audio & Progressive Fallbacks**: Unmuting lazy-loads the 17 KB procedural synthesizer (`audio-synth.js`) via the shared playback audio session (`src/lib/audio-session.client.ts`), synthesizing room ambience, splashes, droplets, dryer airflow, and shivers with zero audio files. Browsers without WebGPU (`Float16Array` + ≥9 storage buffers/stage) automatically fall back to a matching Three.js WebGL2 shader renderer and then a static SVG portrait.

## Controls

- Drag on his face to grab and pull soft tissue · Drag beside him to orbit · Scroll or pinch to zoom · `0` / `Home` to reset view
- `1` Flashlight (pupil constriction & crimson ear scatter) · `2` Splash water (34.8k PBF fluid, rivulets & drops — Full quality mode) · `3` Hair dryer (3D wind field on hair, cloth & snow) · `Esc` return to hand
- Left slider — Room temperature (`-15°C` snow, shiver & visible breath ↔ `45°C` sweat & heat flush)
- Bottom slider — Age (`8` to `90`, blending four procedural anatomical anchors)
- Right volume button — Toggle procedural Web Audio synthesis
- DialKit (bottom-right) — Quality mode (`Auto`, `Full`, `Light`), age, temperature, tool, and audio

## Stack

`WebGPU`, `OffscreenCanvas`, `Web Workers`, `Web Audio`, `dialkit`, `@ui-sdk/react`, `three`

## License & Third-Party Notices

### Nobody (MIT License)

The compiled WebGPU engine workers, audio synthesizer, and WebGL2 fallback assets under `public/prototypes/nobody/` are built from [EddizEge/nobody](https://github.com/EddizEge/nobody). Full third-party notices (Eric Heitz et al. BSD-3 LTC, Mark Jarzynski & Marc Olano MIT `pcg3d`, Inigo Quilez MIT noise/smin) are preserved in `public/prototypes/nobody/THIRD_PARTY_NOTICES.txt`.

```text
MIT License

Copyright (c) 2026 Ediz Ege Mercan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
