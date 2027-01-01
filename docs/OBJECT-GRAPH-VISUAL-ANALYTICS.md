# Qubit Graph — Visual Analytics

Graph Visual Analytics adds four complementary views over the same filtered, read-only object graph.

## Dependency Flow Map
A bounded, layered dependency traversal centered on a selected object. It follows the same explicit dependents/prerequisites semantics as Graph Impact Analysis, retains the predecessor relationship for each discovered object, and shows the first BFS route through each branch. Depth is configurable from 1 to 5. Crowded layers are capped to preserve legibility and report omitted objects rather than implying the map is complete.

## Structural Heatmap
A relative connectivity view of the most structurally connected objects. The normalized score is calculated from degree (55%), component size (20%), relationship count (10%) and articulation-point status (15%). The heat scale describes graph structure only: it is not a task risk, urgency, priority or business-impact score. Isolated objects remain visible at the lowest level.

## Object Centrality Explorer
Rank visible objects by degree, incoming degree, outgoing degree, component size, degree centrality or relationship count. Selecting a row opens the existing object inspector. Ranking is descriptive and does not change object priority.

## Scenario Comparison View
The Graph Scenario Simulation panel includes side-by-side topology values and compact before/after bars, highlighting the magnitude and direction of a hypothetical change. Scenario data stays ephemeral and separate from the canonical graph.

## Scope and safeguards
- All views reuse the current object candidates and relationship category, origin and exact-type filters.
- Dependency flow only traverses relationships identified as dependencies.
- Maps are bounded and disclose truncation.
- No view writes relationships, changes object status or persists analysis output.
- Structural heat and centrality are descriptive measures, not inferred real-world risk or recommendations.

## Validation
Automated tests cover dependency flow direction and depth, crowded-layer bounds, heatmap scoring, isolated objects, ranking modes, stable ordering and bounded output. Manual testing in Obsidian remains required for Classic and Cluster layouts and hybrid Native/Vault data.
