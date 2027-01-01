# Qubit Graph — Graph Analytics Dashboard

The dashboard adds a local historical layer on top of Graph Statistics. It keeps a timeline of explicit graph captures, supports pairwise comparisons and plots aggregate metrics across recorded captures.

## Snapshot capture
- Snapshots are user-initiated. Nothing is captured automatically.
- Each capture records a timestamp, a scope description, aggregate metrics and category distributions as a summary-only record.
- It stores no object names, IDs, task data, relationship IDs, Markdown content or source records.
- History is saved in local plugin data managed by Obsidian on the current installation, separate from Native persistence and Vault files.
- The history is bounded to 120 captures; the oldest capture is removed when the limit is exceeded.
- Snapshot capture uses the current visible object candidates and current relationship category/origin/exact-type filters.

## Comparison
Select any two captures to compare global object/relationship counts, connectivity, degree, density, component count and largest component. Distribution changes are available for object type/source/status, relationship category/origin/type and degree buckets.

## Historical trends
The timeline graph plots selected aggregate metrics across recorded captures in chronological order. Available measures include object count, relationship count, connected objects, mean degree, density, components and largest component size.

## Semantics
- A snapshot records the filtered graph projection active at capture time, including its scope fields. Different filter scopes can therefore produce intentionally different profiles.
- Captures are manual. The history begins when the user starts capturing snapshots; it does not reconstruct past workspace states.
- All values are descriptive; they do not infer user activity, urgency or business outcomes.

## Privacy and safeguards
Only aggregate summary values and distribution labels/counts are stored. Source object IDs, titles, relationship IDs and content are excluded. Capturing, comparing or deleting history never writes to Native records or Vault Markdown.
