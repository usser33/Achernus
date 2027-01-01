# Qubit Graph — Graph Statistics

Graph Statistics provides a descriptive profile of the currently filtered graph projection and its currently filtered candidate objects and its currently selected relationship category, origin and exact-type filters.

## Global metrics
- Objects and stored relationship records.
- Connected and isolated objects, connected share, weak component count and largest component share.
- Mean, median, 95th percentile and maximum unique-neighbor degree.
- Average incoming and outgoing degree, undirected density and degree distribution.

## Distribution panels
- Objects by object type, source (Achernus native / Vault) and status.
- Relationships by taxonomy category, origin and exact relationship identifier.
- Degree buckets: 0, 1–2, 3–5, 6–10 and 11+.
- Top connected objects with unique-neighbor degree.

## Data quality counters
Self-loops and dangling relationships are counted separately and excluded from valid topology calculations. Duplicate relationship signatures (same directed endpoints, relation identifier and origin) are reported separately from raw relationship totals.

## Semantics
- Degree counts unique neighboring objects; relationship totals count distinct edge records.
- Density is calculated from unique undirected neighbor pairs divided by all possible undirected object pairs.
- Percentages are relative to the currently filtered node/edge projection.
- Statistics are descriptive; they do not infer task urgency, business risk, user activity or performance.

## Safeguards
This panel is read-only. It does not update native objects, Vault Markdown, source relationships or graph snapshots.
