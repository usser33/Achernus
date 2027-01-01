export type CommunityFeedbackKind = "suggestion" | "bug" | "general";

export const COMMUNITY_FEEDBACK_EMAIL: "mntngro@proton.me";

export function buildCommunityFeedbackMailto(input?: {
  type?: CommunityFeedbackKind;
  subject?: string;
  message?: string;
}): string;
