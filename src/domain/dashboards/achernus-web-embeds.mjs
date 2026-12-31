function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function validYouTubeId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{11}$/.test(value);
}

function validYouTubePlaylistId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{10,}$/.test(value);
}

function buildXEmbedDocument(title, bodyMarkup) {
  const policy = [
    "default-src 'none'",
    "script-src https://platform.x.com",
    "style-src 'unsafe-inline' https:",
    "img-src https: data:",
    "font-src https: data:",
    "connect-src https:",
    "frame-src https: blob:",
    "base-uri 'none'",
    "form-action 'none'"
  ].join("; ");

  return [
    "<!doctype html><html lang=\"es\"><head><meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "<meta http-equiv=\"Content-Security-Policy\" content=\"", escapeHtml(policy), "\">",
    "<title>", escapeHtml(title), "</title>",
    "<style>",
    "html,body{margin:0;min-height:100%;background:#0c1018;color:#e7ebf3;color-scheme:dark}",
    "body{font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;padding:18px;box-sizing:border-box}",
    ".achernus-x-embed{width:min(100%,680px);margin:0 auto}",
    ".twitter-tweet{margin:0 auto!important}",
    ".twitter-timeline{color-scheme:dark}",
    "a{color:#8fb9ff}",
    "</style></head><body><main class=\"achernus-x-embed\">",
    bodyMarkup,
    "</main><script async src=\"https://platform.x.com/widgets.js\" charset=\"utf-8\"></script>",
    "</body></html>"
  ].join("");
}

/**
 * Resolves supported media links into official, isolated embed experiences.
 * Ordinary URLs return null and continue through the standard web viewer.
 */
export function resolveAchernusBrowserEmbed(input) {
  if (typeof input !== "string" || !input.trim()) return null;
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtu.be") {
    const segments = parsed.pathname.split("/").filter(Boolean);
    let videoId = parsed.searchParams.get("v");

    if (!videoId && host === "youtu.be") videoId = segments[0] || "";
    if (!videoId && ["embed", "shorts", "live"].includes((segments[0] || "").toLowerCase())) {
      videoId = segments[1] || "";
    }

    const playlistId = parsed.searchParams.get("list") || "";
    const params = new URLSearchParams({ rel: "0", playsinline: "1" });

    if (validYouTubeId(videoId)) {
      if (validYouTubePlaylistId(playlistId)) params.set("list", playlistId);
      return {
        provider: "youtube",
        kind: "video",
        src: "https://www.youtube.com/embed/" + videoId + "?" + params.toString(),
        originalUrl: parsed.href,
        title: "YouTube video"
      };
    }

    if (validYouTubePlaylistId(playlistId)) {
      params.delete("rel");
      return {
        provider: "youtube",
        kind: "playlist",
        src: "https://www.youtube.com/embed/videoseries?list=" + encodeURIComponent(playlistId) + "&playsinline=1",
        originalUrl: parsed.href,
        title: "YouTube playlist"
      };
    }
    return null;
  }

  if (host === "x.com" || host === "twitter.com") {
    const segments = parsed.pathname.split("/").filter(Boolean);
    const reserved = new Set(["home", "explore", "notifications", "messages", "settings", "search", "i", "intent", "share", "hashtag"]);
    const handle = (segments[0] || "").replace(/^@/, "");
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle) || reserved.has(handle.toLowerCase())) return null;

    const statusIndex = segments.findIndex((segment) => segment.toLowerCase() === "status");
    if (statusIndex === 1) {
      const postHandle = (segments[0] || "").replace(/^@/, "");
      const postId = segments[statusIndex + 1] || "";
      if (!/^[A-Za-z0-9_]{1,15}$/.test(postHandle) || !/^\d{5,30}$/.test(postId)) return null;
      const postUrl = "https://x.com/" + postHandle + "/status/" + postId;
      const markup = "<blockquote class=\"twitter-tweet\" data-theme=\"dark\"><a href=\"" +
        escapeHtml(postUrl) + "\">Ver publicación en X</a></blockquote>";
      return {
        provider: "x",
        kind: "post",
        srcDoc: buildXEmbedDocument("Publicación de X", markup),
        originalUrl: parsed.href,
        title: "X post by @" + postHandle
      };
    }

    if (segments.length === 1) {
      const profileUrl = "https://x.com/" + handle;
      const markup = "<a class=\"twitter-timeline\" data-theme=\"dark\" data-height=\"680\" data-lang=\"es\" href=\"" +
        escapeHtml(profileUrl) + "\">Publicaciones de @" + escapeHtml(handle) + "</a>";
      return {
        provider: "x",
        kind: "profile",
        srcDoc: buildXEmbedDocument("Cronología pública de X", markup),
        originalUrl: parsed.href,
        title: "X profile @" + handle
      };
    }
  }

  return null;
}
