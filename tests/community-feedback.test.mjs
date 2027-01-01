import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  COMMUNITY_FEEDBACK_EMAIL,
  buildCommunityFeedbackMailto
} from "../src/domain/community/community-feedback.mjs";

const component = await readFile(new URL("../src/app/CommunityFeedback.tsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
const layout = await readFile(new URL("../src/styles/layout.css", import.meta.url), "utf8");

test("community feedback mailto targets the configured inbox and encodes the message", () => {
  const href = buildCommunityFeedbackMailto({
    type: "bug",
    subject: "Timeline & filters",
    message: "The timeline\\nneeds another option."
  });

  assert.ok(href.startsWith(`mailto:${COMMUNITY_FEEDBACK_EMAIL}?`));
  const parsed = new URL(href);
  assert.equal(parsed.pathname, COMMUNITY_FEEDBACK_EMAIL);
  assert.equal(parsed.searchParams.get("subject"), "[Achernus] Bug report: Timeline & filters");
  assert.match(parsed.searchParams.get("body"), /Feedback type: Bug report/);
  assert.match(parsed.searchParams.get("body"), /The timeline\\nneeds another option\\./);
});

test("community feedback requires a subject and a message", () => {
  assert.equal(buildCommunityFeedbackMailto({ subject: "  ", message: "A message" }), "");
  assert.equal(buildCommunityFeedbackMailto({ subject: "A subject", message: " \\n " }), "");
});

test("community feedback normalizes unknown categories and caps user-entered content", () => {
  const href = buildCommunityFeedbackMailto({
    type: "unknown",
    subject: "  A subject  ",
    message: "  A message  "
  });
  const parsed = new URL(href);
  assert.equal(parsed.searchParams.get("subject"), "[Achernus] General feedback: A subject");
  assert.match(parsed.searchParams.get("body"), /A message/);
  assert.doesNotMatch(parsed.searchParams.get("body"), /  A message  /);
});

test("feedback form is mounted as a permanent action at the top-right toolbar edge", () => {
  assert.match(app, /import \\{ CommunityFeedback \\} from "\\.\\/CommunityFeedback"/);
  assert.match(app, /<CommunityFeedback \\/>/);
  assert.match(component, /aria-label="Community feedback"/);
  assert.match(component, /role="dialog"/);
  assert.match(component, /Open email draft/);
  assert.match(component, /Nothing is sent automatically/);
  assert.match(component, /To: mntngro@proton\\.me/);
  assert.match(layout, /\\.tw-community-feedback-popover/);
});
