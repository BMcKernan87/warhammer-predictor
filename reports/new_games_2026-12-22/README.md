# Two new games, AI-graded (2026-12-22)

N4 is Pip's first Age of Sigmar game. N5 is a 40K game, below it. The same limits apply to both.

# Game N4: Age of Sigmar

**Development material, not a holdout.** One battle report, not preregistered, graded by Claude. One game says nothing about accuracy (ROADMAP "Scientific guardrails"). It is the first time Pip has been graded on Age of Sigmar.

**Method.** A pre-game packet from text before round 1 only (armies, units as introduced, battle formation, battleplan, first turn). The page's exact coach prompt from `main` 277447b with the 2026-12-20 AoS rules, captured by `tools/prompt_capture.js` (which now takes `"game": "aos"`). A separate session wrote the answer from the prompt alone. The grader wrote down what happened, the decisive factors and the real decisions before reading the answer.

**Limits.** The grader is also the session that maintains the page, so the grade is not independent. The report names units but gives no written list, so regiments, enhancements, lores, battle tactic cards and one battle formation were unknown to Pip. The captions are machine-made and partial, and no final score is stated (the game was conceded in round 4). Transcript, packet, prompt, answer and grade stay private.

| | Game N4 |
|---|---|
| Armies (A v B) | Seraphon (Thunderquake Warhost) v Khazalite Holds |
| Battleplan | Avalanche of Ash, B first |

| Measure | Result |
|---|---|
| Winner, Pip judgement | 0.46 for A; A won (wrong side of a near coin flip) |
| Winner, data forecast | none given for this pairing |
| Graded predictions | 2 of 5 resolved hit, 1 unresolved |
| Decisive factors (7) | 3 anticipated, 4 partly, 0 missed |
| Moves (10 decisions) | first option 4, among listed options 9 |
| Rules errors found | 0 |
| List errors found | 0 |
| Usefulness (1-5) | 4 |

- **Right:** the Khazalite counter-attack with three hammers in round 2, Lord Kroak coming back after his first death, the High Kyng as the Kroxigor's main target, and the ambush.
- **Wrong:** Pip expected the Kroxigor to commit in round 2; they ran and charged in round 1 and that turn shaped the game. It rated that line second (27%). It did not foresee slain units being returned by magic (the lore was not in the packet).

## Page gaps found and fixed

1. **"(reinforced)" on a unit's own line was ignored**, so two units counted at half size and the army read 1,550 points instead of 1,870. The list reader now doubles them.
2. **Casting odds left out a caster's own bonus.** Lord Kroak's spell showed 58%; with his permanent +2 it is 83%. Unconditional "+N to casting (or chanting) rolls for this unit" is now in the odds, the attack calculator's weighting and the five-round replay. Conditional bonuses still are not.
3. **Run-and-charge from a battle trait was not in the reach figures.** Rules in play now gives each unit's turn-1 odds with such a trait (Rays of Chotec takes the Kroxigor from 58% to 91%, or 100% with At the Double), and says its conditions must be met.
4. **False charge rules.** An ability that hinders the enemy's charge was shown as the unit's own charge rule; removed. An unconditional third charge die (Stegadon Charge) is now applied.
5. **Battle traits that give STRIKE-FIRST or redeploy a unit** were reported as "none"; they are now named.

Not fixed: the rules export does not say how many models carry each of two alternative weapons (Kroxigor Warspawned), so the page still counts both. Pip noticed and said so.

Covered by `tests/js/aos_run_reach.test.js`, `aos_magic.test.js`, `aos_enhancements.test.js` and `round_aos_spells.test.js`.

# Game N5: World Eaters v White Scars (40K)

**Development material, not a holdout**, and graded by the session that maintains the page, as above. The packet came from the report's introduction only (lists, detachments, dispositions, layout, first turn; no deployment or reserves). The prompt came from `main` 6de04c0 with the 2026-12-15 40K rules. A separate session answered from the prompt alone; the grader wrote down the events first. The full final score is not stated: B had no units left after A's fourth turn.

| | Game N5 |
|---|---|
| Armies (A v B) | World Eaters (Berzerker Warband + Vessels of Wrath) v White Scars (Assault Brethren + Stormlance + Firestorm) |
| Mission, layout | Purge the Foe v Priority Assets, Dawn of War, B first |

| Measure | Result |
|---|---|
| Winner, Pip judgement | 0.53 for A; A won |
| Winner, data forecast | 0.50 for A |
| Graded predictions | 5 of 6 events happened; the sixth was given 18% |
| Decisive factors (6) | 3 anticipated, 3 partly, 0 missed |
| Moves (10 decisions) | first option 1, among listed options 9 |
| Rules errors found | 0 |
| List errors found | 0 |
| Usefulness (1-5) | 4 |

- **Right:** White Scars lead early from the central objectives, Angron dies, Angron and the Exalted Eightbound break the vehicles, and World Eaters hold more late.
- **Wrong:** both players were bolder than Pip expected. It rated the White Scars' round 1 bike charge and World Eaters' round 1 Angron charge second (30% and 25%), and advised against planning for Angron's return, which happened twice.

## Page errors found and fixed (N5)

Pip caught items 2 to 5 itself by reading the rules text beside the page's figures.

1. **Turn-1 reach ignored advance-and-charge and detachment Move bonuses.** Suboden Khan's bikes showed 42%; the page now adds the +2" Move (72%) and the chance when advancing first (94%).
2. **A rule that excludes Epic Heroes was given to Angron** (+1 AP from Vessels of Wrath). Into a Land Raider Redeemer that read 82% to destroy; it is 71%.
3. **Defensive stratagems were offered in the wrong place:** a Fight phase one against shooting, and a Feel No Pain that only works on mortal wounds against normal damage.
4. **A unit's own plain attack rule was left out** (Exalted Eightbound's +1 Damage into Monsters and Vehicles). Into a Brutalis, 34% to destroy becomes 75%.
5. **Transports were offered to units they can't carry** (Eightbound and a Mounted leader's unit in a Rhino).
6. **An enhancement written on a led unit was dropped,** and the list check called a unit-only enhancement illegal on a non-Character.

Covered by `tests/js/board.test.js`, `engagement_guards.test.js`, `tactics.test.js` and `listparse.test.js`.
