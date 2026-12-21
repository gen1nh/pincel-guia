# Universal paint catalog

Current snapshot: 4,741 rows across ten brand files under public/catalog. Source: Arcturus5404/miniature-paints, MIT; see licenses/miniature-paints.txt. Each JSON contains source URL and blob SHA; rows are [name, code, range, hex]. Exact duplicate tuples removed within each brand; distinct ranges and conflicting codes retained. Citadel and Scale75 are imported with empty codes because upstream has no code column. Do not import restricted third-party data.

## Identity and provenance

Every parsed paint carries a stable deterministic `id` built from brand, range, code, name and hex (`paintId` in src/domain/color/catalog.ts), verified unique across the real catalog; exact duplicate rows inside one file get a deterministic `#2`, `#3` occurrence suffix. The legacy key (brand + range + code-or-name) collides for 6 keys in the real catalog, so it is kept only as `legacyPaintKey` for migrating saved inventory/wishlist entries through `resolveLegacyPaintIds`: unique legacy keys migrate, ambiguous ones are reported for the user to resolve instead of being guessed, and unknown entries are reported separately.

Parsing preserves provenance: `source` and `sourceBlob` from the brand file land on every paint, `hexConfidence` is `'community'` for catalog paints (community-reported digital swatches, never measured pigment values) and `'unknown'` without provenance. `discontinued` is set only when the catalog data itself says so (a "(discontinued)" range); absence means no evidence, not that the paint is current. Invalid rows are quarantined by `parseCatalogWithReport` (`{paints, rejected}`) instead of failing the whole catalog; only a malformed top-level file shape throws.

## Physical classification

Catalog colors are not physically calibrated and include discontinued paints and non-mixable specialty products. `classifyPaintPhysical` (src/domain/color/finish.ts) derives a heuristic profile from name/range — use kind, probable opacity, metallic/fluorescent/transparent/spray/technical flags and `mixable` (`yes`/`caution`/`no`). Thinner, varnish, cleaner, medium, spray, primer, wash, contrast/speedpaint, metallic, fluorescent and transparent/clear products are never recipe ingredients; pigmented air/gloss paints are `caution`. Direct color matching may still return any product, labeled with finish, physical profile and distance.

Catalog pickers share a single cached load of static JSON, limit displayed matches to 30, and provide custom fallback on failure. No inventory or accounts.
