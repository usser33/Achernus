# Qubit Graph — Neighborhood Exploration

Neighborhood Exploration adds a contextual view over the existing read-only relationship graph. It changes only the visible projection; native records, Obsidian Markdown files, and stored graph snapshots remain untouched.

## Interaction model

1. Select an object on the canvas or in Connected Objects.
2. Choose **Focus selection** to show its one-hop neighborhood.
3. Use **Expand one level** to widen the view to two hops and then three hops. **Collapse one level** reduces the radius.
4. Choose **Show all objects** to return to the global graph.

The selected object remains the exploration root. Selecting a connected object in the inspector recenters the neighborhood around that object.

## Relationship filters and direction

Category, origin, and exact relationship filters are applied before neighborhood traversal. The connection-direction filter constrains the first hop from the selected root (incoming, outgoing, or both); later hops can traverse either endpoint so progressive expansion continues through connected objects. The focused canvas and Connected Objects inspector use the resulting neighborhood projection.

The visible-node limit and existing object type/search filters remain respected. A selected object must be part of that candidate set to activate Focus selection.

## Graph layouts and safety

Classic and Cluster layouts both consume the same neighborhood projection. Their geometry is recalculated from the currently visible nodes and edges. Returning to the global graph restores the current filter-defined projection.

Exploration is presentation-only. It never deletes or edits graph objects, source relationships, Native data, or Markdown files.

## Verification

Automated tests cover one-, two-, and three-hop traversal, incoming/outgoing first-hop constraints, cyclic relationships, depth bounds, missing roots, induced edges, and input immutability. Manual Obsidian verification remains necessary for selection behavior, both graph layouts, hybrid Native/Vault data, and responsive widths.
