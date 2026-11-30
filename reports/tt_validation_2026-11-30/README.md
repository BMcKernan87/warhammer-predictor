# Blind validation on Tabletop Titans and Art of War games (2026-11-30)

23 games the page had never seen: 22 Tabletop Titans 40K 11th-edition battle reports (13 Jun to 28 Nov 2026; three short-form) and one Art of War report. None appears in the page's playbooks or reference examples. Transcripts, lists, prompts, analyses and grades stay in `data/private/tt_validation/` (git-ignored); this folder holds only the aggregate (`summary.json`).

**Method.** For each game, an extractor wrote a pre-game packet (armies, lists, missions, layout, first turn) and a separate outcome label. For 15 games the players' posted lists replaced the caption-based ones. The local harness captured the page's exact coach prompt, a fresh model session that saw only that prompt wrote Pip's analysis, and a separate grader scored it against the transcript.

**Results.**

| | Data forecast | Pip (list-adjusted) |
|---|---|---|
| Winners picked (21 decided) | 13 | 14 |
| Brier (0.25 = coin flip) | 0.240 | 0.240 |

- Graded predictions: 75 of 131 came true, against 67 expected; Brier 0.251.
- Decisive factors: 32 anticipated, 54 partly, 28 missed.
- Usefulness: 3.1 / 5 on average.

**Page faults the test exposed (fixed the same day).** Characters written as "X (Enhancement: Y) leading N Unit" lost their unit (19 of 22 rosters were short). Army rules were applied to units they don't cover. Mixed-model units counted every model at the toughest profile and gave every model every weapon. List wargear replaced the whole loadout. "Meganobz" matched "Nobz" for attachments.

**Still open.** Several new detachments are missing from the rules data, Pip often misjudges reserves, and it tends to plan around fixed secondaries when most players draw tactical ones.

**Caveats.** Auto-captions garble unit names; several winners are inferred from running scores; two games (TT-17 draw, TT-19 unclear) have no winner; 21 decided games give wide error bars.
