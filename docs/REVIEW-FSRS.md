# Achernus Review — FSRS-6

Achernus Review schedules every card with the official `ts-fsrs` scheduler, pinned to `5.2.1` (FSRS-6). This version line supports Node.js 18+, which keeps the plugin's runtime requirements compatible with its supported Obsidian baseline.

## Scheduling policy

- Model: FSRS-6.
- Desired retention: 0.90.
- Maximum interval: 36,500 days.
- Interval fuzzing: enabled.
- Learning steps: 1 minute, then 10 minutes.
- Relearning step: 10 minutes.
- Rating choices: Again, Hard, Good, Easy. All four due previews come from the FSRS scheduler for the current card.

Each card persists FSRS state: state, due date, stability, difficulty, elapsed/scheduled days, learning-step index, repetitions, lapses and last review date. Each new review log stores the memory state before/after scheduling plus the scheduler's review record.

## SM-2 migration

Migration is additive and idempotent. A card is migrated only when its FSRS state is absent or not recognized.

1. When its review history is present, the migration replays its old ratings in timestamp order through FSRS to reconstruct stability and difficulty.
2. When old review history is missing, the migration estimates initial stability from the last SM-2 interval and difficulty from the legacy ease value. The estimate is marked `estimated`; it is not presented as an optimized memory model.
3. For both paths, Achernus preserves the existing due date and queue state during the first migration. FSRS controls the next interval once the card is reviewed again.
4. New native cards and imported Anki cards start with a fresh FSRS state. APKG import still does not import Anki's review history.

The old `easeFactor` property remains in stored records only for legacy-backup compatibility and the one-time estimate path. It is not used by FSRS scheduling.

## Backups

FSRS state is part of each `ReviewCard`, and FSRS transitions are part of each `ReviewLog`. Existing workspace snapshots already serialize these full records, so new backups preserve the state. Older backups without FSRS fields are migrated on first Review load.
