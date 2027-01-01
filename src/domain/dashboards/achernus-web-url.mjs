/**
 * Validates and normalizes external URLs opened by Achernus Browser.
 * Phase 1 intentionally supports secure HTTPS pages only and never performs searches.
 */
export function normalizeAchernusWebUrl(input) {
  if (typeof input !== "string") return { status: "invalid" };
  const raw = input.trim();
  if (!raw) return { status: "empty" };
  if (raw.length > 2048) return { status: "invalid" };

  const candidate = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { status: "invalid" };
  }

  if (parsed.protocol !== "https:") return { status: "unsupported-protocol" };
  if (!parsed.hostname || parsed.username || parsed.password) return { status: "invalid" };

  return {
    status: "ok",
    url: parsed.href,
    host: parsed.hostname.replace(/^www\./i, "")
  };
}
