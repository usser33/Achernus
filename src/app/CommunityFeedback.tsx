import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  buildCommunityFeedbackMailto,
  type CommunityFeedbackKind
} from "../domain/community/community-feedback.mjs";

export function CommunityFeedback() {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<CommunityFeedbackKind>("suggestion");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const mailtoHref = useMemo(
    () => buildCommunityFeedbackMailto({ type, subject, message }),
    [type, subject, message]
  );

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div className="tw-community-feedback" ref={rootRef}>
      <button
        type="button"
        className={`tw-community-feedback-trigger ${open ? "is-open" : ""}`}
        onClick={() => setOpen((value) => !value)}
        title="Share feedback with Achernus"
        aria-label="Community feedback"
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.7-3.3A7.5 7.5 0 1 1 20 11.5Z" />
          <path d="M8.5 11.5h7M8.5 14.5h4.5" />
        </svg>
        <span className="tw-community-feedback-label">Feedback</span>
      </button>

      {open && (
        <section className="tw-community-feedback-popover" role="dialog" aria-label="Community feedback form">
          <div className="tw-community-feedback-heading">
            <div>
              <span>ACHERNUS / COMMUNITY</span>
              <strong>Share your feedback</strong>
            </div>
            <button type="button" className="tw-community-feedback-close" onClick={() => setOpen(false)} aria-label="Close feedback form">×</button>
          </div>

          <p className="tw-community-feedback-description">
            Send an idea, report a problem or tell us how the workspace feels.
          </p>

          <form className="tw-community-feedback-form" onSubmit={(event) => event.preventDefault()}>
            <label className="tw-community-feedback-field">
              <span>Feedback type</span>
              <select value={type} onChange={(event) => setType(event.target.value as CommunityFeedbackKind)}>
                <option value="suggestion">Suggestion</option>
                <option value="bug">Bug report</option>
                <option value="general">General feedback</option>
              </select>
            </label>

            <label className="tw-community-feedback-field">
              <span>Subject</span>
              <input
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="A short title for your feedback"
                maxLength={120}
                required
              />
            </label>

            <label className="tw-community-feedback-field">
              <span>Message</span>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Describe your idea or the issue..."
                rows={5}
                maxLength={4000}
                required
              />
            </label>

            <div className="tw-community-feedback-footer">
              <span>Opens your email app. Nothing is sent automatically.</span>
              <a
                className={`tw-community-feedback-send ${mailtoHref ? "" : "is-disabled"}`}
                href={mailtoHref || undefined}
                aria-disabled={!mailtoHref}
                onClick={(event) => {
                  if (!mailtoHref) {
                    event.preventDefault();
                    return;
                  }
                  setOpen(false);
                }}
              >
                Open email draft <span aria-hidden="true">↗</span>
              </a>
            </div>
          </form>
          <div className="tw-community-feedback-recipient">To: mntngro@proton.me</div>
        </section>
      )}
    </div>
  );
}
