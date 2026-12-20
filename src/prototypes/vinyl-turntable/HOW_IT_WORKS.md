# Vinyl Turntable

A groove-up physical record player in Three.js with real-time `AudioWorklet` stylus-contact synthesis.

## Pipeline

```
MP3 / Synth EP / Dropped Audio
        │
        ▼
  Mastering Worker
    ├── 45/45 stereo lathe cut (RIAA pre-emphasis, variable pitch)
    └── Seeded pressing flaws (warp, dust, scratches, roughness)
        │
        ├──▶ Three.js Scene (PBR deck, spiral-groove shader, macro DoF)
        └──▶ AudioWorklet (8× upsampling, Hertzian wall contact, RIAA out)
```

## Key Details

- **On-device mastering**: Decodes the default track, procedural EPs, or any dropped local audio file in a Web Worker, cutting a spiral groove and modulation texture while rendering an instant frame-0 disc preview.
- **Contact physics**: An `AudioWorklet` traces the pressed groove with 8× Kaiser-sinc upsampling, 2-DOF Hertzian stylus contact, platter inertia, hand scratching, and RIAA de-emphasis.
- **Pressing & deck finishes**: DialKit switches between jet-black PVC and custom colored pressings (`Translucent`, `Solid PVC`, `Smoked Marble`, `Splatter Wax`) with CSS color + alpha translucency, alongside five deck finishes and cartridge/pressing knobs.
- **Direct manipulation**: Orbit and pinch/scroll into macro stylus zoom, click the 3D deck buttons (`START·STOP`, `33`, `45`, cue lever), drag the ±8% quartz-lock pitch fader, drag the tonearm, or scratch the platter.

## Controls

- `Space` — Start / stop motor · `C` — Cue arm · `B` — Knock table
- `Z` — Stylus macro zoom · `R` — Reset view · Drag & drop any audio file onto the stage

## Stack

`three`, Web Audio (`AudioWorklet`), Web Workers, `dialkit`, `@ui-sdk/react`
