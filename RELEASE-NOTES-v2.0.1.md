# Achernus 2.0.1 - Compatibility & Quality Update

Achernus 2.0.1 is a maintenance release following the 2.0.0 launch. It focuses on compatibility with Obsidian's plugin review requirements, safer operations, and source-code quality while preserving the 2.0 workspace experience.

## Changes

- Replaced browser-native confirmation and prompt calls with native Obsidian dialogs.
- Replaced direct favicon style mutation with CSS state classes and fallback styling.
- Improved type safety in CRM and workspace data handling.
- Fixed nullable project selection and native dialog access in Board Manager.
- Improved asynchronous callback and promise handling.
- Updated file deletion flows to respect Obsidian's trash preference.
- Removed redundant type assertions and unused declarations identified during the review.

## Compatibility

- Plugin ID remains `task-workspace`.
- Minimum Obsidian version remains 1.7.2.
- Workspace data remains local-first; no cloud account or cloud sync is introduced.
- Workspace Lock remains an interface access gate, not encryption.

Publish this release only after the production build, automated tests, and manual Obsidian installation/upgrade checks pass.
