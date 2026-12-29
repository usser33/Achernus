# Emerald Citadel — Stage 3: Resource and Ornamental Frame Correction

## Why this stage was needed

The user's installed screenshot showed that the Stage 2 CSS colors applied, but the fortress panorama and ornamental SVG borders did not render. Stage 2 referenced packaged resources with relative CSS `url(...)` values. In Obsidian's plugin webview those relative paths were not resolving reliably, so the most distinctive art assets were effectively absent.

## Changes

- Resolve the fortress panorama and bronze frame through Obsidian `vault.adapter.getResourcePath()` during plugin startup.
- Pass both resolved URLs through `TaskWorkspaceView` into `TaskWorkspaceApp`.
- Expose them as `--ec-panorama-image` and `--ec-frame-image` CSS custom properties on the Achernus root.
- Replace relative asset references in the Emerald Citadel skin with those adapter-resolved tokens.
- Replace the thin Stage 2 frame artwork with a more elaborate mirrored gothic corner frame: stepped pointed arches, engraved fluting, acanthus/ivy curls, heraldic lozenges, rivets, bronze bevels and small emerald inlays.
- Increase frame thickness and apply the frame to Welcome, Project Overview, Quick Actions, Task Status and Aura panels.
- Rebuild the Welcome panel as a panoramic fortress plate with legible left text bay, visible center-right castle, and subtle emerald illumination.
- Preserve all existing UI actions, data calculations, semantic status colors and the Standard skin.

## Validation

- Regression tests cover resource path resolution, propagation through the host view, use of the CSS variables and 9-slice frame geometry.
- Run `npm.cmd test` and `npm.cmd run build` on Windows after `npm.cmd install`.
- Runtime screenshot verification in Obsidian is still required to confirm asset rendering and visual proportions in the user's actual vault.
