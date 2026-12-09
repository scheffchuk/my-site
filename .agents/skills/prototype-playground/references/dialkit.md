# Control Panels (`DialKit`)

Group all tunable prototype parameters (speed, color, size, count, spring/motion timing) in a **DialKit** (`dialkit`) panel rather than ad-hoc inputs.

## Wiring

- In a client component, import `"dialkit/styles.css"`, `DialRoot`, and `useDialKit` (or `useDialKitController`) from `"dialkit"`.
- **Pass `productionEnabled`** (`<DialRoot productionEnabled ... />`) whenever users should interact with the panel — `DialRoot` defaults to `false` in production and renders `null` on Vercel without it.
- **Avoid top-bar collision**: `DialRoot` defaults to `position="top-right"`, which overlaps the sticky prototype header's switchers. Use `position="bottom-right"` (or `mode="inline"` inside a desktop side panel / mobile bottom sheet).
- **Sync Appearance**: pass `theme={resolvedTheme === "dark" ? "dark" : "light"}` from `useTheme()` so the panel follows the site's Appearance switcher rather than OS media alone.
- **Thumbnails**: pass `defaultOpen={false}` (or position inline) so the floating panel does not cover the subject during `pnpm thumbnails`.

## Randomize, Reset & Persistence

- Use `useDialKitController("Panel Name", config, { onAction, persist })` whenever a panel has actions (`useDialKit` returns read-only values).
- Include a **Randomize** action (`{ type: "action", label: "Randomize" }`) calling `controller.setValues(...)` alongside Reset (`controller.resetValues()`) whenever parameters can be randomized meaningfully.
- Persist user tweaks with `persist: { key: "skill-hunter:<slug>", storage: "localStorage" }`.
- `withDialKit` from `dialkit/next` is already wired in `next.config.ts` so dev mode can write tuned values back to source (no-op in production).
