# Open Ocean

Real-time WebGPU ocean and sky simulation driven by astronomical Sun, Moon, and starfield coordinates for your location.

## Pipeline

```
Location + UTC ──▶ Ephemeris (Sun, Moon, J2000 stars)
                         │
                         ▼
               vgpu Compute & Render
                 1. JONSWAP + Phillips spectra (2× 256²)
                 2. 2D IFFT wave height & slope bake
                 3. Conservative 32×32 height bounds
                 4. Raymarched water & atmospheric sky
                 5. 6-level HDR bloom + AgX tone mapping
```

## Key Details

- **Waves**: Two periodic 256×256 wave cascades evolve on the GPU via workgroup-shared 2D IFFTs and bake height/slope textures alongside conservative bounding tiles for fast raymarching.
- **Astronomy & sky**: Runs locally in TypeScript using NOAA solar equations, Meeus lunar tables, and a precomputed atmospheric transmittance/multiscatter LUT with NASA's 4K J2000 star atlas.
- **Location & modes**: Approximates coordinates from your timezone (with optional browser geolocation or manual lat/lon in DialKit). Supports `Auto`, `Night`, `Sunset`, `Live`, `Custom Hour`, and `Day`.
- **Fallbacks**: Degrades automatically from WebGPU (`vgpu`) to a WebGL 2 CPU-simulated shader, then to a static SVG seascape.

## Controls

- `1` / `2` / `3` — Open Sea, Low Swell, Aerial camera
- `N` / `S` / `L` / `D` — Night, Sunset, Live, Day sky
- `Space` — Play / pause · DialKit (bottom-right) tunes sea state, camera, and location

## Stack

`vgpu`, `@vgpu/wgsl`, `dialkit`, `@ui-sdk/react`
