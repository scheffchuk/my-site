# 3D & WebGPU (`vgpu`)

`vgpu`, `@vgpu/wgsl` (`*.wgsl` Turbopack rule in `next.config.ts`), `vgpu/client` types (`src/global.d.ts`), `three`, and `@react-three/fiber` are installed. Follow the canonical pattern in `src/components/skill-hunter/`:

- **Client-only**: mark components `"use client"` and lazy-load heavy WebGL fallbacks with `next/dynamic(..., { ssr: false })`.
- **Progressive fallback**: check `typeof navigator !== "undefined" && "gpu" in navigator`; fall back to Three.js / React Three Fiber when WebGPU is unavailable or errors (`gpu.onError`), and to a clean static/SVG fallback if WebGL fails or loses context (`webglcontextlost`).
- **Dispose on unmount**: destroy GPU/Three.js buffers, textures, geometries, renderers, `ResizeObserver`, `IntersectionObserver`, and event listeners in effect cleanup. Handle rejections as soon as parallel asset requests start. Unmount can cancel a request before its loading stage awaits it.
- **Pause offscreen**: observe the canvas container with `IntersectionObserver` and cancel `requestAnimationFrame` when not intersecting.
- **Reduced motion**: listen to `(prefers-reduced-motion: reduce)` and disable continuous hover/ambient motion when active.
