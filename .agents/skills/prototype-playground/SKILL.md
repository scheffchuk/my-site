---
name: prototype-playground
description: Skill Hunter prototype playground (/skill-hunter). Use when creating or editing prototypes under src/prototypes/ or src/lib/prototypes.ts, or capturing playground thumbnails.
---

# Skill Hunter Prototype Playground

## Steps

1. **Scaffold `src/prototypes/<slug>/`** (kebab-case) with `metadata.ts`, `HOW_IT_WORKS.md`, and decomposed files: a thin entry component (`<slug>-prototype.tsx`, ~60 lines), plus separate `types.ts`, `data.ts`, pure logic modules, and focused UI components. Done when every file lives under `src/prototypes/<slug>/` with zero imports from other prototypes.
2. **Register** metadata in `src/lib/prototypes.ts` and a client-side `next/dynamic` entry for the slug in `src/components/skill-hunter/prototype-renderer.tsx` (use `{ ssr: false, loading: PrototypeLoadingShell }` for canvas/WebGL/WebGPU prototypes and omit `ssr: false` for DOM-based prototypes — keeps per-prototype JS chunks isolated so each `/skill-hunter/<slug>` page only downloads its own bundle).
3. **Capture thumbnails** against a running server (`pnpm dev` or `pnpm start`):
   - Single or named prototypes: `pnpm thumbnails <slug> [slug2...]`
   - Missing only: `pnpm thumbnails --missing`
   - All (required after global style changes): `pnpm thumbnails`
   - Custom port: `--base-url http://localhost:<port>`
     Done when `public/prototypes/<slug>/{light,dark}.png` exist and both PNGs have been visually inspected with no clipped, stale, or occluded subject.
4. **Verify before finishing**:
   - `pnpm exec tsc --noEmit`, `pnpm knip` (zero new issues), Prettier on touched files, and `pnpm build` (confirm `/sitemap.xml` includes public prototypes and excludes `private: true`).
   - Check `/skill-hunter` and `/skill-hunter/<slug>` in `agent-browser` (isolated `--session`, closed when done) at `375px` and `1440px` in light and dark Appearance, clicking through interactions with zero page errors.

## Branch References

Read the matching sibling reference only when your prototype enters that branch:

- **Tunable parameters / control panels** -> [`references/dialkit.md`](references/dialkit.md)
- **3D / WebGPU (`vgpu`) / WebGL** -> [`references/webgpu.md`](references/webgpu.md)
- **AI-backed prototypes** -> [`references/ai.md`](references/ai.md)

## Rules for Every Prototype

### Metadata & Privacy

- Export `metadata: PrototypeMetadata` from `@/lib/prototypes` (`title`, `description`, `tags`, `createdAt`, `updatedAt`, optional `private`, optional `credits`).
- Keep `description` concise and punchy (~30–40 chars) so it fits a single gallery card line without ellipsis (e.g. `"Hunter's Dream in the browser, 60fps"`).
- Keep `tags` to 2–3 lowercase entries covering the prototype **type** first and its **main technologies** after (e.g. `["3d", "webgpu", "three.js"]`, `["interaction", "motion", "css-3d"]`); avoid style/camera/origin labels like `first-person` or `remix`.
- Keep `metadata.ts` English-only; put gallery and chrome strings in all 4 `messages/*.json` files.
- Bump `updatedAt` on every edit (gallery sorts newest-first by `createdAt`).
- **Public by default**. Set `private: true` to opt out: production returns 404, omits the prototype from gallery, `generateStaticParams`, and `src/app/sitemap.ts`, and sets `robots: { index: false, follow: false }` (direct URL remains accessible in `next dev` with a "Private" badge).

### Documentation (`HOW_IT_WORKS.md`)

Keep `HOW_IT_WORKS.md` concise and reader-friendly (rendered via MDX inside the prototype's full-screen How it works & Credits modal, so keep Markdown MDX-safe):

- Lead with `# <Title>` and a 1–2 sentence overview (avoid repeating the gallery description verbatim).
- **Pipeline / Architecture**: compact ASCII data-flow diagram.
- **Key Details**: 3–4 tight, non-redundant bullets covering the interesting mechanics, rendering, physics, or fallbacks.
- **Controls** (optional): compact shortcut list or table when interactive shortcuts exist.
- **Stack**: single-line list of main libraries/APIs.
- Keep `metadata.ts` `credits` focused on the original reference author/URL (for remixes), external assets, data, music, or design inspiration (skip repeating stack libraries already in `Stack` and `tags`).

### UI, Layout & Craft

- **Components**: build interactive prototype primitives with `@ui-sdk/react` and `@ui-sdk/core` (follow `.agents/skills/ui-sdk/SKILL.md`; `@ui-sdk/core/layer.css` is already loaded in `src/app/globals.css`). Reserve `src/components/ui/` for existing site chrome. Use `@/i18n/navigation` for internal links/router.
- **Tokens**: style exclusively with site tokens in `src/app/globals.css` (`bg-background`, `text-foreground`, `bg-card`, `bg-muted`, `text-muted-foreground`, `bg-primary`, `bg-accent`, `border-border`, `text-accent-chrome`, `text-accent-chrome-muted`).
- **Minimal by default**: start with a single centered column (`max-w-2xl mx-auto`) unless inherently full-bleed (3D stage, canvas, map). Keep primary chrome uncluttered with plain badges and minimal copy.
- **DialKit for tunable prototypes**: for 3D, shader, physics, audio, or visual-study prototypes with meaningful parameters to explore (materials, lighting, motion, presets), wire a collapsed `DialKit` panel (`defaultOpen={false}`, `position="bottom-right"`, `productionEnabled`, theme-synced, with `Randomize`, `Reset`, and `localStorage` persistence — follow [`references/dialkit.md`](references/dialkit.md)) instead of skipping controls or building ad-hoc sliders.
- **Mobile first (`375px`)**: 44×44px tap targets, icon-only buttons on mobile with labels from `sm:` up, touch equivalents for hover states, wrapped code blocks, and visible prev/next or swipe in modals.
- **Appearance & Accent**: design dark-first via global tokens so light Appearance and all 3 Accents work automatically; rely on global `next-themes` (`storageKey="appearance"`). Read `useTheme()` / `resolvedTheme` only when canvas, WebGL, or WebGPU behavior must change by Appearance.
- **Motion**: animate added/removed row height with smooth deceleration (`--ease-out`), honor `prefers-reduced-motion: reduce`, and verify computed styles so utility animations actually run.
- **Storage**: wrap `localStorage` in `try/catch`, read on mount only, and namespace keys as `skill-hunter:<slug>:<key>`.
- **Static routes**: keep `src/app/[locale]/(skill-hunter)/skill-hunter/[slug]/page.tsx` free of server `searchParams` and request headers.
- **Thumbnails & Social Previews**: gallery renders static light/dark PNGs switched via CSS — never live iframes. Every public prototype page (`src/app/[locale]/(skill-hunter)/skill-hunter/[slug]/page.tsx`) also publishes `public/prototypes/<slug>/light.png` (`1280×800`, cache-busted via `?v=<updatedAt>`) as its Open Graph and Twitter `summary_large_image` social preview. Regenerate thumbnails and bump `updatedAt` in the same commit as any visual change so social crawlers pick up the new asset.

### Guardrails & Known Quirks

- Prototypes are created by agents only — never add an in-app create UI or API.
- `pnpm` only (`pnpm install --frozen-lockfile` is fine). Adding/upgrading packages (e.g. Rapier, Recharts, MapLibre GL, `@chenglou/pretext`, Tone.js), pushing, opening PRs, merging, and deploying require explicit user approval.
- `next build` requires `NEXT_PUBLIC_CONVEX_URL` (read by `ConvexClientProvider` in `RootLayout`); pass a placeholder URL in worktrees without `.env.local`.
- `.eslintrc.json` is legacy format under ESLint 9 (`pnpm lint` fails before checking files until migrated to flat config); rely on Prettier, `tsc --noEmit`, `knip`, and `next build`.
- **Living skill**: when a bug or footgun gets fixed, add the lesson here (or to the relevant sibling reference) so it cannot recur.
