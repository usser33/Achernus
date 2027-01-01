# Achernus Review — Recall Insights Analytics

## Overview

Recall Insights adapts the most useful statistics ideas from Prismatica Recall to Achernus Review. It is implemented independently on the existing Review card and log model and retains FSRS-6 as the only scheduler.

Inspired project: https://github.com/br1ghtburn/prismatica-recall (MIT License, copyright br1ghtburn). This feature does not copy its implementation.

## Available metrics

### Activity and time

- A 20-week activity heatmap using local calendar days.
- A configurable 7-day, 30-day, 90-day or one-year report.
- New, learning and review events plotted separately. The annual view aggregates into weeks.
- Current and best consecutive-day streaks.
- Average reviews per active day.
- Time studied and average time per card, when duration history exists.

Time is measured from the moment a card is presented until the learner submits a grade. Each card duration is capped at 60 seconds to prevent an abandoned or backgrounded session from inflating the metric. Existing history predating the feature has no duration and is intentionally not estimated.

### Retention and answer behavior

- Review retention is calculated only from cards that were already in the FSRS review state. Again counts as forgotten for this metric; new and learning cards are shown separately.
- Learning accuracy is displayed independently so initial learning steps do not distort mature-card retention.
- Again / Hard / Good / Easy selections are split between new/learning cards and review cards.
- Confidence signals (guessed, unsure, sure and untracked legacy reviews) are reported separately from the effective FSRS grade. For example, a guessed Easy selection may be recorded as Again by confidence-aware scheduling; the dashboard still records the original selection.

### Card maturity and workload

- New, learning, young, mature and suspended counts.
- Young cards have a current FSRS scheduled interval below 21 days; mature cards have an interval of at least 21 days.
- A seven-day forecast for currently scheduled learning and review cards.
- The five cards with the highest lapse counts, including stability context and direct edit / source-note actions.
- Existing Leech Clinic remains available for recurring lapse patterns.

### Scope

Statistics can be viewed for the entire Review workspace, a selected project, or a selected imported Anki deck. The heatmap and streak use the available persisted history for that scope.

## Compatibility and data behavior

ReviewLog.timeSpentMs is optional. Existing records and backups without the field remain valid. New Review grades store a bounded duration; no migration or fabricated historical estimate is needed. Metrics are derived locally from cards and review logs.
