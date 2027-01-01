# Achernus Review — Skill Radar

## Purpose

Skill Radar adds a competency view to Review. Cards may be assigned to a named skill area, then grouped into a workspace-wide, project-specific, or imported Anki-deck-specific radar.

This is an independent Achernus implementation. It reuses the existing Review card model, FSRS-6 state, and immutable review logs. It does not import Recall Lab source files or its implementation.

## Scoring model

Each card contributes to exactly one skill area.

- A card with no review history contributes zero.
- For a reviewed card, the quality component is the mean of its last three ratings: Again = 0, Hard = 0.55, Good = 0.85, Easy = 1.
- The quality component is multiplied by the card's FSRS retrievability at the selected time.
- An area's score is the mean contribution of all cards assigned to it. Unreviewed cards therefore remain in the denominator and count as zero.
- The chart can show a separate seven-day historical contour when the review log contains the FSRS state needed to reconstruct that point in time.

This makes the score a measure of retained, reviewed knowledge and coverage, not a percentage of cards that were merely attempted.

## Assigning areas

Edit or create an Achernus card and fill in **Skill area**. Reuse the same label for cards that test the same competency. Labels are normalized for whitespace and case when grouped.

Existing records remain valid: the property is optional, and unassigned cards are not rewritten. Imported Anki cards also remain unchanged until the user assigns an area.

## Scope

- **Entire workspace** includes all cards.
- **Project** includes cards linked to that project.
- **Anki deck** includes cards imported from that deck.

The radar needs at least three distinct areas to draw a polygon; the breakdown list works with any number of areas.

## Deliberate separation

This first layer measures review-based knowledge ownership. Practical exercises, simulations, course-generated exams, note-heading memory markers, and hands-on evidence are separate capabilities and should not be folded into FSRS scores. They can be built as subsequent parts of the learning system.

## Inspiration

The feature direction was informed by the public Recall Lab project by Muhammad Younas: https://github.com/MYounas126/recall-lab. Recall Lab is MIT-licensed; this Achernus feature uses an original implementation and does not copy its source code.

## Confidence-aware recall

After revealing a card, the learner may mark the recall as **I guessed**, **Not sure**, or **I knew it** before choosing an FSRS grade.

- A guessed response is scheduled as **Again**, regardless of which grade button is pressed.
- An uncertain response caps **Easy** at **Good**; Again, Hard and Good remain unchanged.
- A sure response preserves the selected grade.

The immutable review log stores both the effective FSRS rating and the originally selected rating, plus the confidence declaration. This preserves honest scheduler inputs while retaining the learner's self-assessment for later analysis.

## Recall Insights statistics

The analytics dashboard is inspired by the statistics model in Prismatica Recall (MIT), but is an independent Achernus implementation.

- Activity heatmap: 20 weeks, based on local calendar days.
- Review history: selectable 7-day, 30-day, 90-day and 1-year windows; annual activity is grouped by week.
- Answer distribution: selected Again / Hard / Good / Easy buttons split between new/learning cards and review cards.
- Retention: only cards that entered the FSRS review state count in the review-retention denominator; new and learning accuracy is shown separately.
- Streaks: current consecutive active days and best historical consecutive run.
- Maturity: new, learning, young (current FSRS scheduled interval under 21 days), mature (21+ days) and suspended.
- Most forgotten: five cards with the highest lapse counts, with note/card actions.
- Forecast: due learning and review cards across the next seven local days.
- Time studied: measured from card presentation to grade selection, capped at 60 seconds per card to avoid idle-tab inflation. Pre-existing logs have no duration and are not retroactively estimated.

Scopes include the whole workspace, one project, or one imported Anki deck. Data is derived from persisted Review cards and logs; no additional analytics service is used.
