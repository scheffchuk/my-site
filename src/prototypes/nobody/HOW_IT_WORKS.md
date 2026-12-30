# Nobody

An interactive 3D studio portrait rendered in WebGPU with `vgpu`, adapting MIT-licensed anatomical portrait assets from `EddizEge/nobody` into a real-time 22-shader GPU-driven compute and multi-pass WebGPU pipeline featuring an 8-view softbox shadow atlas, 7-band Christensen-Burley UV-space subsurface scattering, parallax-raymarched refracted eyes, GPU-culled & shaded Chiang 2016 3D LUT hair across 118,068 strands, and a fused photographic camera chain.

## Pipeline

```
Pointer / Tools / Age & Temp ──▶ Simulation (Gaze, Blink, Pupil Reflex, Soft-Tissue Spring, Particles)
                                                    │
    Baked MIT Assets (4-age head, shirt,            ▼
    mouth, 118k hair, KM skin, tau/kok,      vgpu Frame Pipeline (22 modular @vgpu/wgsl shaders + common.wgsl)
    iris color + height maps)                  ├──▶ 0. Boot: GPU mipmaps + 64×32×32 Chiang 2016 hair Np + 32×32 albedo LUT
                      │                        ├──▶ 1. Compute deform: 27,841-vert 4-age morph, blink, shiver & cheek pull
                      ▼                        ├──▶ 2. Cached 8-view depth-only shadow atlas (512×256: 6 Key + 2 Rim views)
          GPU Storage & Mipmapped Arrays       ├──▶ 3. Deformation-cached UV G-buffer (256×256) + 512×512 ping-pong wetness
                                               ├──▶ 4. UV lighting + ear/nose Beer-Lambert + 4-scale bilinear SSS + combine
                                               ├──▶ 5. GPU-driven hair compute: age/backface/frustum cull + Chiang shading + indirect args
                                               ├──▶ 6. HDR pass: indexed back-culled head (7-band Burley + area-GGX/LTC wet film),
                                               │       10-step parallax eyes, cotton shirt, 2-pass indirect hair, Early-Z backdrop, particles
                                               └──▶ 7. Camera post: shared-memory workgroup-skipped Halton TAA + quarter-res 4-level
                                                       bloom + fused 85mm f/5 golden-angle DoF, filmic tone curve, unsharp & grain
```

## Key Details

- **4-age GPU skin & 7-band Christensen-Burley UV-SSS**: A `vgpu` compute pass selectively reads only active anchor morph targets across the 27,841-vertex head (`8`, `24`, `58`, `90`), combining age morphs, eyelid blinks, breathing, shivering, and soft-tissue cheek pulling. Pose-cached 8-view depth-only softbox shadows, Beer-Lambert ear/nose tissue thickness, and 4 cascaded hardware-bilinear millimeter-scaled Gaussian UV-space blurs (`0.5 / 1.0 / 2.0 / 4.0 mm`, pre-combined into a single wide-scatter map) pair with mipmapped skin maps, vertex-computed vector irradiance, and hardware-filtered `rgba16float` Heitz LTC specular on dynamic GPU UV-space water films.
- **Parallax-raymarched eyes & GPU-driven 118k Chiang 2016 hair**: Eyeballs track the cursor with micro-saccades, Snell corneal refraction (`IOR 1.336`), 10-step refracted parallax raymarching into per-eye iris heightmaps with 4-step relief self-shadowing, Watson-Yellott pupil reflex, corneal caustics, sclera veins, tear meniscus, and eyelash-combed softbox catchlights. A dedicated GPU compute pass culls age-hidden, back-facing, and off-frustum strands, evaluates the Chiang 2016 3D LUT + dual-scattering BRDF once per visible strand in head-local coordinates, and populates compacted indexed-indirect draw buffers for zero-discard depth-core and alpha-blended fringe passes.
- **Fused photographic camera chain & progressive fallbacks**: Sub-pixel Halton 2/3 jitter feeds a workgroup-shared YCoCg variance-clipped TAA pass that skips pure-backdrop tiles, a quarter-resolution 4-level Jimenez bloom pyramid with 4-tap bilinear upsampling, and a fused final pass combining signed circle-of-confusion 85mm f/5 golden-angle bokeh DoF, filmic tone mapping, luminance unsharp masking, and sensor grain. Falls back cleanly to a matching Three.js WebGL2 shader pipeline loading the same baked assets when WebGPU is unavailable, and degrades to a static SVG portrait if WebGL is disabled.

## Controls

- Drag on his face to grab and pull soft tissue · Drag beside him to orbit · Scroll or pinch to zoom · Double-click or press `0` / `Home` to reset view
- `1` Flashlight (pupil constriction & crimson ear scatter) · `2` Splash water (wet film, drops & wince) · `3` Hair dryer (wind bend & drying) · `Esc` return to hand
- Left slider — Room temperature (`-15°C` snow, shiver & visible breath ↔ `45°C` sweat & heat flush)
- Bottom slider — Age (`8` to `90`)
- DialKit (bottom-right) — Display mode (`Studio Portrait`, `Clay Sculpture`, `Skin Albedo`, `Mesh Wireframe`), skin optics, studio lighting, and stiffness

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`, `three`

## License & Third-Party Notices

### Nobody (MIT License)

Anatomical meshes, hair strands, and Kubelka-Munk skin/eye textures under `public/prototypes/nobody/` are baked from [EddizEge/nobody](https://github.com/EddizEge/nobody).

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

### Linearly Transformed Cosines (BSD-3 License)

The LTC lookup table in `src/prototypes/nobody/ltc.ts` and polygonal edge integration in `src/prototypes/nobody/shaders/common.wgsl` and `src/prototypes/nobody/shaders/head-skin.wgsl` follow Eric Heitz et al.'s reference implementation ([selfshadow/ltc_code](https://github.com/selfshadow/ltc_code)).

```text
Copyright (c) 2017, Eric Heitz, Jonathan Dupuy, Stephen Hill and David Neubelt.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* If you use (or adapt) the source code in your own work, please include a
  reference to the paper:

  Real-Time Polygonal-Light Shading with Linearly Transformed Cosines.
  Eric Heitz, Jonathan Dupuy, Stephen Hill and David Neubelt.
  ACM Transactions on Graphics (Proceedings of ACM SIGGRAPH 2016) 35(4), 2016.
  Project page: https://eheitzresearch.wordpress.com/415-2/

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
