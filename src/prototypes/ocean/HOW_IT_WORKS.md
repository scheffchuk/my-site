# Open Ocean

Real-time WebGPU ocean and sky simulation driven by astronomical Sun, Moon, and starfield coordinates for your location.

## Pipeline

```
Location + UTC ──▶ Ephemeris (Sun, Moon, J2000 stars)
                         │
                         ▼
               vgpu Compute & Render
                 1. Band-limited JONSWAP + Phillips spectra (3× 256²: 1000 / 120 / 15 m)
                 2. 2D IFFT wave displacement bake + 51° micro-octave
                 3. Persistent split-precision Jacobian foam history (1024² rg16float)
                 4. Reversed-Z radial sea mesh (50 km) + maritime sky & cirrus
                 5. 6-level HDR bloom + highlight-knee AgX tone mapping
```

## Key Details

- **Waves & optics**: Three disjoint 256² FFT cascades (1000 m swell, 120 m waves, 15 m ripples) plus a rotated 0.19× micro-octave evolve with continuous dispersion. Dual-normal filtering pairs exact spectrum-derived LEAN lost slope variance with Heitz GGX glitter and 4-tap tilted-facet sky reflections.
- **Foam & crests**: Breaking swell accumulates into a 5-second exponential `rg16float` foam trail eroded by wind-stretched multi-LOD Worley lace, subsurface bubble halos, wrapped diffuse lighting, and sharpness-gated backlit crest glow.
- **Astronomy & atmosphere**: NOAA solar equations, Meeus lunar tables, maritime-clarity Hillaire atmosphere LUTs, footprint-antialiased 7 km thin cirrus clouds, and NASA's 4K J2000 star atlas power `Auto`, `Night`, `Sunset`, `Live`, `Custom Hour`, and `Day` modes through one unified HDR pipeline.
- **Fallbacks**: Degrades automatically from WebGPU (`vgpu`) to a WebGL 2 CPU-simulated shader, then to a static SVG seascape.

## Controls

- `1` / `2` / `3` — Open Sea, Low Swell, Aerial camera
- `N` / `S` / `L` / `D` — Night, Sunset, Live, Day sky
- `Space` — Play / pause · DialKit (bottom-right) tunes sea state, clouds, camera, and location

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`
