# Color Lab

The laboratory uses Spectral.js 3.0.0 for approximate digital paint mixing and Oklab for nearest swatch ranking and error direction. Recipes use integer drops and dilution, with proportions shown alongside the preview. Commercial catalog: 4,741 entries from ten brands; see paint-catalog.md for identity, provenance and physical-classification rules.

## Mixing solver honesty rules

Simulated recipes are approximations for a physical test, never exact or physically verified. The solver (`reverseMix`, `mixSelectedPaints`, `correctMix`) only accepts mixable paints — ordinary pigmented paints, plus air/gloss as `caution`; thinner, varnish, cleaner, medium, spray, primer, wash, contrast/speedpaint, metallic, fluorescent and transparent products are excluded as ingredients. Candidates are diverse (nearest, complements, light/dark, neutrals, vivid and reference anchors, deduplicated by color and physical kind), subsets of 2–4 paints are searched when advanced or the pool is small, proportions are refined finely and normalized to practical drops, and ranking combines distance, simplicity, total drops and physical risk. Up to 3 really different alternatives are returned, each with digital distance, `confidence` (`good`/`approximation`/`far`), `reachable`, error direction (lighter/darker, vivid/muted, hue shift, warmer/cooler) and physical risk. A far target is reported as far; `findUnlockPaint` names the single mixable catalog paint that most improves the owned-paint recipe, or null when nothing meaningfully unlocks it. After a dry test, `adjustTargetForFeedback` moves the aim color one small Oklab step in the requested direction (lighter/darker/vivid/muted/warmer/cooler), clamped to sRGB.

Direct matches and cross-brand equivalents may include any product type, always with finish, physical profile and distance; equivalents are ordered by their declared effective score (distance plus a different-finish penalty) and capped. Image palettes report real pixel share and a share-based probable role without saturation boosting; a transparent image yields an empty palette. Primer preview coverage is configurable per paint/recipe (`coveragePerLayer`, opacity-based defaults) instead of one fixed value. Saved recipes preserve origin (source, path, target, distance, confidence, dry-test feedback and observed hex) and each paint's stable catalog id through backup merge and share links; share encode validates the decode limits and throws a typed `ShareLinkError` instead of emitting a broken link.

Suggested recipes and individual matches open in the mixer. Drafts survive navigation within the session. Saved recipes persist locally, support comparison and versioned JSON backup with duplicate-content filtering. Image extraction stays in the browser. Cel shading and primer preview are artistic approximations.

## Scope and release

No physical accuracy claims, measured pigment calibration, or exhaustive catalog coverage required. Optional strength values in older recipes are still accepted. No new algorithm or dependency without practical evidence of benefit.
The CI workflow runs npm ci, lint, typecheck, unit tests, build and Chromium integration tests for the exact release candidate.
Remaining: validate the final candidate, inspect desktop/mobile appearance and keyboard accessibility, then release through a protected main PR and verify Vercel. The Academy content remains frozen for the color release.

Application guidance is optional. New mixes start at zero diluent. Saved recipes record the selected technique and diluent. The Vallejo guidance links to examples for the matched paints. Dilution is recorded separately from the spectral color preview.
