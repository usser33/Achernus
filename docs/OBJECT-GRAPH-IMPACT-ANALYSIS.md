# Qubit Graph — Graph Impact Analysis

Graph Impact Analysis traces dependency propagation from a selected object through the currently filtered graph.

## Impact directions
- **Dependents:** follows dependency edges backwards. If A `depends-on` B, selecting B identifies A as directly dependent, then finds objects that depend on A.
- **Prerequisites:** follows the stored source → target direction. Selecting A identifies the objects A depends on, then their prerequisites.
- Traversal is limited to relationship identifiers beginning with `depends`, including milestone dependency variants. Other associations are not treated as dependencies.
- Breadth-first traversal separates direct (one hop) from indirect (two or more hops) results. Cycles and duplicate routes do not duplicate impacted nodes.
- A configurable depth cap (1–5) bounds analysis and reports when additional unseen impact exists beyond the cap.

## Related context is not impact
Projects, goals, milestones, CRM objects, notes and other connected entities can provide useful context. They appear separately when connected to the root or reached dependency objects through non-dependency relationships. Contextual objects are not counted as impacted and are never counted as propagated impact; a context link does not imply that a change will propagate.

## Scope and invariants
- Uses the current type/search/visible-node candidate set and active relationship category, origin and exact-type filters.
- The separate incoming/outgoing display filter does not redefine dependency semantics; impact direction has its own explicit control.
- Only existing dependency edges are traversed. No speculative relationships are inferred.
- Analysis is read-only and does not edit Native objects, relationships, graph snapshots or Vault Markdown.
- Classic and Cluster layouts are unaffected; selecting a result opens the existing object inspector.

## Validation
Automated tests cover transitive dependents, prerequisites, direct/indirect depth, context separation, depth bounds, cycles, invalid roots, non-dependency relationships and input immutability. Manual Obsidian verification remains required for both layouts and hybrid Native/Vault data.
