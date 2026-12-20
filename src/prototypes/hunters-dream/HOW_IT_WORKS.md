# Hunter’s Dream

Walk or fly through @120NAP’s Bloodborne Hunter’s Dream scene in Three.js at 60 fps, with grounded first-person locomotion, spatial audio, and Doll dialogue.

## Pipeline

```
Blender scene (6.5M tris)
  ├── Offline bake: Meshopt GLBs, distance LODs, KTX2 detail maps,
  │                 multi-bounce Embree light grid, 1024² walk grid
  └── Runtime WebGL 2 renderer
        ├── Batched static sectors + GPU-instanced flowers & foliage
        ├── Depth prepass + parallax relief + Workshop light shafts
        ├── TAA / TAAU, half-res GTAO, volumetric mist, Kawase bloom
        └── Web Audio mixer (footsteps, HRTF ambience, streamed OST)
```

## Key Details

- **Streaming & batching**: Core GLBs and light/walk grids load first and cache via the Cache API; Workshop interior and nearby 2K KTX2/WebP detail textures stream on demand. Static sectors merge into `THREE.BatchedMesh` groups with per-sector culling and distance LODs.
- **Enhanced frame**: Renders to an HDR target with depth prepass, temporal anti-aliasing / 4K TAAU upscaling, reprojected GTAO, ground mist, dual Kawase bloom, and adaptive quality scaling.
- **Locomotion & the Doll**: A 1024×1024 walk grid drives grounded footsteps, terrain firmness, coat/leg animation, and an auto-opening iron gate. Approaching the Doll beside the stairs lets you trigger localized dialogue with voice playback.
- **Spatial audio**: Packs 38 surface-aware footstep/coat takes, HRTF-panned ambient loops (hearth, lanterns, bath, wind, gate), and seamless MSE-streamed music crossfading between the Workshop/garden and the Flower Field.

## Controls

| Key       | Action                                           |
| --------- | ------------------------------------------------ |
| `WASD`    | Move (`Shift` to run) · `Q` / `E` rise & descend |
| `1` – `4` | Workshop, The Doll, Flower Field, Overlook       |
| `F` / `R` | Walk / fly toggle · Reset view                   |
| `E` / `X` | Talk to the Doll                                 |
| `G` / `V` | Graphics panel · Toggle original shading         |
| `H`       | Toggle HUD (double-tap on touch)                 |

## Graphics Presets

| Preset      | Budget (100%) | Highlights                                             |
| ----------- | ------------: | ------------------------------------------------------ |
| Performance |        1.5 MP | Preview textures, shorter foliage range, ground mist   |
| Balanced    |        2.8 MP | HD textures, parallax, GTAO, bloom, TAA                |
| High        |        8.3 MP | 4K output via TAAU, cached directional shadows, probe  |
| Cinematic   |        8.3 MP | Native 4K where available, 2K shadows, strongest GTAO  |

## Stack

`three`, WebGL 2, `meshoptimizer`, KTX2/Basis, Web Audio, Media Source Extensions, `@ui-sdk/react`
