import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveAchernusBrowserEmbed } from "../src/domain/dashboards/achernus-web-embeds.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("YouTube watch, short, live, and youtu.be links resolve to the official player", () => {
  const watch = resolveAchernusBrowserEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(watch.provider, "youtube");
  assert.equal(watch.kind, "video");
  assert.equal(watch.src, "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1");

  const short = resolveAchernusBrowserEmbed("https://youtu.be/dQw4w9WgXcQ?t=25");
  assert.equal(short.src, watch.src);

  const shorts = resolveAchernusBrowserEmbed("https://youtube.com/shorts/dQw4w9WgXcQ");
  assert.equal(shorts.kind, "video");
  assert.ok(shorts.src.includes("/embed/dQw4w9WgXcQ"));

  const live = resolveAchernusBrowserEmbed("https://www.youtube.com/live/dQw4w9WgXcQ");
  assert.equal(live.kind, "video");
});

test("YouTube playlist URLs resolve to the official videoseries player", () => {
  const playlist = resolveAchernusBrowserEmbed("https://www.youtube.com/playlist?list=PL1234567890abcdef");
  assert.equal(playlist.provider, "youtube");
  assert.equal(playlist.kind, "playlist");
  assert.ok(playlist.src.startsWith("https://www.youtube.com/embed/videoseries?"));
  assert.ok(playlist.src.includes("PL1234567890abcdef"));
});

test("unsupported domains, malformed video IDs, and non-HTTPS URLs are not promoted to embeds", () => {
  assert.equal(resolveAchernusBrowserEmbed("https://example.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(resolveAchernusBrowserEmbed("https://youtube.com/watch?v=short"), null);
  assert.equal(resolveAchernusBrowserEmbed("http://youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(resolveAchernusBrowserEmbed("https://youtube.com/"), null);
});

test("public X profile URLs resolve to an isolated official timeline widget", () => {
  const profile = resolveAchernusBrowserEmbed("https://x.com/OpenAI");
  assert.equal(profile.provider, "x");
  assert.equal(profile.kind, "profile");
  assert.ok(profile.srcDoc.includes("class=\"twitter-timeline\""));
  assert.ok(profile.srcDoc.includes("https://x.com/OpenAI"));
  assert.ok(profile.srcDoc.includes("https://platform.x.com/widgets.js"));
  assert.ok(profile.srcDoc.includes("Content-Security-Policy"));
});

test("public X post URLs resolve to an official embedded-post widget", () => {
  const post = resolveAchernusBrowserEmbed("https://twitter.com/OpenAI/status/1234567890123456789?s=20");
  assert.equal(post.provider, "x");
  assert.equal(post.kind, "post");
  assert.ok(post.srcDoc.includes("class=\"twitter-tweet\""));
  assert.ok(post.srcDoc.includes("https://x.com/OpenAI/status/1234567890123456789"));
  assert.ok(post.srcDoc.includes("https://platform.x.com/widgets.js"));
  assert.ok(!post.srcDoc.includes("?s=20"));
});

test("X app routes, malformed handles and malformed post IDs are not treated as embeds", () => {
  assert.equal(resolveAchernusBrowserEmbed("https://x.com/home"), null);
  assert.equal(resolveAchernusBrowserEmbed("https://x.com/i/communities/123"), null);
  assert.equal(resolveAchernusBrowserEmbed("https://x.com/not-a-valid-handle-because-it-is-too-long/status/123456"), null);
  assert.equal(resolveAchernusBrowserEmbed("https://x.com/OpenAI/status/not-an-id"), null);
});

test("Browser uses provider-specific embeds without widening the generic web-view sandbox", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  assert.ok(app.includes("resolveAchernusBrowserEmbed"));
  assert.ok(app.includes("src={selectedWebEmbed.src}"));
  assert.ok(app.includes("srcDoc={selectedWebEmbed.srcDoc}"));
  assert.ok(app.includes('sandbox="allow-scripts allow-same-origin"'));
  assert.ok(app.includes('sandbox="allow-scripts" referrerPolicy="strict-origin-when-cross-origin"'));
  assert.ok(app.includes('sandbox="allow-scripts" referrerPolicy="no-referrer"'));
  assert.ok(css.includes(".tw-browser-embed-stage"));
  assert.ok(css.includes(".tw-browser-x-embed-frame"));
});
