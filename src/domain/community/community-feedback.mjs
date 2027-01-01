export const COMMUNITY_FEEDBACK_EMAIL = "mntngro@proton.me";

const FEEDBACK_TYPE_LABELS = Object.freeze({
  suggestion: "Suggestion",
  bug: "Bug report",
  general: "General feedback"
});

function normalizeSingleLine(value, maxLength) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeMessage(value, maxLength) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .trim()
    .slice(0, maxLength);
}

export function buildCommunityFeedbackMailto({ type = "general", subject = "", message = "" } = {}) {
  const label = FEEDBACK_TYPE_LABELS[type] ?? FEEDBACK_TYPE_LABELS.general;
  const normalizedSubject = normalizeSingleLine(subject, 120);
  const normalizedMessage = normalizeMessage(message, 4000);

  if (!normalizedSubject || !normalizedMessage) return "";

  const emailSubject = "[Achernus] " + label + ": " + normalizedSubject;
  const emailBody = [
    "Feedback type: " + label,
    "",
    normalizedMessage,
    "",
    "---",
    "Sent from Achernus Community Feedback."
  ].join("\n");

  return "mailto:" + COMMUNITY_FEEDBACK_EMAIL
    + "?subject=" + encodeURIComponent(emailSubject)
    + "&body=" + encodeURIComponent(emailBody);
}
