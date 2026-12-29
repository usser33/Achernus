# Emerald Citadel update — Task Manager Calendar & Scheduler

This cumulative source package is based on Emerald Citadel Stage 6. It adds the missing skin for the embedded Calendar & Scheduler activity heatmap inside Task Manager. The standalone Calendar & Scheduler module was already themed and is not changed by this update.

Build on Windows PowerShell:

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
```

After a successful build, replace `main.js` and `styles.css` in the Obsidian plugin folder. This update changes no plugin runtime code or assets, so `main.js` and the existing `assets` folder are not functionally changed; preserve `data` and `data.json`.
