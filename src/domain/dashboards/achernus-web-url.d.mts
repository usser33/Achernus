export type AchernusWebUrlResult =
  | { status: "ok"; url: string; host: string }
  | { status: "empty" | "invalid" | "unsupported-protocol" };
export function normalizeAchernusWebUrl(input: string): AchernusWebUrlResult;
