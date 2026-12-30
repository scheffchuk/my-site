---
name: remix
description: >-
  Rebuild or explain website effects in your repo with exact behavior and
  original code. Use when asked to remix, borrow, port, recreate, or explain a
  site effect, or on /remix.
---

# Remix

Port website effects into the repository with exact observable behavior and
original code. Proceed directly when the source and destination can be inferred;
ask only when an essential detail (source URL/section or destination) is missing
and cannot be determined. For a new site, scaffold in the project's stack.

## Workflow

1. **Prepare destination:** Locate the target route or component (or scaffold
   one), start or reuse the dev server in the background, and capture its
   current appearance before making changes.
2. **Extract source:** Drive the source page in a browser (scroll, hover,
   click, resize until the effect runs), capture the running effect, and inspect
   its shipped HTML, CSS, JS, network assets, canvas/WebGL loop, shaders,
   uniforms, listeners, and animation libraries.
3. **Write behavior spec:** Record the effect in your own words in a scratch
   file **outside the repo** (geometry, math/equations, numeric parameters,
   timings/easing, scroll/pointer mappings, layering, responsive rules, asset
   character, and the knob list with names, CSS custom properties, ranges, and
   defaults). Keep source citations and captures outside the repo; record
   uncertainty rather than guessing.
4. **Implement from spec:** Build original code in the destination's own idiom,
   components, and conventions. Expose the spec's knobs as typed props or CSS
   custom properties with matching names and defaults, and isolate creative
   assets as swappable top-level props or constants.
5. **Check fidelity:** Compare the rebuild in the source's **original colors**
   against the source capture at the same viewport and pinned animation time;
   iterate until both read as the same effect. Then apply the destination's
   brand layer (or requested changes like "make it blue"), re-check layout after
   font/copy shifts, and capture the final before/after comparisons.
6. **Verify thoroughly:** Run a verification pass (can run in a background
   subagent once captures exist) covering responsive breakpoints,
   `prefers-reduced-motion`, tests/lint/typecheck/build, and longer motion
   comparisons. Fix real failures and wait for the pass to report before
   finishing; list anything left unverified.

## Clean-Room Implementation Rules

- Source is evidence, not material to translate. Implement from the behavior
  spec without copying verbatim or near-verbatim code, shader source, comments,
  identifiers, file structure, minified snippets, fonts, logos, images, models,
  or copy into the destination.
- Numbers, formulas, and observable behavior are facts: preserve the exact math,
  geometry, parameters, and timings in original code.
- For closed-source sites, replace proprietary textures and assets with
  procedural or openly licensed stand-ins of the same visual character, scale,
  and placement; record license and provenance, and disclose unavoidable asset
  differences. For openly licensed (e.g., MIT) reference repos whose measured
  tables, meshes, or baked maps cannot be approximated by simple primitives,
  adapt or bake those assets with full license attribution rather than degrading
  them into toy stand-ins.
- Review the diff for accidental source expression before handoff.

## Brand Mapping & Runtime Constraints

- Match the source's shape, composition, scale, container-relative placement,
  texture, motion, and timing.
- Unless told otherwise, restyle the brand layer to the destination's tokens
  (CSS variables, Tailwind theme, design system): colors, fonts, iconography,
  logos, and copy. Change mechanics only when requested.
- Integrate cleanly into the destination's component structure rather than
  pasting a standalone blob.
- Respect `prefers-reduced-motion`, keep the page usable when WebGL is
  unavailable, and avoid regressing load time.

## Fidelity Check

1. Pin the clock once: read the source's time uniform or time setter and match
   it directly rather than sweeping frames.
2. Render the rebuild in the source's original colors beside the source capture
   at the same viewport and pinned time (using the actual target backend—e.g.,
   WebGPU enabled when building WebGPU, not only a fallback). Compare
   silhouette, anatomy/proportions, placement, scale, lighting, texture, and
   motion; treat visible divergence as a hard failure and iterate until both
   read as the same artifact before capturing thumbnails or opening a review.
3. Apply the destination's brand layer (and any requested style changes).
   Re-check layout after font and copy changes and fix drift without undoing
   the brand mapping.

## Knobs & Swappable Assets

- **Knobs:** Every shader, WebGL, canvas, 3D, or animation effect exposes its
  meaningful parameters (speed, intensity, colors, scale, camera, easing,
  density) as typed props or CSS custom properties with defaults.
- **Swappable assets:** Define each creative asset (image, video, 3D model,
  texture, Lottie, font) as a single named prop or constant at the top of the
  component with an owned placeholder.

## Remix Explain

For `remix explain <part of a site>`, teach the technique instead of porting it:
run the same extraction and behavior-spec steps, then build a local explainer
page in the repo (or scratch viewer when requested) showing how the effect's
layers and math work, with typed props / CSS custom property knobs and matched
captures.

## Report

Every finished run reports:

1. **Changed files** and **verification results** (every check run, plus any
   unverified behavior or remaining differences).
2. **Visual comparisons** (matched screenshots at the same viewport, plus clips
   for motion):
   - Source vs. final result
   - Original-colors fidelity check side by side with the source
   - Destination before vs. after
3. **Knobs and defaults** (parameter names, types/CSS variables, defaults).
4. **Swappable assets** and where to swap each one.
