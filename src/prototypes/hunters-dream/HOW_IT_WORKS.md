# Hunter’s Dream

## What It Does

Walk through @120NAP’s supplied Blender scene in Three.js with a chest-mounted camera. Look down to see the coat part over the stepping legs, or switch to flight for a wider view of the island.

## Architecture

```text
Hunter’s Dream Blender project + textures
    → evaluated meshes, render UVs, normals and camera poses
    → spatial batches + baked light → five GLBs → Three.js scene
    → reduced indices → lod.bin → distance-based mesh detail
    → full-size originals → KTX2 mipmaps → proximity-based streaming
    → BC4 masks + recovered height → finish.bin → surface shading
    → lamp and moon rays → radiance.bin → lighting and shafts
    → tileable slopes and gloss → grain.bin → fine detail
    → terrain and obstacle rays → ground.bin + surface.bin → grounded movement
    → movement + floor samples → gait, foot contacts and camera pose
    → foot contacts + footsteps-v2.bin → boots, coat, vegetation and room reflections
    → tailored meshes + boot.glb → first-person body → scene depth + shadows

Supplied extended MP3 → music.py → dream.m4a → streaming audio → shared mixer
```

## Frontend / API

Click the scene to capture the mouse and hide the interface. Escape releases the pointer. Dragging works without capture. Use WASD to move, Shift to run, and the arrow keys to turn or look up and down. F switches between walking and flight. Q and E descend and rise in flight. R resets the selected view. H toggles the interface outside capture. Losing focus releases movement keys.

On a phone, drag the thumbstick to walk and swipe the scene to look. Pushing the stick past its outer ring starts a run. Double-tap the scene to toggle the interface. The stick stays usable with the interface hidden.

The view arrows and number keys select a starting point. The three walking starts have room for a stride. The fourth uses the original Blender overlook camera. Returning from flight searches for a walkable cell within 1.6 m on each axis, falling back to the garden if necessary.

| Key | View         | Starting mode      |
| --- | ------------ | ------------------ |
| 1   | Workshop     | Walk               |
| 2   | The Doll     | Walk, initial view |
| 3   | Flower Field | Walk               |
| 4   | Overlook     | Fly                |

The iron gate between the garden and the flower field opens automatically when you approach from either side. It remains open until the viewer reloads. With reduced motion enabled, the gate opens immediately.

### Walking and the body camera

- The walking camera sits 1.43 m above the ground. It uses a wide lens with mild radial distortion and a short shutter effect on quick turns. Phone screens allow more vertical field of view. Graphics → Body camera motion switches off the sway, roll, breathing, impact, turn lag and shutter effect. The preference is saved locally. System reduced motion takes priority.
- The controller advances in steps of at most 1/120 s. Forward walking reaches 1.52 m/s and running reaches 3.86 m/s on level paths. Stair treads shorten the stride and reduce pace. A spring follows the sampled ground under the walker while collision checks use the unsmoothed height grid.
- Actual distance travelled drives foot contact, weight transfer and arm swing. A planted boot holds its ground until the next swing or turn. The opposite boot samples the upcoming tread. The compression after each landing is softer on grass and rugs.
- Two-segment legs bend toward the walking direction. Each knee pushes one panel of the coat forward. The torso, leather straps, bevelled buckles, cuffs, gloves and trousers use locally generated meshes and share the scene's light grid. The compositing pass places a soft shadow under each sole using reconstructed scene depth. Clothing movement and foot placement are approximations, especially on steep or irregular terrain.
- The body is visible when looking down in the enhanced walking view. Flight, original rendering, material inspection, shadow maps, reflection captures and the timed tour exclude the body. A short offscreen draw during loading uploads the meshes, shaders and boot textures before the first downward glance.
- [The ArtStation reference](https://www.artstation.com/artwork/gJyqwQ), [Andres Zambrano’s renders](https://www.zbrushcentral.com/t/hunter-bloodborne/214908) and [his clothing breakdown](https://80.lv/articles/004adk-001agt-002mrs-recreating-a-bloodborne-hunter) informed the cut and finishes. The project includes no artist mesh or images from those pages. The separate [Brown Leather Boot by Mint](https://mint.gg/free-3d-models/brown-leather-boot) is a CC0 GLB, stored under `bodycam/boot.glb` and fitted to both ankles at runtime.

### Footsteps and movement

Each planted boot triggers one of 26 recordings from the Footsteps v2 kit. The walker supplies the surface under the landing foot, side, speed and impact strength. Natural changes in stride control the timing. Stone and stairs share the hard heel, dirt and gravel share the gritty path, and the rug softens the timber contact. Grass uses the flower-field takes. The workshop gives the boots a slightly longer stereo reflection than the garden.

Twelve more recordings cover the coat, leaf brushes and a quiet weight shift on stopping. The coat alternates a stronger swing with a faint return. A brush can span several steps in the flowers. Muting, leaving the tab, switching views or flying clears pending movement sounds. The toolbar remembers the sound setting.

With sound enabled, the scene cache preloads one gzip-compressed mono WAV. Web Audio decodes it once when the scene opens the mixer. Playback selects individual recordings by offset and duration. This bank contains only movement sounds.

After decoding, the mixer measures the loudest sample in the first 40 ms of each boot recording at the device sample rate. It limits the initial heel strike and restores the full level as the sole lands. The movement mix plays at 25% of the v2 preview gain (−12 dB), including the heel, coat, leaves, scuffs and reflections. Wind, the hearth and the gate have independent levels.

On a direct visit, some touch browsers keep audio suspended until the first finger lifts. Tap the scene once before dragging the stick to hear the first stride. Contacts that occur while playback is blocked are discarded.

Rebuild the bank from the approved kit with Python 3 and its standard library. The packer verifies each source WAV against the kit manifest and adds silent padding between takes. The checked-in bank is ready to play without the source kit.

```sh
python3 scripts/hunters-dream/footsteps.py ~/Downloads/Hunters_Dream_footsteps_v2
```

The kit layers and processes these [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) Freesound recordings. The links identify the high-quality previews used for the 38 effects.

- fedsmoker [208531](https://freesound.org/people/fedsmoker/sounds/208531/)
- Fission9 [521587](https://freesound.org/people/Fission9/sounds/521587/), [521588](https://freesound.org/people/Fission9/sounds/521588/)
- Joao_Janz [571960](https://freesound.org/people/Joao_Janz/sounds/571960/)
- loganzsound [878284](https://freesound.org/people/loganzsound/sounds/878284/), [878285](https://freesound.org/people/loganzsound/sounds/878285/)
- ralph.whitehead [565704](https://freesound.org/people/ralph.whitehead/sounds/565704/)
- SoftDistortionFX [465299](https://freesound.org/people/SoftDistortionFX/sounds/465299/)
- sturmankin [272253](https://freesound.org/people/sturmankin/sounds/272253/)
- xkeril [788342](https://freesound.org/people/xkeril/sounds/788342/)

### Background music

Ryan Amon’s “Hunter’s Dream” starts when the world is ready and sound is enabled. If the browser blocks autoplay on a direct visit, the next keyboard, pointer or touch gesture in the scene retries playback. Switching views or flying keeps the same playhead. Muting, hiding the tab or starting a benchmark pauses the track. Leaving the scene releases the player and cancels pending requests.

The supplied extended recording repeats a passage lasting 196.325 seconds. The encoder removes one repetition with a 600 ms crossfade between matching samples, keeping the opening and final decay. The resulting 3:31 loop uses 160 kbps stereo AAC-LC at 44.1 kHz (4.26 MB). The music has its own gain of 0.32 before the shared master. The footsteps retain their independent movement gain.

The browser decodes the track as it plays. With Media Source Extensions, the player requests the opening 128 KiB, which includes the first complete six-second fragment. It refills when ten seconds or less remain, using 256 KiB requests or 128 KiB when the buffer drops below nine seconds. The player retains the compressed track for subsequent loops. A server that ignores the first byte range can return the whole file in one response.

To regenerate the file, run Python 3 with FFmpeg installed. The script checks the original MP3’s hash before applying its sample offsets.

```sh
python3 scripts/hunters-dream/music.py "$HOME/Downloads/1-03. Hunter's Dream (Extended).mp3"
```

### Graphics

Press G or the sliders button to open Graphics. V toggles the original WebGL shading at the current pose. Performance uses the embedded WebP textures. Balanced adds nearby full-resolution textures, material masks, parallax, volumetric mist, half-resolution horizon-based ambient occlusion (GTAO) with depth-aware bilateral upsampling, exposure, bloom, temporal anti-aliasing and a longer detail range. High and Cinematic add two cached directional shadow maps, denser parallax sampling, stronger GTAO and a reflection probe. Custom exposes individual settings. Static sectors sharing a material and vertex attribute layout are merged at load time into `THREE.BatchedMesh` groups with per-sector frustum culling and O(1) distance LOD switching (`lod.bin`). After sustained slow frames, adaptive quality first reduces mist and GTAO, then scales back reflections, bloom, GTAO and temporal anti-aliasing, followed by shadows, vegetation detail and finally rendering resolution. It recovers gradually.

The viewer loads local GLBs two at a time through a versioned Cache API store (`hunters-dream-assets-v7`, with `?v=v7` cache-busting queries on network fetches) so repeat visits skip network transfer, enables movement after three parts, defers `workshop-interior.glb` until approaching the Workshop doorway or choosing View 1 / Benchmark, then finishes the remaining meshes and loads sharper textures near the camera (including full-resolution `1024×1024` / `2048×2048` HD KTX2 maps for the Workshop exterior, Doll, Messenger Bath, and stone paths, plus a centered `1024×1024` lunar disc texture in `horizon.glb`). HD uses the browser GPU's supported compressed format through the Basis transcoder. The texture estimate includes the light grid, detail tile, material masks, decoded previews and boot maps with mipmaps, and loaded compressed mip levels. It excludes geometry, driver overhead and render targets. A scene with animation disabled draws on demand and reports zero FPS at rest. Reduced motion suppresses ambient movement. Hidden tabs pause drawing. There is no backend or account.

Moonlit Dream is the default. Blood Moon and Sunrise reinterpret the same geometry using different sky and lighting values. The shader uses shared baked visibility for all states. Local lights flicker over baked illumination. The lamp cores sit inside the eight metal housings, and nearby metal bars occlude the bright cores. The gate's shadow refreshes when the swing completes.

### Lighting and texture reconstruction

- The offline exporter uses Embree to trace a soft moon disc and multi-bounce cosine-weighted diffuse paths (`DREAM_BOUNCES`, default 2) at mesh vertices. At each hit, it samples the reflected material colour and incident lighting. It stores cool and warm contributions separately so the sky presets and lamp control can reuse the bake.
- A 240 × 80 × 200 grid with 40 cm spacing stores moon visibility and a compressed direction and intensity for warm lights. The renderer samples the grid at each surface and integrates 12 samples along each mist ray at quarter width and height. All six Workshop clerestory and fanlight windows (`mat_172.001`) glow from both outside and inside (with exterior dormer halos above the entrance), projecting angled moonlight pools with mullion shadows and slanting volumetric moonbeams from all four walls into the room (scaled by the sky preset, Moonlight and Mist sliders, and disabled in Original mode). Inside the Workshop fireplace (`mat_52.001` / `mat_54.001`), an animated brazier hearth fire with dancing flames, glowing coals, rising embers, a flickering warm point light and soft hearth crackle illuminates the right wall and rug. Depth limits the integration, so foreground objects block the effect. Lighting from static geometry is baked. Moving branches and the gate do not update this grid.
- The HD layer uses 106 surface maps across 134 materials, packed into `finish.bin` as near-lossless WebP frames (preserving independent R mask and G height channels) and decoded via `createImageBitmap`. The exporter reconstructs ten height fields by integrating the tangent-space slopes with a periodic screened Poisson solve. Height and surface variation share one texture on these materials. The parallax search uses five steps in Balanced and twelve with shadow maps, then fades away by ten metres. It changes the shading and texture coordinates while preserving collision and silhouettes.
- The source BC1 normal maps store gamma-encoded slopes in red and green, with independent data in blue. The renderer decodes both slopes, reconstructs the third component and treats the linear cloth and mud maps separately. A mipmapped 512 × 512 tile varies nearby grain and gloss.
- The enhanced post-processing path uses a packed R11F_G11F_B10F scene buffer where available and sRGB8 elsewhere. Bloom, highlight compression and local contrast run before display encoding. With temporal anti-aliasing and ambient motion enabled, supported devices accumulate jittered samples in half-float history buffers on a stable pixel grid. The resolver reprojects camera motion, checks depth and clamps history to the current neighbourhood. Cuts, resizes and setting changes clear the history. Reduced motion uses a single unjittered view.

## Repeating the performance test

1. Open Graphics and select Balanced. Wait for Ready. Choose Benchmark · 1080p. With HD enabled the test loads all hero replacement maps listed in `detail/index.json` before timing. The graphics panel hides during the run. Escape, Stop or switching tabs cancels it.
2. The benchmark fixes the drawing buffer at 1920 × 1080 and disables adaptive resolution and quality changes. It uses four moving camera shots and a 15 m gate traversal. Each section includes 1.2 seconds of warmup followed by five seconds of sampling. The original and enhanced renderers share this route. It preserves the four Blender camera poses independently of the new walking starts. To measure the moving outfit, walk with the camera pointed down outside the tour. The test restores the prior camera and gate pose.
3. Choose Export frame data after each run. JSON includes the renderer, adapter, browser, preset, actual drawing dimensions, initial scene preparation time, per-frame animation intervals, draw statistics and asynchronous GPU samples when WebGL timer queries are available. The frame count divided by elapsed sample time gives FPS. P95 is the 95th percentile of individual intervals. The enhanced WebGL report also records the number of masks, height maps and light cells, fallback status and which effects ran. GPU timing excludes disjoint and unresolved queries. Nonblocking WebGL fences allow up to three unfinished frames. If that queue fills, the next interval includes any skipped refreshes. Loading and warmup are outside the sample windows. WebGL errors invalidate the run and suppress both the score and the export.
4. Use WebGPU test for a separate Three.js TSL prototype. It uses the embedded previews, baked illumination and a simpler shading path. Results are useful for checking the backend, with a different workload from the full renderer.

Run the renderer and timing tests with Node 26 and check downloaded reports from the repository root.

```sh
node --test scripts/hunters-dream/*.test.mjs
node scripts/hunters-dream/check-report.mjs ~/Downloads/hunters-dream-benchmark.json
```

## Scene conversion

The sources are the user-supplied `Hunters_Dream_v1.blend` and `textures_v1.7z`. The original project is [Bloodborne | Hunter’s Dream by @120NAP](https://open3dlab.com/project/6b73d7b4-de90-468b-86be-149d744e05c9/). The Blender files were opened with embedded scripts disabled and left unchanged.

The export evaluates visible render meshes and converts positions from Blender coordinates to Three.js coordinates using (x, z, −y). It keeps the render UV layer and all 6,553,567 triangles. The exporter preserves valid corner normals, fills missing ones from the face direction and uses the up vector for missing normals on zero-area faces. The verifier decodes the exported normal streams and checks their lengths.

The exporter groups geometry by material and subdivides large batches spatially for frustum culling. Meshoptimizer reorders triangles in dense static meshes to reuse vertices and reduce overdraw. The exports use meshopt compression, quantized positions, WebP color and normal maps, and four vertex channels holding ambient occlusion, moon visibility, warm irradiance and indirect skylight. Blender cameras and light data are stored in scene extras.

The viewer approximates Blender materials, moonlight, clouds and warm local lighting in GLSL. The initial previews are reduced for browser memory. The detail layer stores full dimensions for every reduced map. KTX2 compression is lossy. Procedural Blender nodes, light linking and compositor output are not reproduced exactly. The GLBs contain static geometry. The Doll and other figures are part of the supplied scene.

The walking map is a 1024 × 1024 grid at 10 cm spacing. Offline rays sample ground surfaces and test headroom and lateral clearance. The ground surfaces include the island mesh beneath the flower field (`0_s00rp25_fb00_0x5305152a_id0351`), which fills gaps between grass patches. Obstacle checks include the workshop doors and the open gate. Heights use unsigned 16-bit millimeters, with zero for blocked cells. The corresponding surface grid stores a byte per cell for blocked space, stone, earth, grass, wood, carpet, stair treads or gravel. Both grids use the same downward rays. This representation supports one floor per cell. Free flight can reach spaces excluded by the walking map.

The tabletop map by EtchedInEldritch helped identify routes to test. The dimensions and heights come from the Blender scene. The gate in `garden.glb` uses two parent nodes with local hinge origins and signed `openAngle` values in radians. Their children contain the original ironwork and foliage. The walking grid uses the fully open pose, so the viewer starts the one-second swing seven metres away to clear the path at a run.

### Pure-TS asset optimization

To re-optimize the exported assets without running Python or Blender (border-locked `meshoptimizer` decimation with hero & tree protection, splitting `workshop.glb` into an exterior shell and on-demand `workshop-interior.glb`, WebP preview recompression, rebuilt `lod.bin`, hero-only mip-stripped KTX2s, near-lossless WebP `finish.bin`, and `boot.glb` compression), plus GPU-instanced flowers (`flowers-instances.bin`) and 3D ground foliage (`foliage-instances.bin` for `Bushes` and `Plant1`, keeping branch-aligned `Tree Leaves` and sculpted tombstone ivy intact):

```sh
node scripts/hunters-dream/optimize.ts
node scripts/hunters-dream/instance-flowers.ts
node scripts/hunters-dream/instance-foliage.ts
node scripts/hunters-dream/optimize.ts --lod-only
```

### Offline asset build

Use a Python 3.11 environment with the pinned requirements, bsdtar, and the Basis Universal 1.16.3 CLI. The build is specific to this source project. It reads the supplied files, evaluates meshes with Blender scripting disabled, bakes the light and navigation data with Embree, encodes the textures and validates the staged export before copying. The build also copies the checked-in boot model. Set DREAM_OUTPUT to an absolute directory to test in isolation.

```sh
uv venv --python 3.11 ~/.cache/dream-assets
uv pip install --python ~/.cache/dream-assets/bin/python -r scripts/hunters-dream/requirements.txt
export PYTHON="$HOME/.cache/dream-assets/bin/python"
export BASISU="$(command -v basisu)"
scripts/hunters-dream/build.sh ~/Downloads/Hunters_Dream_v1.blend ~/Downloads/textures_v1.7z
"$PYTHON" scripts/hunters-dream/verify.py
```

## AI Usage

No runtime model calls.

## Key Dependencies

Three.js, WebGL 2, GLTFLoader, MeshoptDecoder, React, next-intl, ui-sdk, Web Audio, HTML audio, optional Media Source Extensions and browser gzip decompression.

## Component Tree

```text
HuntersDreamPrototype
  Dream
    WebGL canvas
    Web Audio mixer with a looping music track
    Gallery link, sound, flight, reset and fullscreen controls
    View selector and touch stick
    Graphics panel and benchmark controls
    Optional WebGPU test canvas
```

## Error Handling

Browsers without AAC support in Media Source Extensions, or with failed range requests, fall back to playing the same file directly. If audio playback fails, navigation and the other sounds remain available.

A missing WebGL 2 context, context loss or required asset failure shows a localized message. If the movement bank fails to load or decode, walking and ambient audio continue. Re-enabling sound retries the load. If the boot cannot load, walking continues without the visible body. If the surface grid is missing, the controller uses level-path movement and stone firmness. Missing optional HD files retain the preview maps and show a fallback indicator. If the optional surface pack is missing or truncated the shader keeps base material values and disables parallax. WebGPU failure leaves the WebGL viewer available. Unmount aborts mesh requests and animation frames, disconnects observers and releases GPU resources. Outstanding texture jobs discard their results after unmount.

## File Structure

- `hunters-dream-prototype.tsx` and `metadata.ts` register the client entry and gallery metadata.
- `dream.tsx` and `dream.module.css` provide the controls and loading state.
- `world.ts` loads the scene and handles navigation, camera placement, rendering and disposal.
- `walking.ts` resolves ground contact, locomotion, gait and camera motion. `body.ts` poses the first-person rig. `outfit.ts` and `outfit-material.ts` build and shade the clothing.
- `materials.ts` preserves the original shading. `surfaces.ts`, `effects.ts` and `atmosphere.ts` implement the enhanced renderer, including half-resolution depth-aware volumetric ground mist driven by `ground.bin` terrain hollows and the luminous abyss cloud sea beyond the fence.
- `moon.ts` defines the lunar disc and screen-space circular projection (`projectMoon`) for WebGL and WebGPU. Its smooth edge scales with screen resolution, avoids gaps in the source texture's alpha mask, and stays round even near wide first-person frame corners while pre-compensating the walking barrel warp. WebGL blurs highlights at quarter resolution before compositing bloom.
- `detail.ts`, `batching.ts`, `flowers.ts` and `cache.ts` merge fixed sectors into `Uint16`-safe (`<= 60k` vertex) `THREE.BatchedMesh` groups (keeping tree canopies unbatched for driver portability), expand GPU-instanced flowers (`flowers-instances.bin`) and 3D foliage (`foliage-instances.bin`), compute root-anchored per-vertex wind sway weights, cache static assets in a versioned Cache API bucket, select reduced indices and load high-resolution textures. `radiance.ts` binds the light grid, packed surface data and Workshop window moonlight projection.
- `audio.ts` mixes music and movement recordings with synthesized wind, room tone and the iron gate creak. `scripts/hunters-dream/footsteps.py` packs the recordings into `public/prototypes/hunters-dream/footsteps-v2.bin`.
- `music.ts` streams `public/prototypes/hunters-dream/dream.m4a`, built by `scripts/hunters-dream/music.py`.
- `temporal.ts` owns the history buffers and camera reprojection for temporal anti-aliasing.
- `graphics.ts` and `panel.tsx` define the settings and graphics panel.
- `benchmark.ts`, `gpu-timing.ts` and `webgpu.ts` implement the timed route, GPU queries and optional TSL prototype.
- `scripts/hunters-dream/` contains the offline conversion and verification tools.
- `public/prototypes/hunters-dream/` contains the GLBs, KTX2 images, compressed lighting and navigation data, and gallery thumbnails.
