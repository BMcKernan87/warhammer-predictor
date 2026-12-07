# Pre-registration: fresh-game evaluation of the coach (draft 2026-12-07)

Written before any of these games' transcripts, lists or results were collected. Committed and frozen before collection starts; any later change is a dated amendment below, never an edit.

## Question

How well does the current page (Pip and the data forecast) do on 40K 11th-edition battle reports it has never seen, on the three product goals: winner, how each side should play, and the moves each side makes? This run is the **baseline**. The "Rules in play" milestone, if built, is compared against it on the same frozen packets.

## Grader and what it can support

Bryan chose Claude as the grader. The release gate in `docs/DECISION_VALIDATION.md` requires human expert grades, so **this run cannot pass that gate and cannot support a claim of better coaching**. It produces exploratory, AI-graded measurements. A model grading a model can share its blind spots; graders also only know what the video shows and says. Reported results will say "AI-graded" wherever they appear. A human-graded subset, if Bryan later grades one, is reported separately.

## Games

- **Eligible:** 40K 11th-edition, 2,000-point matched-play battle reports with both armies identifiable, published after the 2026-09-30 dataslate (on or after 2026-11-29 for Tabletop Titans and Art of War, whose earlier games may be in the private validation set), from the channels in the approved candidate list (amendment 1), and not in `data/decision_points/excluded_games.json` or the private Tabletop Titans / Art of War validation catalogue.
- **Excluded before viewing results:** narrative or campaign games, games framed as someone learning the game, multiplayer games, non-standard points, Horus Heresy, Kill Team, Old World, and "War Room" duplicate cuts of the same game.
- Every eligible game collected is reported. None is dropped for its result, its grade or Pip's answer. A game is dropped only if no pre-game packet can be built (armies or mission unknown), and the reason is recorded.
- Source selection is by publication date and channel, not by watching. The collector reads only the intro (lists, missions, deployment, first turn) to build the pre-game packet, then hands the rest of the transcript to the grader only.

## Separation

1. **Packet:** armies, lists as shown, detachments, missions, deployment card, first turn if stated before turn 1. No outcome text.
2. **Prompt:** the page's exact coach prompt for that packet, built with the current `main` commit and the current compiled rules bundle; SHA-256 of prompt and rules recorded.
3. **Analysis:** a fresh model session that sees only the prompt. One attempt; malformed answers are kept and counted.
4. **Grade:** a separate fresh session with the prompt, Pip's answer and the full transcript, using the rubric from the 2026-11-30 run plus the decision-point questions below.
5. Transcripts, lists, prompts, answers and per-game grades stay in `data/private/fresh_2026-12/` (git-ignored). Only aggregates are committed.
6. Paired comparisons: per-game grades of the baseline are not read during later development. Only the aggregate below is looked at. This is a self-imposed rule, not something the tooling can enforce.

## Measures (per game, then aggregated with a seeded 5,000-sample game-level bootstrap)

- **Winner:** data forecast and Pip's forecast, Brier and picks. With this few games it is descriptive only.
- **How to play:** rules errors per game (total and in the targeted categories: Precision, Heroic Intervention, mission rules such as Punishment, reserves and turn-1 arrivals, secondaries); list errors; decisive factors anticipated / partly / missed; usefulness 1–5.
- **Moves:** for each side's deployment and reserve choice and for up to three grader-identified key decisions per game, whether the real choice was Pip's first option or among its listed alternatives (top-1 and top-k coverage).

## Comparison rule for a later version

Run on the same frozen packets with the same grader setup. A later version is reported as "fewer AI-graded rules errors" only if the 95% interval of the paired per-game difference in targeted-category rules errors lies below zero. No claim on usefulness or winner unless its own interval excludes zero, and even then it is labelled AI-graded and exploratory.

## Known limits

About 10–20 games gives wide intervals. Video games are edited, often between well-matched players, and creators' lists may be shown only partly. Auto-captions garble unit names.

## Amendments

**Amendment 1 (2026-12-07, before any transcript, list or result was read).** Bryan approved 24 candidate games. Publication dates were then checked on each video page (title and date only). The eligibility window was set to "after the 2026-09-30 dataslate" rather than 2026-11-01, so that the approved October games count; the compiled rules bundle is the 2026-11-23 Wahapedia export, so games before later balance or codex changes may be judged against slightly newer rules, which graders will note. F02 (Tabletop Titans, Raven Guard v Necrons, published 2026-11-28) is excluded because it falls inside the private validation set's date range. The frozen list is 23 games:

| ID | Armies (from the title) | Published | Channel | Source |
|---|---|---|---|---|
| F01 | T'au Empire v Genestealer Cults | Tabletop Titans | 2026-12-05 | https://www.youtube.com/watch?v=l8tGIisLNiA |
| F03 | Emperor's Children v Space Wolves | Art of War | 2026-12-02 | https://www.youtube.com/watch?v=Xn4yHXE-Mgw |
| F04 | Chaos Daemons v Imperial Knights | Art of War | 2026-12-02 | https://www.youtube.com/watch?v=GCvjuyOvmQs |
| F05 | Aeldari v Adeptus Mechanicus | Art of War | 2026-11-30 | https://www.youtube.com/watch?v=KGieKDoHXZo |
| F06 | Necrons v Iron Warriors | StrikingScorpion82 | 2026-12-04 | https://www.youtube.com/watch?v=SUjqRnTZELk |
| F07 | Iron Hands v Chaos Daemons | Tabletop Tactics | 2026-11-28 | https://www.youtube.com/watch?v=c3ifxuBZ1Pk |
| F08 | Tyranids v Adepta Sororitas | MiniWarGaming | 2026-12-01 | https://www.youtube.com/watch?v=CuwA1zH1lWA |
| F09 | T'au Empire (Kroot) v Deathwatch | Play On Tabletop | 2026-12-01 | https://www.youtube.com/watch?v=n4RNdy27iqw |
| F10 | Ultramarines v Tyranids | StrikingScorpion82 | 2026-11-27 | https://www.youtube.com/watch?v=pNqIDgsOFxQ |
| F11 | Emperor's Children v T'au Empire | StrikingScorpion82 | 2026-11-21 | https://www.youtube.com/watch?v=uTECKbDWSsU |
| F12 | Iron Warriors v Necrons | StrikingScorpion82 | 2026-11-13 | https://www.youtube.com/watch?v=N-Sle9yQHfQ |
| F13 | Adepta Sororitas v Tyranids | StrikingScorpion82 | 2026-10-30 | https://www.youtube.com/watch?v=XAVpKun0hzY |
| F14 | Orks v Tyranids | StrikingScorpion82 | 2026-10-23 | https://www.youtube.com/watch?v=wP5H3L8TY4U |
| F15 | Astra Militarum v Tyranids | StrikingScorpion82 | 2026-10-16 | https://www.youtube.com/watch?v=W9X7oGylfzo |
| F16 | Astra Militarum v Aeldari | StrikingScorpion82 | 2026-10-09 | https://www.youtube.com/watch?v=Emstr5R4X-4 |
| F17 | Word Bearers v Ultramarines | Tabletop Tactics | 2026-11-14 | https://www.youtube.com/watch?v=iOMnnJcfAEQ |
| F18 | Necrons v Night Lords | Tabletop Tactics | 2026-10-31 | https://www.youtube.com/watch?v=9FysrCdSrv0 |
| F19 | Leagues of Votann v Raven Guard | Tabletop Tactics | 2026-10-23 | https://www.youtube.com/watch?v=oyyct5_x60M |
| F20 | Iron Hands v Emperor's Children | Tabletop Tactics | 2026-10-17 | https://www.youtube.com/watch?v=ZhS5ui_B1LE |
| F21 | Astra Militarum v Orks | Play On Tabletop | 2026-11-26 | https://www.youtube.com/watch?v=G_F2vvVVDn0 |
| F22 | Astra Militarum v Emperor's Children | Play On Tabletop | 2026-11-24 | https://www.youtube.com/watch?v=IaQhH_qbJX0 |
| F23 | Astra Militarum v T'au Empire | Play On Tabletop | 2026-11-19 | https://www.youtube.com/watch?v=_FBGox1i7Pg |
| F24 | Adeptus Custodes v World Eaters | Play On Tabletop | 2026-11-17 | https://www.youtube.com/watch?v=KybP-fRXUHk |

Play On Tabletop's "40k in 40m" games are shortened edits; they stay in, and their results are also reported separately.


**Amendment 2 (2026-12-07, after packets were built and before any Pip analysis or grade).**
- Dropped, no captions on YouTube when collected: F03, F05, F11, F15.
- Dropped as ineligible: F09 (Play On Tabletop, Kroot v Deathwatch) is a narrative mission from White Dwarf with no primary or secondary scoring.
- Kept but flagged: F22 and F23 use narrative terrain or house rules (wrecks stay as terrain) alongside standard dispositions and primaries; reported with the other Play On Tabletop "40k in 40m" games as a separate group as well as in the total.
- The collector template wrongly allowed only three force dispositions; the curator restored Priority Assets and Reconnaissance from the collectors' notes in F01, F04, F08, F13, F14.
- In F13, F18 and F19 (no chapter markers) the collector's intro cut ran past the start of round 1. The collectors reported building the packets only from text before round 1; Pip's prompts contain only the packet.
- Prompts were built with the merged `main` web source and the compiled rules bundle copied from the published Coach page (Wahapedia export 2026-11-23), in a headless DOM harness. Scouting reports cached in the page's shared database are not available to the harness, so prompts have none. Every listed unit matched a datasheet in all 18 games.
- 18 games go forward: F01, F04, F06, F07, F08, F10, F12, F13, F14, F16, F17, F18, F19, F20, F21, F22, F23, F24.
**Amendment 3 (2026-12-07, before any packet was rebuilt and before any re-run analysis or grade).** The paired re-run for "Rules in play" (PR 11) cannot use the frozen packets: the baseline's packets, prompts, Pip answers and per-game grades were held in an ephemeral session container that has since been reclaimed. Only the 18 transcripts (Bryan's local copy) and the committed aggregate survive. Bryan chose to re-run both versions. Changes, fixed before any new output was produced:
- **Packets** are rebuilt from the same 18 transcripts by fresh collector sessions, using only text before round 1 (description plus intro, cut at the round-1 chapter marker or, for F13, F18 and F19, at the first round-1 mention). Same packet fields as before; no deployment or reserves given.
- **Both versions** are run on the rebuilt packets: "before" is `main` at a75b010 (the baseline commit), "after" is `main` at d34318a (Rules in play merged). Same compiled rules bundle for both (the 2026-11-23 export, copied from the published Coach page), no scouting reports, no `meta_*` extras. One fresh analysis session per prompt, same model for both versions.
- **Grading is paired and version-blind.** One fresh grader session per game sees the packet, the full transcript and the two answers labelled X and Y in a seeded random order. It does not see the prompts (the new prompt's RULES IN PLAY block would reveal the version). The grader first lists the decisive factors and the key decisions from the transcript, then scores both answers against that one list, with the same measures as the baseline. Labels are unblinded only after all 18 grades are locked.
- **Primary comparison** follows the original rule: per-game difference (after minus before) in targeted-category rules errors, 95% seeded game-level bootstrap interval. Secondary, as the baseline README advised: decisive-factor misses, first-option move matches, usefulness. All AI-graded and exploratory. The committed baseline aggregate is not the comparator; the re-run "before" arm is.
- The session running this has not read any baseline per-game grade.
