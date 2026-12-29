# Sanctuary background refresh

- Replaced `assets/sanctuary-background.png` with the latest user-provided clean 1672×941 artwork.
- Preserved the exact canvas ratio so the existing overlay coordinates remain aligned.
- The refreshed artwork intentionally has an empty top-right streak capsule; Sanctuary now renders the flame glyph as a live SVG overlay beside the streak count.
- Workspace metrics, labels, time summary, checkpoint and status remain dynamic overlays.
- No database migration or persistence change is required.
