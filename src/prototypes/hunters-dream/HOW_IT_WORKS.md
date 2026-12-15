# Hunter’s Dream

## What It Does

Walk through @120NAP’s supplied Blender scene in Three.js with a chest-mounted camera. Approach the Doll beside the stairs to hear her greeting, or switch to flight for a wider view of the island.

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

Environmental recordings → ambience.py → ambience-v1.mp3 → spatial audio → shared mixer
Walking camera → Doll proximity and visibility → Talk → localized subtitles + two voice clips
Supplied extended MP3s → music.py → dream.m4a + first-hunter.m4a
    → listener position → streamed music with a pause between tracks → shared mixer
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

### Talking to the Doll

From view 2, walk toward the Doll beside the lantern at the foot of the workshop stairs. Face her within 2.55 m to reveal **Talk**. Press X or E, click or tap the prompt, or left-click with the mouse captured. The same action advances a line. Both lines play automatically if you wait. Escape, walking away, changing views, entering flight or opening Graphics ends the conversation. You can talk again as soon as the prompt returns.

The walker leaves room around the Doll. The prompt checks the camera’s horizontal and vertical framing and stays visible to 2.85 m so footsteps do not make it flicker. Once the greeting starts you can look around. Moving 3.5 m away ends playback. The Doll keeps her original pose.

With sound enabled, approaching loads the supplied `doll_welcome_home.mp3` and `doll_desire.mp3` through the scene cache. The files are stored unchanged as `doll-welcome-home.mp3` and `doll-desire.mp3`. Web Audio plays 2.4 s from 0.20 s and 2.2 s from 0.45 s, preserving the pause between phrases. The voice uses stereo positioning and garden reflections. A separate gain node lowers the music during playback without changing its position or the volume of other sounds.

### Walking and the body camera

- The walking camera sits at eye height (1.86 m above the ground, matching The Doll’s gaze). It uses a wide lens with mild radial distortion and a short shutter effect on quick turns. Phone screens allow more vertical field of view. Graphics → Body camera motion switches off the sway, roll, breathing, impact, turn lag and shutter effect. The preference is saved locally. System reduced motion takes priority.
- The controller advances in steps of at most 1/120 s. Forward walking reaches 1.52 m/s and running reaches 3.86 m/s on level paths. Stair treads shorten the stride and reduce pace. A spring follows the sampled ground under the walker while collision checks use the unsmoothed height grid.
- Actual distance travelled drives foot contact, weight transfer and arm swing. A planted boot holds its ground until the next swing or turn. The opposite boot samples the upcoming tread. The compression after each landing is softer on grass and rugs.
- Two-segment legs bend toward the walking direction. Each knee pushes one panel of the coat forward. The torso, leather straps, bevelled buckles, cuffs, gloves and trousers use locally generated meshes and share the scene's light grid. The compositing pass places a soft shadow under each sole using reconstructed scene depth. Clothing movement and foot placement are approximations, especially on steep or irregular terrain.
- The body is visible when looking down in the enhanced walking view. Flight, original rendering, material inspection, shadow maps, reflection captures and the timed tour exclude the body. A short offscreen draw during loading uploads the meshes, shaders and boot textures before the first downward glance.
- [The ArtStation reference](https://www.artstation.com/artwork/gJyqwQ), [Andres Zambrano’s renders](https://www.zbrushcentral.com/t/hunter-bloodborne/214908) and [his clothing breakdown](https://80.lv/articles/004adk-001agt-002mrs-recreating-a-bloodborne-hunter) informed the cut and finishes. The project includes no artist mesh or images from those pages. The separate [Brown Leather Boot by Mint](https://mint.gg/free-3d-models/brown-leather-boot) is a CC0 GLB, stored under `bodycam/boot.glb` and fitted to both ankles at runtime.

### Footsteps and movement

Each planted boot triggers one of 26 recordings from the Footsteps v2 kit. The walker supplies the surface under the landing foot, side, speed and impact strength. Natural changes in stride control the timing. Stone and stairs share the hard heel, dirt and gravel share the gritty path, and the rug softens the timber contact. Grass uses the flower-field takes. The workshop gives the boots a slightly longer stereo reflection than the garden.

Twelve more recordings cover the coat, leaf brushes and a quiet weight shift on stopping. The coat alternates a stronger swing with a faint return. A brush can span several steps in the flowers. Muting, leaving the tab, switching views or flying clears pending movement sounds. The toolbar remembers the sound setting.

With sound enabled, the scene cache preloads one gzip-compressed mono WAV. Web Audio decodes it once when the scene opens the mixer. Playback selects individual recordings by offset and duration. This bank contains only movement sounds.

After decoding, the mixer measures the loudest sample in the first 40 ms of each boot recording at the device sample rate. It limits the initial heel strike and restores the full level as the sole lands. The movement mix plays at 25% of the v2 preview gain (−12 dB), including the heel, coat, leaves, scuffs and reflections. Environmental sounds and music have independent levels.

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

### Environmental sounds

The workshop fireplace at `(4.88, 44.08, -18.38)` blends 23 seconds of low fire and 19 seconds of wood crackle through one HRTF panner and the workshop reflections. The two layers first align again after 437 seconds. Both lose level and high frequencies with distance. An open doorway lets more sound through than the stone walls.

Water lapping and isolated droplets share the Messenger Bath. The two lanterns use separate sections of a wick recording. The garden has low wind and two directional canopy sources. Different start points and playback speeds keep the paired sources out of sync. The recorded gate release, hinge and stop follow the one-second swing.

Once playback is allowed, the scene cache loads a single 64 kbps mono MP3. Web Audio decodes the bank once. Each loop has a one-second crossfade and half a second of circular padding on either side. The mixer uses seconds for all clip boundaries so resampling to the device rate preserves the joins. Cameras without continuous rendering receive the latest listener pose after decoding.

To rebuild, use Python 3 with NumPy, SciPy and FFmpeg with libmp3lame. The packer checks each source hash. The WAV cuts come from `Hunters_Dream_sound_lab/01-recordings`. The numbered MP3s are the high-quality Freesound previews. All sources below are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

```sh
python3 scripts/hunters-dream/ambience.py "$HOME/Downloads/Hunters_Dream_ambience/sources"
```

| Source                                                                                               | Local input                    |
| ---------------------------------------------------------------------------------------------------- | ------------------------------ |
| PagDev, [Fireplace Sound loop](https://opengameart.org/content/fireplace-sound-loop)                 | `hearth-loop.wav`              |
| Sadiquecat, [Fireplace wood crackling](https://freesound.org/people/Sadiquecat/sounds/707262/)       | `707262.mp3`                   |
| Nox_Sound, [Forest wind](https://freesound.org/people/Nox_Sound/sounds/530908/)                      | `wind-loop.wav`                |
| ceich93, [Water lapping](https://freesound.org/people/ceich93/sounds/318064/)                        | `318064.mp3`                   |
| NikoletB, [Close-up stream droplets](https://freesound.org/people/NikoletB/sounds/846435/)           | `846435.mp3`                   |
| roisin.gleeson, [Candle wood wick flame](https://freesound.org/people/roisin.gleeson/sounds/680476/) | `680476.mp3`                   |
| celadon_noise, [Cemetery gate](https://freesound.org/people/celadon_noise/sounds/399448/)            | `iron-hinge-01.wav`            |
| RICHERlandTV, [Rusty Gate](https://freesound.org/people/RICHERlandTV/sounds/824572/)                 | `latch-01.wav`, `latch-02.wav` |

### Background music

Ryan Amon’s “Hunter’s Dream” plays in the garden and Workshop. Crossing the iron gate into the graveyard or jumping to the Flower Field starts Tsukasa Saitoh’s “The First Hunter”. The boundary follows the closed gate and the stone wall. It leaves 45 cm of clearance on each side so standing in the gateway keeps the current music. Walking and flying use the same listener position.

Each track loads on its first visit with sound enabled. Once the incoming track is ready, the current music fades out over one second. Both players pause for one second while footsteps and ambience continue. The new track then fades in over one second from its saved position. Turning back during the fade-out or pause cancels the switch and brings the original music back up.

If the browser blocks autoplay on a direct visit, the next keyboard, pointer or touch gesture retries playback. Muting, hiding the tab or starting a benchmark pauses both players. Only the current area’s track resumes. Leaving the scene releases both players and cancels pending requests.

The encoder removes duplicate passages from the supplied extended recordings with 600 ms crossfades between phase-aligned samples. It preserves the openings and final decays. Both loops use 160 kbps stereo AAC-LC at 44.1 kHz and a gain of 0.32 before the shared master. The encoder trims 11.3 dB from “The First Hunter” to match “Hunter’s Dream” at −24.4 LUFS. Footsteps and ambience keep independent levels.

| Track            | Repeated passages removed | Loop | Size    |
| ---------------- | ------------------------- | ---- | ------- |
| Hunter’s Dream   | 196.325 s                 | 3:31 | 4.26 MB |
| The First Hunter | 166.855 s and 73.002 s    | 5:09 | 6.24 MB |

The browser decodes the track as it plays. With Media Source Extensions, the player requests the opening 128 KiB, which includes the first complete six-second fragment. It refills when ten seconds or less remain, using 256 KiB requests or 128 KiB when the buffer drops below nine seconds. The player retains the compressed track for subsequent loops. A server that ignores the first byte range can return the whole file in one response.

To regenerate either file, run Python 3 with FFmpeg installed. The script checks the original MP3’s hash before applying its sample offsets.

```sh
python3 scripts/hunters-dream/music.py "$HOME/Downloads/1-03. Hunter's Dream (Extended).mp3"
python3 scripts/hunters-dream/music.py "$HOME/Downloads/2-13. The First Hunter (Extended).mp3"
```

### Graphics

Press G or the sliders button to open Graphics. V toggles the original WebGL shading at the current pose. Moonlit Dream is the default. Blood Moon and Sunrise use the same geometry and baked visibility with different sky and lighting values.

The viewer selects a starting preset using the renderer name, pointer type, `EXT_color_buffer_float`, `MAX_TEXTURE_SIZE`, CPU cores, device memory and Data Saver. Software renderers, touch devices and low-spec machines start on Performance. Integrated desktop graphics usually start on Balanced. Faster discrete GPUs and Apple Pro/Max chips can start on High or Cinematic. Custom exposes individual settings.

| Preset      | Drawing budget at 100% scale | Rendering features                                                                                                                                        |
| ----------- | ---------------------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Performance |             1,500,000 pixels | Embedded WebP textures, shorter foliage range and ground mist                                                                                             |
| Balanced    |             2,800,000 pixels | Nearby HD textures, material masks, parallax, GTAO, bloom and temporal anti-aliasing                                                                      |
| High        |             8,300,000 pixels | 3840 × 2160 output via TAAU (4.1 MP internal 3D scene above 1440p, 1:1 up to 1440p), two cached directional shadow maps, refined parallax, GTAO and probe |
| Cinematic   |             8,300,000 pixels | Native 3840 × 2160 where available, 2048px cached directional shadow maps, refined parallax, strongest GTAO and reflection probe                          |
| Custom      |             8,300,000 pixels | Individual controls with High's effect resolution limits                                                                                                  |

The renderer limits device pixel ratio to 2 and applies the preset pixel budget while preserving aspect ratio. When HDR temporal accumulation is active, the resolution slider and High's 4K internal budget scale the offscreen 3D scene target while keeping the TAAU history and final display pass at full output resolution. Without temporal accumulation, the slider scales the drawing buffer directly. Original uses a smaller 820,000-pixel budget during interaction. The benchmark always uses 1920 × 1080. After sustained slow frames, adaptive quality reduces mist and GTAO, then reflections, bloom and temporal effects, followed by shadows, foliage detail and finally resolution. It recovers gradually.

### Loading and visibility

The viewer fetches `ground.bin`, `radiance.bin` and `grain.bin` alongside the core GLBs. A versioned Cache API store (`hunters-dream-assets-v12`, with `?v=v12` on network requests) lets repeat visits reuse assets. With `KHR_parallel_shader_compile`, each core part queues its enhanced surface shaders against the same offscreen target as the forward pass. Lamps, glass, windows and coals with matching texture and vertex layouts share a shader program and select the emission effect once per draw. Entry unlocks after the three core parts and their shader preparation. Approaching the Workshop doorway, choosing View 1 or running the benchmark loads `workshop-interior.glb` and prepares its shaders, including the hearth, before marking it ready.

The remaining meshes and nearby high-resolution textures stream in separately. The detail pack includes WebP albedo maps up to 2048 × 2048 and Basis/KTX2 normal maps. Stripping a top mip during optimization updates both the level index and the KTX2 header count. Tree trunks and branches share a seamless 1024 × 1024 bark albedo and a linear 512 × 512 normal map projected along three world axes. Albedo maps use up to 16× anisotropic filtering and normal maps up to 8×. The texture estimate includes the light grid, detail tile, material masks, decoded previews, boot maps with mipmaps and loaded detail textures. It excludes geometry, driver overhead and render targets.

Static sectors sharing a material and vertex layout merge into `THREE.BatchedMesh` groups with per-sector frustum culling and constant-time distance LOD switching (`lod.bin`). Inside the Workshop, zone culling skips lower exterior sectors hidden behind stone walls while keeping the sky, Moon, doorway steps and tall canopies visible through openings. With animation disabled the viewer draws on demand and reports zero FPS at rest. Reduced motion suppresses ambient movement. Hidden tabs pause drawing. There is no backend or account.

### Lighting and texture reconstruction

- The offline exporter uses Embree to trace a soft moon disc and multi-bounce cosine-weighted diffuse paths (`DREAM_BOUNCES`, default 2) at mesh vertices. At each hit, it samples the reflected material colour and incident lighting. It stores cool and warm contributions separately so the sky presets and lamp control can reuse the bake.
- A 240 × 80 × 200 grid with 40 cm spacing stores moon visibility and a compressed direction and intensity for warm lights. Moving branches and the gate leave this grid unchanged. The gate's directional shadow refreshes after the swing. The eight lamp cores sit inside their metal housings so nearby bars occlude them.
- The six Workshop windows (`mat_172.001`) project light pools with mullion shadows and cast slanting beams through the room. Surface shading skips the projection outside the room or when the surface faces away from the moon. The shadow inspection view retains the full projection. The shaft pass checks whether the visible ray segment can reach the room, including views through the doorways, before evaluating windows along that ray. The hearth (`mat_52.001` and `mat_54.001`) adds animated fire, embers, warm light and fireplace audio.
- The HD layer uses 106 surface maps across 134 materials in `finish.bin`. Near-lossless WebP frames preserve independent mask and height channels. The exporter reconstructs ten height fields from tangent-space slopes with a periodic screened Poisson solve. Parallax takes five linear steps on Balanced. With shadow maps it takes up to six linear steps and two bisections, then interpolates the crossing using stable texture gradients. Three light-direction samples reuse the resolved height for self-shadowing. Relief fades out at ten metres and preserves collision and silhouettes.
- The source BC1 normal maps store gamma-encoded slopes in red and green, with independent data in blue. The renderer decodes both slopes, reconstructs the third component and treats the linear cloth and mud maps separately. A mipmapped 512 × 512 tile varies nearby grain and gloss. Two drifting, wind-sheared samples of its gloss channel supply the broad sky cover and finer cloud wisps.

### Enhanced WebGL frame

1. After any cached shadow or reflection updates, the renderer sets up a single-sample scene target with a depth texture. It uses packed `R11F_G11F_B10F` when supported and sRGB8 otherwise. The default WebGL backbuffer also has MSAA disabled. Original and material inspection modes draw directly to the canvas.
2. A depth-only draw on camera layer 4 uses the same vertex shader, batch transforms, LODs, projection jitter and double-sided geometry as the forward draw. Layer 3 includes off-camera shadow casters and stays separate. Cutouts, swaying vegetation, the walking body, sky and atmospheric layers skip the depth prepass. The forward pass clears colour, keeps depth and accepts equal or nearer fragments, so opaque walls can reject hidden shading work.
3. With HDR, temporal anti-aliasing and ambient motion enabled, the colour resolver accumulates sub-pixel jittered samples in full-output-resolution half-float history buffers (8 Halton samples at 1:1 native; 16 Halton samples when temporally upscaling via TAAU, using unjittered sub-pixel weighting, 5-tap Catmull-Rom history reconstruction, closest-depth cross dilation, and a compensating negative texture mip bias in the surface shader). It reprojects between unjittered pixel grids, checks depth and clamps history to the current neighbourhood. Camera cuts, resizes and setting changes invalidate history. Reduced motion uses an unjittered view.
4. GTAO combines a 72 cm horizon search with 16 cm contact occlusion at half width and height, capped at 1280 × 720. Balanced with temporal accumulation rotates two slices each frame, with three steps on each side. Other presets and single-frame rendering use three slices. Since GTAO follows the colour resolve, it reprojects its own pair of RG8 occlusion and depth buffers using the same camera transform and history resets.
5. Ground mist follows terrain hollows and the cloud sea beyond the fence. Performance and Balanced use quarter width and height with 12 steps. High, Cinematic and Custom use half width and height with 16 steps. Mist is capped at 960 × 540. Highlights and up to 12 depth-limited shaft samples share a quarter-size target capped at 960 × 540. Dual Kawase bloom uses a Karis prefilter and three passes on Balanced or five on High, Cinematic and Custom.
6. The composite reads scene depth once per pixel for boot shadows, GTAO, mist and shafts. Five-tap bilateral filters reconstruct occlusion and mist using each target's actual texel spacing. The display pass also handles spatial anti-aliasing when needed, contrast-adaptive sharpening, highlight compression, local contrast and 24 fps film grain before display encoding.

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
    Web Audio mixer with location-based music
    Contextual Talk button and live subtitles
    Gallery link, graphics and sound controls
    View selector and touch stick
    Graphics panel and benchmark controls
    Optional WebGPU test canvas
```

## Error Handling

Muted visits use the timed subtitles without fetching voice clips. If audio is unavailable, subtitles still advance. Playback retries failed recordings on the next conversation. Skipping or leaving invalidates pending audio so late downloads cannot start a stale line.

If the environmental bank fails to load or decode, music and movement still work. Enabling sound again retries the bank. Without a panner the mixer keeps the same distance and wall filtering for the continuous sources.

Browsers without AAC support in Media Source Extensions, or with failed range requests, fall back to playing the same file directly. If audio playback fails, navigation and the other sounds remain available.

A missing WebGL 2 context, context loss or required asset failure shows a localized message. If the movement bank fails to load or decode, walking and ambient audio continue. Re-enabling sound retries the load. If the boot cannot load, walking continues without the visible body. If the surface grid is missing, the controller uses level-path movement and stone firmness. Missing optional HD files retain the preview maps and show a fallback indicator. If the optional surface pack is missing or truncated the shader keeps base material values and disables parallax. WebGPU failure leaves the WebGL viewer available. Unmount aborts mesh requests and animation frames, disconnects observers and releases GPU resources. Outstanding texture jobs discard their results after unmount.

## File Structure

- `hunters-dream-prototype.tsx` and `metadata.ts` register the client entry and gallery metadata.
- `dream.tsx`, `dream.module.css`, `entry-dialog.tsx`, and `entry-dialog.module.css` provide the Bloodborne-inspired ornate wrought-iron loading & entry dialog (“Return to the Hunter’s Dream?” with YES/NO selection and audio unlock) and the minimal in-world HUD controls.
- `doll.ts` checks interaction range and view, advances the greeting and mixes the two supplied voice lines.
- `world.ts` loads the scene and handles navigation, camera placement, rendering and disposal.
- `walking.ts` resolves ground contact, locomotion, gait and camera motion. `body.ts` poses the first-person rig. `outfit.ts` and `outfit-material.ts` build and shade the clothing.
- `materials.ts` preserves the original shading. `surfaces.ts`, `effects.ts`, `temporal.ts` and `atmosphere.ts` implement the enhanced renderer. `graphics.ts` defines drawing and effect resolution limits.
- `moon.ts` defines the lunar disc and screen-space circular projection (`projectMoon`) for WebGL and WebGPU. Its smooth edge scales with screen resolution, avoids gaps in the source texture's alpha mask, and stays round even near wide first-person frame corners while pre-compensating the walking barrel warp. WebGL blurs highlights at quarter resolution before compositing bloom.
- `detail.ts`, `batching.ts`, `flowers.ts` and `cache.ts` merge fixed sectors into `Uint16`-safe (`<= 60k` vertex) `THREE.BatchedMesh` groups (keeping tree canopies unbatched for driver portability), expand GPU-instanced flowers (`flowers-instances.bin`) and 3D foliage (`foliage-instances.bin`), compute root-anchored per-vertex wind sway weights, cache static assets in a versioned Cache API bucket, select reduced indices and load high-resolution textures. `radiance.ts` binds the light grid, packed surface data and Workshop window moonlight projection.
- `audio.ts` mixes music, movement and environmental recordings through the common volume control. `scripts/hunters-dream/footsteps.py` packs the recordings into `public/prototypes/hunters-dream/footsteps-v2.bin`.
- `ambience.ts` positions the recordings packed by `scripts/hunters-dream/ambience.py` into `public/prototypes/hunters-dream/ambience-v1.mp3`.
- `music.ts` streams `dream.m4a` and `first-hunter.m4a` from `public/prototypes/hunters-dream/` and handles the pauses and fades between them. Both are built by `scripts/hunters-dream/music.py`.
- `temporal.ts` owns the history buffers and camera reprojection for temporal anti-aliasing.
- `graphics.ts` and `panel.tsx` define the settings and graphics panel.
- `benchmark.ts`, `gpu-timing.ts` and `webgpu.ts` implement the timed route, GPU queries and optional TSL prototype.
- `scripts/hunters-dream/` contains the offline conversion and verification tools.
- `public/prototypes/hunters-dream/` contains the GLBs, KTX2 images, compressed lighting and navigation data, and gallery thumbnails.
