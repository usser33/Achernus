import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const sources = [
  "src/styles/tokens.css",
  "src/styles/layout.css",
  "src/styles/components.css",
  "src/styles/project-dashboard.css",
  "src/styles/project-operations.css",
  "src/styles/calendar.css",
  "src/styles/daily-timeline.css",
  "src/styles/time-management.css",
  "src/styles/analytics.css",
  "src/styles/workspace-studio.css",
  "src/styles/overview-tasks.css",
  "src/styles/astronomy-clock.css",
  "src/styles/activity-health.css",
  "src/styles/appearance.css",
  "src/styles/general-notes.css",
  "src/styles/notes-dashboard.css",
  "src/styles/crm.css",
  "src/styles/goals.css",
  "src/styles/habits.css",
  "src/styles/gantt.css",
  "src/styles/quick-launcher.css",
  "src/styles/workspace-telemetry.css",
  "src/styles/sanctuary.css",
  "src/styles/entropy-garden.css",
  "src/styles/security.css",
  "src/styles/skin-selector.css",
  "src/styles/skins/emerald-citadel.css",
  "src/styles/skins/emerald-citadel-dashboard.css",
  "src/styles/skins/emerald-citadel-architecture.css",
  "src/styles/skins/emerald-citadel-modules.css",
  "src/styles/skins/emerald-citadel-detailing.css",
  "src/styles/skins/black-amoled.css",
  "src/styles/skins/white-amoled.css",
  "src/styles/object-graph.css",
  "src/styles/review.css",
  "src/styles/theme-review-overrides.css",
  "src/styles/theme-module-overrides.css"
];

const sections = [];
for (const file of sources) {
  const css = await readFile(resolve(root, file), "utf8");
  sections.push(`/* ===== ${file} ===== */\n${css.trim()}`);
}

await writeFile(resolve(root, "styles.css"), `${sections.join("\n\n")}\n`, "utf8");
console.log("Achernus: generated standalone styles.css");
