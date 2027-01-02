#!/usr/bin/env python3
"""Apply the Obsidian no-static-styles-assignment fix to Achernus 2.0.0.

Run from any directory:
    python apply-achernus-favicon-lint-fix.py /path/to/Achernus

The script only edits WorkspaceStudio.tsx and styles.css. It creates backups
next to both files and aborts if the expected 2.0.0 source snippets differ.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise ValueError(f"Expected exactly one occurrence of {label}; found {count}.")
    return text.replace(old, new, 1)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repository", nargs="?", default=".", help="Achernus repository root")
    args = parser.parse_args()
    root = Path(args.repository).expanduser().resolve()

    tsx_path = root / "src" / "app" / "WorkspaceStudio.tsx"
    css_path = root / "styles.css"
    if not tsx_path.is_file() or not css_path.is_file():
        print("ERROR: Could not find src/app/WorkspaceStudio.tsx and styles.css under:", root, file=sys.stderr)
        return 2

    tsx_backup = tsx_path.with_name(tsx_path.name + ".before-favicon-lint-fix")
    css_backup = css_path.with_name(css_path.name + ".before-favicon-lint-fix")
    if tsx_backup.exists() or css_backup.exists():
        print("ERROR: A backup from an earlier run already exists. Nothing was changed.", file=sys.stderr)
        print("Review or rename these backups before running again:", file=sys.stderr)
        print(tsx_backup, file=sys.stderr)
        print(css_backup, file=sys.stderr)
        return 2

    tsx = tsx_path.read_text(encoding="utf-8")
    css = css_path.read_text(encoding="utf-8")

    # Shared error handler: mark the favicon wrapper, letting CSS hide the image
    # and show the existing fallback glyph without modifying element.style.
    anchor = 'type BrowserSettingsSection = "general" | "appearance" | "tabs";\n\n'
    helper = (
        'type BrowserSettingsSection = "general" | "appearance" | "tabs";\n\n'
        'function markBrowserFaviconFailed(event: React.SyntheticEvent<HTMLImageElement>): void {\n'
        '  event.currentTarget.parentElement?.classList.add("is-favicon-failed");\n'
        '}\n\n'
    )
    tsx = replace_once(tsx, anchor, helper, "BrowserSettingsSection helper insertion point")

    tsx = replace_once(
        tsx,
        '<span>{faviconUrl ? <img className="tw-browser-bookmark-favicon" src={faviconUrl} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }}/ > : "↗"}</span>'.replace('/ >', '/>'),
        '<span className="tw-browser-bookmark-favicon-wrap">{faviconUrl ? <img className="tw-browser-bookmark-favicon" src={faviconUrl} alt="" onError={markBrowserFaviconFailed}/> : "↗"}</span>',
        "bookmark favicon handler",
    )

    tsx = replace_once(
        tsx,
        '<span className="tw-browser-tab-icon" data-favicon-failed="false">{browserTabIcons["web:" + tab.id] || (tab.faviconUrl && <img className="tw-browser-web-favicon" src={tab.faviconUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>)}</span>',
        '<span className="tw-browser-tab-icon">{browserTabIcons["web:" + tab.id] || (tab.faviconUrl && <img className="tw-browser-web-favicon" src={tab.faviconUrl} alt="" loading="lazy" onError={markBrowserFaviconFailed}/>)}</span>',
        "web-tab favicon handler",
    )

    tsx = replace_once(
        tsx,
        '<span className="tw-browser-web-meta-favicon" data-favicon-failed="false">{selectedWebTab.faviconUrl && <img src={selectedWebTab.faviconUrl} alt="" onError={(event) => { event.currentTarget.style.display = "none"; event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>}</span>',
        '<span className="tw-browser-web-meta-favicon">{selectedWebTab.faviconUrl && <img src={selectedWebTab.faviconUrl} alt="" onError={markBrowserFaviconFailed}/>}</span>',
        "web-view favicon handler",
    )

    tsx = replace_once(
        tsx,
        '<span className="tw-browser-history-favicon" data-favicon-failed="false">{entry.faviconUrl && <img src={entry.faviconUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>}</span>',
        '<span className="tw-browser-history-favicon">{entry.faviconUrl && <img src={entry.faviconUrl} alt="" loading="lazy" onError={markBrowserFaviconFailed}/>}</span>',
        "history favicon handler",
    )

    css = replace_once(
        css,
        '.tw-browser-bookmark-favicon { width: 16px; height: 16px; object-fit: contain; }',
        '.tw-browser-bookmark-favicon-wrap { width: 16px; height: 16px; display: grid; place-items: center; }\n'
        '.tw-browser-bookmark-favicon { width: 16px; height: 16px; object-fit: contain; }\n'
        '.tw-browser-bookmark-favicon-wrap.is-favicon-failed::after { content: "↗"; color: var(--tw-text-dim); font-size: 11px; }',
        "bookmark favicon CSS",
    )
    css = replace_once(
        css,
        '.tw-browser-tab-icon[data-favicon-failed="true"]::after',
        '.tw-browser-tab-icon.is-favicon-failed::after',
        "tab favicon fallback selector",
    )
    css = replace_once(
        css,
        '.tw-browser-web-meta-favicon[data-favicon-failed="true"]::after',
        '.tw-browser-web-meta-favicon.is-favicon-failed::after',
        "web-view favicon fallback selector",
    )
    css = replace_once(
        css,
        '.tw-browser-history-favicon[data-favicon-failed="true"]::after',
        '.tw-browser-history-favicon.is-favicon-failed::after',
        "history favicon fallback selector",
    )
    css = replace_once(
        css,
        '.tw-browser-history-favicon.is-favicon-failed::after { content: "◎"; font-size: 12px; }',
        '.tw-browser-history-favicon.is-favicon-failed::after { content: "◎"; font-size: 12px; }\n'
        '.tw-browser-bookmark-favicon-wrap.is-favicon-failed img,\n'
        '.tw-browser-tab-icon.is-favicon-failed img,\n'
        '.tw-browser-web-meta-favicon.is-favicon-failed img,\n'
        '.tw-browser-history-favicon.is-favicon-failed img { display: none; }',
        "failed-favicon image hiding CSS",
    )

    # Write backups only after all replacements have passed, then update both files.
    tsx_backup.write_text(tsx_path.read_text(encoding="utf-8"), encoding="utf-8")
    css_backup.write_text(css_path.read_text(encoding="utf-8"), encoding="utf-8")
    tsx_path.write_text(tsx, encoding="utf-8")
    css_path.write_text(css, encoding="utf-8")

    print("Applied successfully:")
    print(" -", tsx_path)
    print(" -", css_path)
    print("Backups:")
    print(" -", tsx_backup)
    print(" -", css_backup)
    print("Next: run npm test and npm run build, then verify the four favicon fallback states in Obsidian.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
