# Qubit Graph — Graph Intelligence

Graph Intelligence provides a read-only structural analysis of the current filtered object graph.

## Structural signals
- **Weakly connected groups:** relationships are treated as undirected for grouping, so objects in the same group can be connected through either stored edge direction.
- **Isolated objects:** objects with no valid neighboring object in the current filtered projection.
- **Connection hubs:** the five objects with the largest number of unique neighboring objects. In-degree and out-degree are shown separately and preserve stored edge direction.
- **Critical connectors:** articulation points in the undirected connectivity projection. Removing such an object from the abstract graph would increase the number of connected components; this is a structural signal, not a recommendation to delete it.
- **Network density:** unique undirected links divided by all possible undirected pairs.

## Scope and interpretation
The analysis uses the current object type/search filter, visible-node limit, and active relationship category, origin, and exact type filters. It analyzes the filtered candidate graph rather than the currently focused neighborhood, so a focus view does not artificially redefine the wider workspace structure.

Component grouping and articulation-point analysis intentionally ignore edge direction. Directed in/out degree remains available as a separate metric. Duplicate relationships between the same pair of objects do not inflate neighbor degree or density, though valid relationship records remain included in the relationship count.

Graph Intelligence reports only relationships already present in the graph projection. It does not invent inferred edges, change Native records, write to Markdown, or mutate stored graph snapshots. Classic and Cluster layouts are unaffected.

## Validation
Automated tests cover connected components, isolated nodes, degree ranking, duplicate edges, articulation points, density, invalid endpoints, self-loops, and input immutability. Manual verification in Obsidian remains required for both layouts and mixed Native/Vault data.
