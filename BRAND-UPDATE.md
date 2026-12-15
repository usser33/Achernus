# Achernus brand mark update

- Replaced the former letter tile with a double-lightning Black Flash–style emblem, based on the user's linked reference.
- The mark uses two offset, parallel red lightning strokes inside a black circular field with concentric red rings; it is not the earlier single-bolt variant.
- The bundled PNG is `assets/black-flash-logo.png` (256×256 RGBA). Its transparent exterior removes the white page/background around the emblem.
- Runtime loading uses Obsidian's `vault.adapter.getResourcePath`, so the plugin makes no external network request.
- The plugin ID, `manifest.json`, database, vault notes, plugin data, and appearance settings are unchanged.

The approved asset is hash-locked in `tests/brand-logo.test.mjs` to prevent accidental reversion to the single-bolt artwork.
