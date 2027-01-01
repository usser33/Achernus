# Achernus 2.0.0 — The Integrated Workspace Environment

## Highlights

Achernus 2.0 connects workspace navigation, custom pages, routines, graph exploration, and learning workflows into one local-first Obsidian environment.

### Custom Pages and navigation
- Custom Pages made from reusable blocks and native widgets.
- Workspace Navigator with entity-centered workspaces and reusable company, team, and person templates.
- Visual Workspace Builder with on-canvas editing, nested columns, and reusable templates.
- Achernus Browser with tab management, page library, search, history, media controls, and configurable settings.

### Habits and Daily Timeline
- Habits workspace with routine management, history, overview, and analytics.
- Daily Timeline with a visual day/night structure for organizing daily activity.

### Qubit Graph
- Workspace graph for tasks, projects, goals, milestones, habits, boards, and CRM entities.
- Classic and Cluster layouts, canvas navigation, relationship filters, and progressive neighborhood exploration.
- Relationship pathfinding, Graph Intelligence, dependency impact analysis, and scenario simulation.
- Visual analytics, graph statistics, analytics dashboard, and local aggregate snapshot history.

### Review
- Local-first spaced repetition with FSRS-6 scheduling.
- Shared Anki deck import and deck-aware card library.
- Recall Insights and Skill Radar analytics.

### Integration and polish
- Native live widgets in nested Workspace Studio columns.
- In-app Community Feedback email-draft flow.
- Consistent Achernus, Black AMOLED, White AMOLED, and Emerald Citadel theming across new modules.

## Data and compatibility notes

- Workspace data remains local to the Obsidian installation; this release does not introduce an Achernus cloud account or cloud synchronization service.
- Workspace Lock remains an interface access gate, not encryption.
- The plugin ID remains `task-workspace` to preserve continuity with existing installations.
- Minimum Obsidian version remains **1.7.2**.

## Before publishing

- Add and review the final screenshots in `docs/`.
- Run the complete test suite and production build from this exact source commit.
- Verify the generated `main.js`, `manifest.json`, and `styles.css` in a fresh Obsidian vault and as an upgrade over the existing installation.
- Publish the GitHub Release with tag `2.0.0` only after manual validation.
