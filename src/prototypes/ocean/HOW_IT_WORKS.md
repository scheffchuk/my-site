# Open Ocean

## What It Does

Real-time open-ocean simulator built on `vgpu` WebGPU compute and fullscreen raymarching shaders, featuring realistic cloudless day, sunset, twilight, and night skies driven by real astronomical Sun, Moon, and NASA starfield coordinates for the viewer's location. Two 256×256 JONSWAP + Phillips wave cascades evolve with quantized 10-second periodic dispersion, transform via workgroup-shared 2D IFFTs, build 32×32 conservative height bounds on the GPU, and shade physical water and sky optics with live DialKit tuning and a WebGL2 fallback.

## Architecture

```
Location (IANA timezone / GPS / DialKit lat-lon) + UTC Date
        │
        ▼
  astronomy.ts (NOAA Solar + Meeus 60-term Lunar + J2000 Precession/Nutation)
        │  sunDir, moonDir, illumDir, phase, angularRadius, localToJ2000, adaptation
        ▼
  OceanStage (CSS custom properties + Appearance sync + backend selection)
   ├── Primary: ocean-vgpu-renderer.ts (GPU-resident vgpu compute + render pipeline)
   │    ├── Once:     lut-cloud-foam.wgsl     ──► lutTex (256×256 rgba16float)
   │    │             lut-capillary.wgsl      ──► capTex (128×128 rgba16float)
   │    │             atmo-transmittance.wgsl ──► transTex (256×64 rgba16float)
   │    │             atmo-multiscatter.wgsl  ──► msTex (32×32 rgba16float)
   │    │             starmap-2020.webp       ──► starTex (4096×2048 rgba8unorm-srgb + mips)
   │    ├── On dirty: atmo-skyview.wgsl       ──► skyViewTex (256×144 rgba16float)
   │    │             spectrum-init.wgsl      ──► initialSpectrum (2×65536 vec4f)
   │    └── Per frame (single vgpu frame() command encoder):
   │         1. spectrum-time.wgsl        ──► fftBufA (6×65536 vec2f)
   │         2. fft-256.wgsl (rows+T)     ──► fftBufB
   │         3. fft-256.wgsl (cols+T)     ──► fftBufA (spatial h, dx, dz)
   │         4. surface-bake.wgsl         ──► hd0, sl0, hd1, sl1 (rgba16float)
   │         5. bounds-tiles.wgsl         ──► tileBounds (32×32 vec4f)
   │         6. bounds-global.wgsl        ──► globalBounds (H_max, H_min)
   │         7. bounds-dilate.wgsl        ──► blockMax, blockMin (3×3 dilated)
   │         8. ocean-render.wgsl (effect)──► hdrTarget (rgba16float) / Surface (Day)
   │         9. bloom-down/up.wgsl (6 lvl)──► Karis-averaged dual-filter HDR bloom
   │        10. ocean-post.wgsl (effect)  ──► vgpu Surface (AgX + white balance + IGN dither)
   │
   ├── Fallback 1 (lazy): OceanWebGLFallback + OceanCpuSimulation (RGBA16F + SRGB8_ALPHA8 WebGL2)
   └── Fallback 2:        OceanStaticFallback (SVG seascape)
```

## Frontend / API

- **Client-only**: Zero runtime ephemeris or location API calls. Astronomy runs locally in TypeScript using NOAA solar equations and Meeus periodic lunar tables validated against NASA/JPL Horizons DE441.
- **Location**: Auto-approximated on mount from the browser's IANA timezone, with a 1-click browser Geolocation action (`Use My Location`) in DialKit saved to `localStorage` under `skill-hunter:ocean:location`, plus manual Latitude/Longitude sliders.
- **Minimal UI**: A single icon-only sky switcher capsule (`Night`, `Sunset`, `Live`, `Day`) in the bottom-left and the collapsed DialKit toggle in the bottom-right keep the ocean and sky unobstructed.
- **Sky Modes**: `Auto` follows Appearance (Cloudless Astronomical Night in Dark mode, Classic Daylight in Light mode); explicit modes include `Night` (nearest dark astronomical night with visible Moon at your location), `Sunset` (local golden hour), `Live` (real-time UTC clock at your location), `Custom Hour` (0–24 h scrub), and `Day` (classic sunlit ocean).
- **Shortcuts**: `1` Open Sea, `2` Low Swell, `3` Aerial, `N` Night, `S` Sunset, `L` Live, `D` Day, `Space` Play/Pause.
- **Performance & Motion**: Dynamic resolution scaling (`0.50–1.00`, DPR capped at `2`), `IntersectionObserver` offscreen pause, synchronous `ResizeObserver` redraws, and `prefers-reduced-motion: reduce` (starts paused at `t = 0.0 s`).

## AI Usage

None. All wave synthesis, astronomy, atmospheric scattering, and procedural noise are deterministic GPU/CPU math.

## Key Dependencies & Attribution

- `vgpu` / `@vgpu/wgsl`: WebGPU compute pipelines, fullscreen `effect()`, `storage()`, `texture()`, `uniforms()`, `surface()`, and `frame()`.
- `dialkit`: Floating parameter inspector (`productionEnabled`, bottom-right, closed by default, synced to Appearance).
- `@ui-sdk/react`: Accessible `ToggleGroup` and `Toggle` primitives.
- **NASA SVS Deep Star Maps 2020** (`public/prototypes/ocean/starmap-2020.webp`): Equirectangular J2000 all-sky star atlas derived from NASA/Goddard Space Flight Center Scientific Visualization Studio (`https://svs.gsfc.nasa.gov/4851/`, Ernie Wright) using Hipparcos-2, Tycho-2, and Gaia DR2 (ESA/Gaia/DPAC). No NASA or ESA endorsement is implied.

## Component Tree

```
OceanPrototype
├── OceanStage
│   ├── <canvas> (WebGPU via mountOceanVgpu)
│   │   OR OceanWebGLFallback (lazy dynamic import)
│   │   OR OceanStaticFallback
│   └── OceanHud (minimal 4-icon Sky ToggleGroup)
└── DialRoot (bottom-right, theme-synced)
```

## Error Handling

- Missing `navigator.gpu`, adapter/device creation failure, or runtime `gpu.onError` disposes `vgpu` and switches to `OceanWebGLFallback`.
- Star atlas load failures leave the 1×1 placeholder texture bound without interrupting rendering.
- Missing `webgl2` context, shader errors, or `webglcontextlost` switch cleanly to `OceanStaticFallback`.
- Unmount cancels `requestAnimationFrame`, disconnects observers, removes listeners, and destroys GPU/WebGL resources.

## File Structure

```
src/prototypes/ocean/
├── HOW_IT_WORKS.md
├── metadata.ts
├── types.ts
├── data.ts
├── astronomy.ts
├── location.ts
├── star-atlas.ts
├── ocean-prototype.tsx
├── ocean-stage.tsx
├── ocean-hud.tsx
├── ocean-vgpu-renderer.ts
├── ocean-cpu-sim.ts
├── ocean-webgl-fallback.tsx
├── ocean-static-fallback.tsx
└── shaders/
    ├── atmo-transmittance.wgsl
    ├── atmo-multiscatter.wgsl
    ├── atmo-skyview.wgsl
    ├── lut-cloud-foam.wgsl
    ├── lut-capillary.wgsl
    ├── spectrum-init.wgsl
    ├── spectrum-time.wgsl
    ├── fft-256.wgsl
    ├── surface-bake.wgsl
    ├── bounds-tiles.wgsl
    ├── bounds-global.wgsl
    ├── bounds-dilate.wgsl
    └── ocean-render.wgsl
```
