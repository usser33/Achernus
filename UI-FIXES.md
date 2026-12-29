# Achernus v1.8.0 — Project UI and cover customization

## Project list card

The project list card is a semantic `<button>`. Its styles are scoped with higher specificity inside `.tw-root .tw-project-grid` and explicitly reset host button appearance, sizing, layout, spacing, and surface properties. This prevents Obsidian theme button rules from collapsing the card or separating its contents visually.

## Open project dashboard header

The open project's dashboard header uses `.tw-project-dashboard-hero`, while `.tw-project-hero` remains exclusive to the Overview featured-project button. This prevents Overview styling from widening the project dashboard wrapper beyond its side margins. The dashboard wrapper also uses border-box sizing, automatic block width, hidden overflow, and rounded lower corners.

## Project cover controls

Each project has independent cover settings:

- Opacity: 0–100%.
- Image zoom: 100–200%.
- Cover height: 100–360 px, default 142 px.

The height setting changes the banner area's vertical dimensions, independently from the zoom applied to the background image. Values are saved on the project record and older records default safely without a Dexie schema migration.

## Validation

- Main Node test suite: 177 passed, 0 failed, 0 skipped.
- Timezone matrix: 108 passed in Buenos Aires, New York and Berlin.
- Generated `styles.css` rebuilt from the source CSS files.
- The latest cover-height update still needs a full TypeScript/esbuild production build and a visual check after reloading it in the user's Obsidian vault.

## Apply the update

Extract this ZIP over the existing `achernus-v1.8.0` source folder, preserving `node_modules` and `package-lock.json`, then run:

```powershell
npm.cmd run build
```

After a successful build, replace `main.js` and `styles.css` in the Obsidian plugin folder. `manifest.json` does not need to be replaced for this update. Reload Obsidian and test the cover-height slider.

## Tasks view header — PrimeTask-inspired layout

The Tasks and Inbox views now group the page heading, view selector, New Task, Filter/Sort/Group/Quick Filters, Saved Views, column settings and page-size controls inside one rounded gradient header card. Existing actions and saved-view behavior are preserved. See `TASKS-HEADER-UPDATE.md`.
