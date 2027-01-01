# Qubit Graph — Relationship Pathfinding

Relationship Pathfinding finds a shortest connection between two objects in the currently available graph projection.

## Workflow
- Choose a start object and a destination object.
- Run **Find path** to calculate the shortest relationship chain.
- Review each intermediate object and the exact relationship used between consecutive objects.
- Switch between directed traversal (follow edge source → target) and bidirectional traversal (allow either endpoint).

## Scope and semantics
- Search is limited to the current visible-node candidate set and the currently active category, origin, and relationship-type filters.
- Directed mode follows the graph's stored edge direction. Bidirectional mode treats each relationship as traversable from either endpoint without changing its stored direction.
- Breadth-first search returns a deterministic shortest path by hop count. Ties follow the stable order of the supplied edge projection.
- A path from an object to itself has distance zero. Missing or disconnected endpoints return a clear no-path result.
- Pathfinding is read-only: it does not create, edit, or delete Native objects, relationships, or Vault Markdown.

## Validation
Automated tests cover shortest-path selection, directed and bidirectional traversal, same-object paths, missing/disconnected endpoints, and input immutability. Manual verification in Obsidian remains necessary for both graph layouts and hybrid Native/Vault data.
