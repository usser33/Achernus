import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/app/TaskWorkspaceApp.tsx', import.meta.url), 'utf8');
const taskManager = await readFile(new URL('../src/app/TaskManagerView.tsx', import.meta.url), 'utf8');
const layout = await readFile(new URL('../src/styles/layout.css', import.meta.url), 'utf8');
const responsive = await readFile(new URL('../src/styles/components.css', import.meta.url), 'utf8');

test('application topbar uses a centered search column and three-zone layout', () => {
  assert.match(app, /className="tw-topbar-center"/);
  assert.match(app, /className="tw-topbar-search"/);
  assert.match(app, /Search tasks, projects & notes/);
  assert.match(layout, /grid-template-columns: minmax\(175px, 1fr\) minmax\(280px, 440px\) minmax\(290px, 1fr\)/);
});

test('cube shortcut launcher contains task, project, board and quick note actions', () => {
  assert.match(app, /tw-topbar-cube/);
  assert.match(app, /strong>New task<\/strong>/);
  assert.match(app, /strong>New project<\/strong>/);
  assert.match(app, /strong>New board<\/strong>/);
  assert.match(app, /strong>Quick note<\/strong>/);
  assert.match(app, /Open quick actions/);
});

test('quick note creates a general Markdown note and opens it in Obsidian', () => {
  assert.match(app, /notesService\.createNote\(\{ projectId: null, title, category: "Quick Capture", content: "" \}\)/);
  assert.match(app, /await notesService\.openNote\(note\)/);
  assert.match(app, /placeholder="Quick note\.\.\."/);
});

test('global search returns tasks, projects and indexed notes', () => {
  assert.match(app, /tasks: tasks\.filter/);
  assert.match(app, /projects: projects\.filter/);
  assert.match(app, /notes: notes\.filter/);
  assert.match(app, /aria-label="Global search results"/);
  assert.match(app, /Ctrl K/);
});

test('topbar keeps timer, appearance and overflow menus functional', () => {
  assert.match(app, /tw-topbar-timer/);
  assert.match(app, /formatTopbarDuration/);
  assert.match(app, /tw-topbar-appearance/);
  assert.match(app, /Workspace Studio/);
  assert.match(app, /Activity History/);
  assert.match(app, /Data Health/);
});

test('New Task action is available in the header and empty state', () => {
  assert.match(taskManager, /className="tw-task-new-button" onClick=\{onCreate\} aria-label="Create new task"/);
  assert.match(taskManager, /onClick=\{onCreate\}>＋ Create task/);
});

test('toolbar and popovers have compact responsive layouts', () => {
  assert.match(layout, /\.tw-topbar-popover/);
  assert.match(layout, /\.tw-global-search-results/);
  assert.match(responsive, /@media \(max-width: 700px\)/);
  assert.match(responsive, /@media \(max-width: 460px\)/);
});


test('community feedback is available from the upper-right toolbar', () => {
  assert.match(app, /import \\{ CommunityFeedback \\} from "\\.\\/CommunityFeedback"/);
  assert.match(app, /<CommunityFeedback \\/>/);
});
