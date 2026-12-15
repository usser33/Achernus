# Built-in asset bundling

Achernus community releases must work from the three files Obsidian downloads: `main.js`, `manifest.json`, and `styles.css`. Do not rely on a static `assets/` directory being copied beside those files during community installation.

## Compile-time resources

`src/main.ts` statically imports the built-in visual resources. `esbuild.config.mjs` maps `.png`, `.webp`, and `.svg` to esbuild's `dataurl` loader, so each import becomes a data URL embedded in `main.js`.

The embedded resources are:

- `assets/black-flash-logo.png`
- `assets/sanctuary-background.webp`
- `assets/skins/emerald-citadel/fortress-panorama.webp`
- `assets/skins/emerald-citadel/bronze-frame-9slice.svg`
- `assets/skins/emerald-citadel/sidebar-pilaster.svg`
- `assets/skins/emerald-citadel/emerald-lantern.svg`

The original `assets/sanctuary-background.png` is retained in the source tree as the high-quality original. The smaller WebP derivative is the one embedded into the release bundle.

`src/types/static-assets.d.ts` supplies TypeScript declarations for static image imports.

## Runtime user uploads

User-selected workspace backgrounds are different: they are created by the user after installation, stored under the plugin's own `assets/` namespace, and resolved through Obsidian's adapter. Achernus creates that directory on demand. This runtime feature does not require a pre-shipped assets folder.

## Release procedure

Keep the source `assets/` directory in GitHub so developers can rebuild the plugin. Do not attach it as a separate community release asset. Attach only:

- `main.js`
- `manifest.json`
- `styles.css`

After changing a built-in resource, rerun `npm.cmd test` and `npm.cmd run build`, then verify a clean installation in Obsidian.
