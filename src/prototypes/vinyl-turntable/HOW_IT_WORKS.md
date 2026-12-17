# Vinyl Turntable

## What It Does

A groove-up physical vinyl record player rendered in WebGL2 with real-time Web Audio `AudioWorklet` contact mechanics. The default bundled track (`Everything In Its Right Place`, size-optimized 96 kbps ABR MP3), procedural synthesized EPs, or any dropped local audio file are cut by a simulated 45/45 stereo mastering lathe into spiral groove walls, pressed with seeded physical flaws, and traced back by a simulated diamond stylus, cantilever, and pivoting 9" tonearm — plus a DialKit color toggle for switching between classic jet-black PVC and custom colored vinyl pressings.

## Architecture

```
[Bundled MP3 / Synthesized EP / Dropped Audio File]
                │
                ▼
     mastering.worker.ts (Web Worker)
       ├── synth-records.ts (procedural stereo tracks)
       ├── lathe-press.ts: cutGrooves() (RIAA pre-emphasis, de-esser, variable pitch)
       ├── lathe-press.ts: pressRecord() (roughness, dust, scratches, warp, echo)
       └── lathe-press.ts: buildModulationMap() (R8 RMS slope texture)
                │
        ┌───────┴───────────────────────────────┐
        ▼                                       ▼
TurntableRenderer (WebGL2)          VinylTurntableProcessor (AudioWorklet)
  ├── 2048² PCF shadow pass           ├── 8× Kaiser-sinc upsampling + tip dilation
  ├── GGX PBR deck + strobe dots      ├── 2-DOF Hertzian wall contact + friction
  ├── Spiral groove + color shader    ├── Platter inertia + hand scratching
  └── Procedural worn paper label     ├── LCR cartridge + RIAA de-emphasis
        │                                       │
        └───────────────┬───────────────────────┘
                        ▼
              TurntableStage (React)
                ├── Pointer orbit / pinch / arm drag / platter scratch / tap-to-cue
                ├── RecordShelfPopover (@ui-sdk/react/popover)
                ├── GrooveHud (live 5-groove microscope canvas + telemetry)
                └── DialRoot (color vinyl toggle, vinyl tint, deck finish, physics knobs)
```

## Frontend / API

- **Client-only rendering & DSP**: zero server endpoints; the default track (`/prototypes/vinyl-turntable/everything-in-its-right-place.mp3`) is decoded via `OfflineAudioContext` and cut/pressed on-device in a Web Worker (`mastering.worker.ts`), alongside procedural synthesized EPs and custom dropped audio, with an immediate frame-0 preview disc (`buildInitialDiscPreview`) so the WebGL2 deck renders instantaneously.
- **Direct Manipulation & Shortcuts**:
  - Orbit camera by dragging empty space; scroll or two-finger pinch to zoom all the way into the diamond stylus.
  - Once powered on, drag the tonearm/headshell to reposition the needle, drag the vinyl disc to scratch with platter inertia, or quick-click any groove band to auto-cue directly there.
  - Drop audio files anywhere on the stage (or pick via the Records popover) to cut custom tracks into the spiral.
  - Keyboard: `Space` (Start/Stop motor), `C` (Cue up/down), `B` (Knock table), `Z` (Stylus macro zoom), `R` (Reset camera view).
- **DialKit Controls**:
  - `colorVinyl` boolean toggle switches the record shader and beveled edge between classic black PVC and a colored translucent pressing (`vinylColor` picker), paired with `deckFinish` (`obsidian`, `silver`, `sand`, `cosmic-orange`, `anodized-silver`), playback `speed` (`33`, `45`, `78`), `volume`, collapsible `cartridge` and `pressing` folders, and actions (`Start / Stop`, `Cue Up / Down`, `Knock Table`, `Press Again`, `Randomize`, `Reset`).
  - Persisted under `skill-hunter:vinyl-turntable:knobs`, synced with the site's light/dark Appearance switcher, and collapsed by default (`defaultOpen={false}`).
- **Responsive & Appearance**:
  - Full-bleed responsive stage adapting WebGL2 camera distance by aspect ratio (`375px` mobile through `1440px`+ desktop) with 44×44px touch targets on floating pills and buttons.
  - Adapts WebGL2 studio lighting, tabletop albedo, and HUD palette automatically between dark studio and light gallery Appearance.
  - Honors `prefers-reduced-motion: reduce` (snaps camera easing, halts animated EQ bars) and pauses `requestAnimationFrame` when offscreen via `IntersectionObserver`.

## AI Usage

None. All audio synthesis, mastering DSP, physical contact simulation, and WebGL2 rendering run locally on the client.

## Key Dependencies

- `dialkit` (`DialRoot`, `useDialKitController`) — live color toggle, color picker, finish selector, cartridge/pressing knobs, and actions
- `@ui-sdk/react/popover` & `@ui-sdk/react/button` — accessible record shelf popover and action buttons
- `lucide-react` — crisp monochrome chrome icons
- `next-themes` — light/dark Appearance synchronization
- Browser native WebGL2, Web Audio (`AudioWorklet`), and Web Workers

## Component Tree

```
PrototypePage (RSC: src/app/[locale]/(skill-hunter)/skill-hunter/[slug]/page.tsx)
└── VinylTurntablePrototype (client: vinyl-turntable-prototype.tsx)
    ├── TurntableStage (turntable-stage.tsx)
    │   ├── WebGL2 <canvas> (TurntableRenderer) | VinylFallback (SVG fallback)
    │   ├── RecordShelfPopover (record-shelf-popover.tsx)
    │   ├── Power-on Button (@ui-sdk/react/button)
    │   └── GrooveHud (groove-hud.tsx)
    └── DialRoot (dialkit, bottom-right)
```

## Error Handling

- Falls back cleanly to `VinylFallback` SVG when WebGL2 is unavailable or `webglcontextlost` fires.
- Falls back to asynchronous main-thread mastering if Web Worker construction is restricted.
- Guards Web Audio startup against missing gesture / browser autoplay suspension, returning cleanly to an interactive retry state if `AudioContext.resume()` fails.
- Numerical blow-up guard inside `AudioWorklet` lifts the stylus and resets filter states if extreme forces occur.
- Disposes all WebGL2 buffers/VAOs/textures/FBOs/programs, `AudioContext`, `Worker`, `Blob` URLs, observers, and listeners on unmount.

## File Structure

- `src/prototypes/vinyl-turntable/metadata.ts` — English prototype metadata
- `src/prototypes/vinyl-turntable/types.ts` — domain, physics, telemetry, and DialKit types
- `src/prototypes/vinyl-turntable/data.ts` — SI physical constants, stylus profiles, swappable `RECORD_PRESETS`, deck finish palettes, default knobs, and randomizer
- `src/prototypes/vinyl-turntable/dsp-math.ts` — RIAA constants, seeded PRNG, Baerwald tonearm geometry, and Catmull-Rom spiral lookup math
- `src/prototypes/vinyl-turntable/synth-records.ts` — original procedural multi-track EP synthesizers
- `src/prototypes/vinyl-turntable/lathe-press.ts` — 45/45 mastering lathe, seeded pressing plant, modulation map builder, and frame-0 disc preview
- `src/prototypes/vinyl-turntable/mastering.worker.ts` — off-main-thread Web Worker running synthesis, cutting, and pressing
- `src/prototypes/vinyl-turntable/worklet-engine.ts` — self-contained `AudioWorkletProcessor` Blob generator with oversampled Hertzian contact physics
- `src/prototypes/vinyl-turntable/mesh-builders.ts` — 4×4 matrix math and procedural WebGL2 geometry generators
- `src/prototypes/vinyl-turntable/shaders.ts` — GLSL ES 3.00 studio PBR, shadow map, spiral groove, colored vinyl, and light/dark appearance shaders
- `src/prototypes/vinyl-turntable/label-canvas.ts` — 1024×1024 worn paper center label canvas texture with custom studio crest
- `src/prototypes/vinyl-turntable/turntable-renderer.ts` — WebGL2 turntable scene renderer, shadow FBO, camera, ray picking, and GPU cleanup
- `src/prototypes/vinyl-turntable/groove-hud.tsx` — live 2D groove microscope canvas and physical telemetry readout
- `src/prototypes/vinyl-turntable/record-shelf-popover.tsx` — `@ui-sdk/react/popover` record picker, audio file upload trigger, and camera reset button
- `src/prototypes/vinyl-turntable/vinyl-fallback.tsx` — architectural SVG fallback when WebGL2 is unavailable
- `src/prototypes/vinyl-turntable/vinyl-turntable.module.css` — scoped styles using site CSS tokens and mobile-first breakpoints
- `src/prototypes/vinyl-turntable/turntable-stage.tsx` — interactive canvas stage, Web Audio bridge, pointer/keyboard handlers, and lifecycle management
- `src/prototypes/vinyl-turntable/vinyl-turntable-prototype.tsx` — thin entry component wiring DialKit and `TurntableStage`
- `src/prototypes/vinyl-turntable/HOW_IT_WORKS.md` — this document
