# Qubit Graph — Graph Scenario Simulation

Graph Scenario Simulation creates a temporary comparison projection to explore a proposed structural change without applying it.

## Supported what-if operations
- **Add relationship:** create a hypothetical directed relationship between two existing objects with an explicitly selected relationship type.
- **Remove relationship:** temporarily remove one selected relationship while retaining both endpoint objects.
- **Exclude object:** temporarily remove one selected object and all incident relationships from the comparison projection.

## Comparison
The panel reports before/after counts for objects, relationships, connected objects, connected components, isolated objects, articulation points and network density. It also lists added/removed relationship records and existing objects whose degree, in/out degree, component size, isolation, connector status or degree centrality changes.

Hypothetical edges are marked scenario-only. The simulation never rewrites the original edge direction, source, relation or origin.

## Scope and safeguards
- Uses the current filtered candidate nodes and current relationship category, origin and exact-type filters as its baseline.
- One hypothetical operation is evaluated per run.
- Invalid endpoints, self-links and exact duplicate relationships are rejected.
- Excluding an object removes it only from the comparison projection; it is not deleted or archived.
- Scenario projections are in-memory results only. They never persist, never update Native records, never edit Markdown and never change the canonical graph snapshot.

## Interpretation
"Structurally affected" means measured graph structure changes under the scenario. It is not a prediction of real-world task or business outcomes.

## Validation
Automated tests cover add/remove relationship scenarios, temporary object exclusion, duplicate/self-link rejection, graph metric comparison, invalid operations and input immutability. Manual verification in Obsidian remains required for Classic/Cluster and mixed Native/Vault data.
