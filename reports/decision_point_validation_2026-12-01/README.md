# Retrospective decision-point pilot — 2026-12-01

**Development evidence only. No independent coaching improvement claim.**

Eight decision points from three previously graded Art of War reports (HO-005, HO-006, HO-007) were extracted from the original machine transcripts, using explicit recognition-clock cutoffs and separately stored after-decision labels. Cases are purposively selected for development, not a representative holdout. Historical rules snapshots and exact board geometry are not available.

| Case | Decision | Key coaching issue |
|---|---|---|
| DP-001 | Salamanders opening Incursor commitment | Extra immediate primary vs preserving future action units |
| DP-002 | Salamanders R3 Valiant placement | Marginal damage vs exposing a valuable future activation |
| DP-003 | Salamanders opening Impulsor screening | Denial benefit vs irreversible mobility loss |
| DP-004 | Grey Knights R3 Crowe commitment | Patient hammer timing and flank concentration |
| DP-005 | Chaos R1 Terminator reserve commitment | Historical exception, layered screens, retaliation |
| DP-006 | Guard R3 Defiler vs Terminators | Reliable unit removal vs damage that fails to neutralize a threat |
| DP-007 | Guard R1 Vanguard action | Concrete immediate VP opportunity vs preserved activation |
| DP-008 | Chaos opening sabotage vs disruption | Mission opportunity cost and support-character removal |

## Scoring replay

Use the current mission calculator, explicit reported event facts and prior score counters. Do not infer event counts from the score to make the calculator match.

| Replay | Reported incremental primary VP | Current-rule calculation |
|---|---:|---:|
| Guard R1 Vanguard operation, no kill | 4 | 4 |
| Guard R2 Vanguard operation + kill (10 round total less 4 earlier) | 6 | 6 |
| Grey Knights R1 kill line | 3 | 3 |
| Salamanders R1 Sabotage total | 13 | Unresolved: qualifying action count and territory bonuses unclear |

Three of four selected observations match; zero resolved mismatches; one abstention. The transcript-based factual inputs are not independently board-adjudicated; recognition timestamps may differ from actual video time. This is a narrow arithmetic regression, **not a 100% rules accuracy estimate**.

## Coaching evaluation status

16 prompts can be frozen (eight paired raw/grounded tasks); no fresh independent responses or human grades are available in this repository. The prior pregame benchmark's usefulness 3.0/5 cannot be compared directly to decision-point usefulness. The release gate is not passed. The full 25-game source registry and applicable rules snapshots are also external prerequisites for a new holdout. See the [preregistered procedure](../../docs/DECISION_VALIDATION.md).

The regression pilot is executable in CI; any eventual model runs and human grades must be recorded separately rather than backfilled from the existing game results.
