import test from "node:test";
import assert from "node:assert/strict";
import {
  ACHERNUS_NOTES_ROOT,
  createNoteFileName,
  createProjectNotesFolder,
  extractNoteDocumentBody,
  parseNoteDocumentFrontmatter,
  serializeNoteDocument
} from "../src/domain/notes/note-document.mjs";

test("Markdown note serialization stores stable project links and metadata in frontmatter", () => {
  const markdown = serializeNoteDocument({
    id: "note-123",
    projectId: "project-456",
    category: "Decision",
    pinned: true,
    tags: ["roadmap", "design"],
    relatedTaskIds: ["task-1"],
    createdAt: 1765480000000,
    content: "# Decision\n\nKeep the existing **AMOLED** visual system."
  });
  const frontmatter = parseNoteDocumentFrontmatter(markdown);
  assert.equal(frontmatter.achernus_note_id, "note-123");
  assert.equal(frontmatter.achernus_project_id, "project-456");
  assert.equal(frontmatter.achernus_category, "Decision");
  assert.equal(frontmatter.achernus_pinned, true);
  assert.deepEqual(frontmatter.tags, ["roadmap", "design"]);
  assert.deepEqual(frontmatter.achernus_related_task_ids, ["task-1"]);
  assert.equal(frontmatter.achernus_created_at, 1765480000000);
});

test("Markdown body remains a normal editable document after frontmatter", () => {
  const content = "# Heading\n\n- First item\n- Second item\n\n```ts\nconst x = 1;\n```";
  const markdown = serializeNoteDocument({ id: "n1", projectId: null, content });
  assert.equal(extractNoteDocumentBody(markdown), content);
});

test("frontmatter-free Markdown remains readable as a body", () => {
  const content = "A note created manually in Obsidian.";
  assert.equal(extractNoteDocumentBody(content), content);
  assert.equal(parseNoteDocumentFrontmatter(content), null);
});

test("note file names are safe and human-readable", () => {
  assert.equal(createNoteFileName("Brand / Website: Redesign?"), "Brand Website Redesign");
  assert.equal(createNoteFileName("  "), "Untitled note");
});

test("project note folders are namespaced by stable project ID", () => {
  assert.equal(createProjectNotesFolder("Website Redesign", "project-12345678"), `${ACHERNUS_NOTES_ROOT}/Projects/Website Redesign--12345678`);
});
