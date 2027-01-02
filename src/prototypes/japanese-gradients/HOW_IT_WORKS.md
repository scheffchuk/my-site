# Japanese Gradients

A full-screen specimen study of thirty Japanese-inspired four-stop pigment gradients (Set I: Akane through Sumi; Set II: Yūnagi through Gofun; Set III: Shinonome through Kintsugi), matching Display P3 color stops, smooth eased transitions, and adaptive editorial typography.

## Pipeline

```
Select / Keys (← →, 1–0) ──▶ { active, prev } Index State
                                     │
       ┌─────────────────────────────┴─────────────────────────────┐
       ▼                                                           ▼
2-Layer Full-Screen CSS Background                      Single Stationary Overlay
├─ Container: prev Display P3 gradient                  ├─ Title, English & Kanji
└─ Fade child: active gradient (opacity 0→1, 240ms)     ├─ Gliding right-edge % ticks
                                                        ├─ sRGB / HEX stop table
                                                        └─ Borderless picker & copy icon
```

## Key Details

- **Display P3 color fidelity**: Emits `color(display-p3 R G B)` stops inside `@supports` with automatic sRGB fallback so saturated teals, greens, crimsons, and ambers match the original reference posters.
- **Smooth-eased stops**: Subdivides each gradient segment with eased intermediate stops to eliminate the sharp Mach-band crease that raw 4-stop linear gradients produce at middle stops.
- **Zero-ghosting 2-layer fade**: Keeps the previous gradient opaque across the viewport while a single keyed fade layer dissolves over it (`opacity: 0 → 1`, `240ms`), leaving typography, ticks, and the hex table stationary so text never double-exposes and ticks glide smoothly.
- **Single-orb picker**: Uses `@ui-sdk/react/select` (`presentation="auto"` — slim floating popover on desktop, bottom sheet on touch devices) behind a single active gradient orb alongside an icon-only CSS copy button, plus arrow-key and swipe navigation.

## Controls

- `←` / `→` or swipe — Cycle through all thirty gradients (`1`–`9`, `0` jump to `1`–`10`)
- `C` — Copy active CSS `linear-gradient(...)` declaration
- Click any hex row — Copy that stop's `#HEX` value

## Stack

`CSS Color 4 (Display P3)`, `@ui-sdk/react`
