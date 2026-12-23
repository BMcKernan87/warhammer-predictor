# Competitive intelligence and coaching roadmap

Objective: accurate opponent scouting, list-specific matchup preparation and actionable counterplay. Winner prediction remains a separate research feature, not the release's primary quality measure. Prioritize 40K first; keep AoS rules and evaluation separate.

| Milestone | Required deliverable | Dependencies |
|---|---|---|
| M0 Reproducibility | Staged versioned build, visible provenance, independently testable prompts, browser integration checks | None |
| M1 Verified knowledge | Source/version/hash manifest, canonical IDs, official-rule verification and explicit support states | M0 |
| M2 Roster and combat | No silent roster drops; legal loadouts, exact supported mixed defense, shared JS/Python fixtures; unsupported mechanics block exact claims | M1 |
| M3 State and missions | Legal placement, paths, activations, resources, scoring, replay; AI proposes, engine adjudicates | M2 |
| M4 Faction intel | Versioned faction/detachment/unit/gotcha coverage and empirical evidence with limitations | M1 |
| M5 Pip | Structured evidence and response schema, competing scoring paths, activation reliability and counterplay, claim checks | M2, M3, M4 |
| M6 Validation | Frozen development/holdout split, historical snapshots, model-independent locked evaluations, human coaching grades | Continuous |
| M7 Product | Import/resolve, scout, plan, practice, export battle card, review and improve | M3–M6 |

## Foundation batch

- [x] Versioned pregame evidence contract, export exact generated prompt and its hash locally, feed limitations and roster refs into both coaching prompts.
- [x] Staging tool for permitted external rules assets, compiled rules hashes and release file hashes, visible build provenance. Existing artifact releases without the manifest explicitly display unknown provenance.
- [x] Capture prompt hash/provenance in newly locked forecasts and reject stale matchup results when setup changes mid-analysis.
- [x] Add regression tests for evidence schema, outcome-field exclusion, reproducible staging and modified rule rejection.
- [ ] Publish and independently smoke-test a staged release with the complete external rules bundle. This bundle is not in GitHub; stage locally only with permission.
- [ ] Complete browser integration tests, full prompt extraction and structured response validation.
- [ ] Audit historical worldwide aggregates for temporal leakage before describing them as genuinely pregame forecasts.
- [ ] Expand gold roster and combat fixtures, then implement independent action legality and scoring.

## Combat-integrity batch

- [x] Attack inspector resolves only exact roster references or unambiguous names; no substitute datasheets, partial weapon matching or silently dropped unknown profiles.
- [x] Reject duplicate or alternate-profile weapons, invalid model counts, loadout overflow and mixed-phase volleys. Loadout inference remains conditional, not a complete wargear legality certificate.
- [x] Keep pregame event judgement separate from conditional attack probabilities; what-if edits cannot change the locked event forecast.
- [x] Zone walkthrough rejects known invalid actor/target states, independent attached-leader movement, repeated activations, unsupported actions and unmatched roster input. Full geometry, scoring, split-target attacks and exceptional activations are still unimplemented.
- [ ] Validate per-model weapon allocation and all conditions against official rules; build full independent battlefield state and mission scoring.

## Conditional tactical planning milestone (40K)
- [x] All 25 primary cards mapped to executable scoring clauses from the current 2026–27 deck; Meatgrinder's unclear home-objective timing remains explicitly unsupported. Calculate from user-observed objective control and qualifying events, with 45/game and 15/round caps and separate end-of-battle exception.
- [x] Side-by-side comparison of two hypothetical/observed decision branches for both armies at the same scoring window; report resources and tradeoffs without arbitrary weights.
- [x] Base-rule eligibility checkers for Precision, Heroic Intervention modes, ordinary ingress/Deep Strike, and Punishment target selection; fix the Deep Strike charge threshold and Punishment's either-turn award. Unknown and faction-specific conditions are not certified.
- [x] Branch-first coaching and deployment alternatives; no default guess of enemy reserve choice or force disposition. Keep conditional probabilities separate from predicted behavior.
- [x] Stop AI-assigned scores in the zone walkthrough; restrict known phase sequence and reserve timing; do not resolve exact Precision on attached allocation groups. The manual planner does not pretend to adjudicate geometry or legal actions.
- [ ] Independent historical rules bundle, objective-action legality, secondary cards, transport and faction exceptions, fully observed decision-point validation and human grading. Full spatial engine remains M3 work.

## Rules in play milestone (M3/M5, 2026-12-07)
- [x] Precision exposure table: exact character kill chance per Precision weapon × attached character; mixed profiles and unverified cases flagged. Shared JS/Python fixture.
- [x] Heroic Intervention map from roster keywords via `tactics.heroic`; ineligible vehicles excluded; faction reaction rules listed as unverified.
- [x] Reserve and turn-1 threat table on all six deployment cards: arrival areas, earliest round, 9+ charge, objectives on arrival, 50% points flag.
- [x] Opening tempo: rounds 1–2 primary VP ranges per first-turn branch from objective reach; contested control and unknown territory stay ranges/unknown.
- [x] All 18 secondaries as executable clauses (three with unverified timing); per-list can-score / cannot-be-scored table; Tactical assumed by default.
- [x] Facts block in the analysis, game-plan and structured-plan prompts; claim checks on Pip's plan shown on the page.
- [x] Fresh preregistered baseline already frozen (docs/PREREGISTRATION_2026-12-07_fresh.md); the blind before/after comparison is a separate run by a session that has not seen the per-game grades.
- [x] Paired before/after re-run, AI-graded, version-blind (reports/rules_in_play_paired_2026-12-07): targeted rules errors 1 v 1, no difference; secondary measures lean slightly positive, exploratory only.
- [ ] Development check: recategorise the 25 development games' recorded rules errors by the categories these facts cover (needs data/private).
- [ ] Not yet covered: per-unit Advance, terrain and bases in arrival areas, 11e attached-unit Toughness, Precision with Devastating Wounds.

## Army breakdown milestone (M2/M5, 2026-12-07)
- [x] Exact expected attacks/activations to destroy (`WHCalc.toDestroy`, Python `steps_to_destroy`) with a shared hand-computed fixture; Blast/Cleave refused.
- [x] Per list against the opponent: unit swap impact, role coverage, points efficiency, key-piece dependency (quantified leader buffs only), durability profile, secondary fit, threat ranges and objectives by round 1–3.
- [x] Panel on the matchup page, ARMY BREAKDOWN block in the analysis and game-plan prompts, claim checks on Pip's plan.
- [ ] Not yet covered: auras and conditional leader/detachment abilities, Blast/Cleave durability, Advance and Scouts/Infiltrators reach, transports, firing models lost as the attacker takes casualties.

## Attack calculator (2026-12-07)
- [x] Tactical planner section: any unit into any enemy unit, with three columns for base, with buffs (quantified leader buffs plus user-ticked buffs) and after user-ticked enemy debuffs, all from the exact kernel. One melee weapon per model.
- [x] Core rules pass (DATA.md "Core rules in the dice kernel"): exact allocation groups, Toughness, mortal wounds and Lethal Hits choice; datasheet defensive abilities read sentence by sentence; Indirect shooting; unmodelled abilities named.
- [ ] Not yet covered: reading army, detachment and stratagem effects automatically, conditional abilities, auras, wounds already lost or models already removed, Precision in the calculator, a defender who changes the allocation order between weapons, and the 12 ambiguous compositions.

## Damage odds table (2026-12-08)
- [x] Learning reference in the Tactical planner (`web/odds_table.js`): hit × wound × save table from the exact kernel, the change from one step (modifiers, AP/Rend, re-rolls, Lethal/Sustained/Devastating, Crit abilities, Feel No Pain/ward), a per-cell breakdown, rules of thumb, and expected damage for typed or picked units. 40K and AoS.
- [x] Stacked changes in the change view (2026-12-08), combined with the core rules' caps and non-stacking rules.
- [ ] Not yet covered: Damage above 1 in the table itself (the "your numbers" form handles it).

## Tactics sub-tabs, shared buffs, saved units and drill (2026-12-09)
- [x] Tactics tab split into sub-tabs: Attack calc, Odds table, Drill, Scoring (planner and deployment branches), Rule checks (40K reactive checks and Punishment; AoS charge odds). Last choice remembered in the browser; tabs wrap at phone width.
- [x] Buffs shared between the odds table and the attack calculator (`web/shared_buffs.js`), both directions, per game; calculator values with no table row are listed under the table, not shown as a different step.
- [x] Saved units (`web/saved_units.js`, localStorage only): pinned attack-calculator matchups (applied when both units are in the loaded lists), and saved attacks and usual targets that fill either half of the odds table's "Your numbers" with one tap.
- [x] Drill mode (`web/drill.js`): three levels per game (rolls only, read the profile, plus one rule), four choices with common slips as the wrong ones, score, streak, best streak and time per question. Answers come from the odds table's kernel.
- [ ] Proposed, not approved yet: Vanguard Operation action and caption handling from grading; a wider mobile pass of the wide tables.

## Matchup scenarios and AoS Tactics parity (2026-12-10)
- [x] Scenario sub-tab (`web/scenario.js`, DATA.md "Matchup scenarios"): any unit of any army at a chosen model count attacks any other unit (charge and fight, fight, or shoot), and the target replies with whatever survives. 40K and AoS, exact over the first strike's casualties. Who strikes first is the user's choice when both fight; STRIKE-FIRST / Fights First abilities are pointed out, not applied.
- [x] AoS Scoring sub-tab: "Copy decision prompt for Pip", as on the 40K side.
- [x] AoS command checks in Rule checks (`web/aos_commands.js`, DATA.md "AoS core rules and commands"): all ten General's Handbook 2026-27 commands, read from the core rules page in a browser on 2026-12-17, with exact odds for Rally, Redeploy, At the Double, Counter-charge, Forward to Victory, Power Through and Magical Intervention, and the CP budget. Pip now gets an AoS core rules block, as 40K prompts do. Two of them are in the five-round replay (see below).
- [x] Scenario: optional buffs per side, the attack calculator's list (2026-12-22).
- [x] Scenario: 40K damaged profiles of the "subtract 1 from the Hit roll" shape on a single-model reply (2026-12-22).
- [x] Scenario: a chosen casualty order (2026-12-22, 40K: survivors keep the special weapons, lose them first, or take the datasheet loadout for that many models).
- [ ] Scenario: other damaged-profile shapes; a per-model loadout (the casualty order assumes one limited weapon per model).

## Coaching principles and reported December changes (2026-12-10)
- [x] Five coaching principles in Pip's method and prompts (`web/coaching.js`, DATA.md "How Pip coaches"): intent, macro and archetype, tempo with a course correction, micro checks on battle cards, preparation and the calm line under pressure. Game plans carry archetype, tempo and `if_behind`; plan cards run a coaching check and a mission-fit fact. Prompt version `pip-tactical-4`.
- [x] Reported December 2026 changes per faction for Pip and the evidence card (`web/balance_notes.js`), tagged [Unverified], no points values.
- [ ] Replace the reported notes with the compiled rules once a newer Wahapedia export exists (Bryan approved the download; waiting on the export).
- [ ] Measure it: does the tempo and course-correction advice help on fresh, preregistered games? No accuracy claim until then.

## Compare to winning lists (2026-12-12)
- [x] 40K panel comparing each list's role mix (Unit review roles: damage, mobile, hold, screen, support, transport; units, models, OC, cheap units) with 74 winning lists from `meta_40k.json` (`web/winmix.js`, `tools/winmix.js`, `meta_winmix_40k.json` via --extras), Pip prompt block and identity claim check (DATA.md "Compare to winning lists").
- [ ] Compare against all results, not only winners, before saying any role mix wins more often. That needs more lists: a new download Bryan would have to approve, and Listhammer's robots.txt has disallowed Claude's crawlers since 2026-12-08 (REFRESH.md step 3).
- [ ] Age of Sigmar version once there is an AoS winning-lists set.

## Ranked move suggestions (goal 2, 2026-12-09)
- [x] Page move candidates (`web/move_candidates.js`, panel "Move candidates"): for each side at Deployment, Reserves and rounds 1, 2, 3 and 4-5, up to five options built from Army breakdown and Rules in play (round-1 reach across the deployment gap, kills of 25%+, opening-tempo VP, Deep Strike and strategic-reserve arrivals, Precision, secondary fit, objective holders), each with its factors. Page order is a stated heuristic, not fitted. 40K and AoS.
- [x] MOVE CANDIDATES block in the analysis and plan prompts; Pip writes a "Ranked moves" section (2-4 options per side per decision, a chance for each, a reason, ★ for its recommendation) and the plan carries `ranked_moves`, shown as "Likeliest moves, round by round" and kept in locked forecasts. Prompt version `pip-tactical-3`.
- [x] Checks on Pip's ranking: chances over 100%, order, more than one pick, unit references, page ids, Deep Strike or reserves in round 1 (40K), rounds missing.
- [x] Top-k scoring helper (`WHMoves.coverage`) for graded games: top-1/2/3 coverage, mean chance given to the real choice, Brier score of the top pick.
- [ ] Measure it: graders record "rank1..rank4" (with Pip's chance) instead of first/listed on fresh, preregistered games. Baseline to beat: first-option match about 4 in 10 (dev material). No accuracy claim until then.
- [ ] Not yet covered: board state after round 1 (positions, losses, score), transports, stratagems, AoS spell and prayer effects the page cannot read (those it reads are hero-phase options in rounds 1 and 2 since 2026-12-22), and the opponent's earlier choice changing the next ranking.

## How each list functions (2026-12-07)
- [x] Matchup-independent list profile (`web/army_profile.js`): damage against three stated reference targets, shooting/melee split, damage concentration, kill pieces, durability against two reference weapons, reach (Scouts/Infiltrators, Deep Strike, Move 10"+), board units (action-doers, screens, OC 8+ holders), attached leaders and auras.
- [x] Pip's game-plan cards open with "How this list functions" (identity, each piece's standing job, how to pilot it) from a LIST PROFILE prompt block, then the matchup plan. Claim check: units not in the list, the opponent named, shooting/melee lean against the measured split, a role the list has said to be missing.
- [x] AoS: attack calculator, Army breakdown, Rules in play, tactical planner checks and list profile (`web/aos_play.js`, DATA.md "Age of Sigmar tools").
- [x] AoS spells, prayers, auras and battle traits (`web/aos_magic.js`, DATA.md "Age of Sigmar magic"): casting, unbinding and chanting odds, read effects in the attack calculator with a cast-chance weighted figure, Rules in play lines for Pip, casting table in the odds table and Rule checks.
- [x] AoS heroic traits, artefacts and monstrous traits read from the list and applied to their unit; Rend reduction in the kernel; more effect shapes and unread sentences counted by kind for Pip (DATA.md "AoS enhancements and the wider effect reader"). Movement, set-up and faction resource rules are listed, not modelled.
- [x] AoS list check: regiments and the leader's options, general and WARMASTER, reinforced and UNIQUE units, enhancement tables, auxiliary surcharge (DATA.md "AoS list check"). Regiments of Renown: one per army, not the general, and only those the army's rules file lists (2026-12-22).
- [x] AoS replay charge rules: third and fewer charge dice, arrival bonuses, charge-then-aura; player-marked terrain with sight and walking routes in "Moves from where the game stands"; sight lines and AoS retreat in the recorded-game overlays (2026-12-22, DATA.md "Closing the listed gaps"). 40K fall-back overlay and Move "-" units (2026-12-22). Open: charges by the 13 AIRCRAFT and FORTIFICATION datasheets that have a Move (rule text not read), terrain heights.
- [x] AoS Mission fit from battle tactic cards in the Coaching check, and AoS framework lines (priority roll, CP and underdog, battle tactics) for Pip (DATA.md "AoS coaching parity").
- [x] AoS: commands in the five-round replay (Forward to Victory and Power Through, CP each round; DATA.md "AoS commands in the five-round replay") and the winning-list comparison (`meta_winmix_aos.json`, 64 winning lists).
- [x] AoS: six more commands in the replay (Rally, Redeploy, Covering Fire, Counter-charge, All-out Attack, All-out Defence) and Power Through's move; Orruk Warclans examples in the winning-list comparison; more effect sentence shapes (2026-12-18).
- [x] AoS: declared reserves arrive in the five-round replay with their warscroll or battle-trait set-up ability (edge, anywhere, enemy territory), core rules 24.0-24.1 applied: no normal move on arrival, DEPLOY reserves destroyed at the start of round 4 (DATA.md "AoS reserve arrivals in the five-round replay", 2026-12-19).
- [x] AoS: Reminders whose-turn filter, recall and once-per-battle ticks; AoS reserve branches in Pip's deployment block; the compiler keeps unmapped AoS ability columns (DATA.md "AoS reminders, deployment branches for Pip and unmapped export columns", 2026-12-19).
- [x] AoS: mortal-damage spells in the five-round replay (casting, miscast, unbind, ward) and the marker inspector for AoS battleplans (DATA.md "AoS spells and the marker inspector in the five-round replay", 2026-12-19). Modifier spells and prayers added the same day (33 of 99 lore spells, 18 of 66 prayers); manifestations added the same day (summon, banish, auras, control changes and hero-phase damage; 12 of 74 summon spells have an effect the replay applies; DATA.md "AoS manifestations in the five-round replay"). Manifestations with weapons now charge, shoot and fight and can be destroyed (51 of 74 summon spells played). Save and ward auras for both armies, end-of-turn damage in combat and ward-roll modifiers added 2026-12-20 (M8, M10). Several parts (set-up spacing, ranges to the closest part, moves together, every armed part attacks) added 2026-12-20 (M9). Manifestations in Rules in play and Pip's block (M11), manifestation auras in the attack calculator and banish odds in the odds table and Rule checks (M12) the same day. Run moves and At the Double in the replay (M13). Magic claim checks on Pip's plans (M14). Part moves, teleports, set-up bans and per-part damage (N2), and Severed Connection (7.1, text read 2026-12-20, applied by default with a what-if to keep them). Battle tactics judged and scored in the replay (N5, 15 of 18 tactics). Drill level 4 for AoS: casting, chanting, banishing, charge and run rolls (N6). Run and At the Double reach in the Army breakdown, Rules in play and Rule checks (N7). Army commands with their CP cost in Rules in play (N8). Power-level spells and prayers in the replay (N10). Enhancement commands of the list's bearers (N11). Four more AoS practice decisions: Severed Connection, power-level unbinds, At the Double, wards (N12). Pip claim checks for power levels, runs, command costs and Severed Connection (N14). AoS step-through practice trains Magic and Movement (N15). Practice cases from the opponent's own units (charge reach, ward) and curriculum cues for the new tools (N16, N17). Power levels for casting, chanting and unbinding (Magic 1.1, 4.0) from the 2026-12-20 export. Still open: manifestations' remaining abilities (FLY loss, Spellportal casting). Magical Intervention and odds before every roll added 2026-12-20 (DATA.md "AoS Magical Intervention and odds before rolling in the replay").
- [ ] AoS: a preregistered AoS check of Pip on fresh battle reports; refresh AoS data when Wahapedia posts the December Battlescroll export; the remaining unread formations, artefacts and traits (mostly movement, set-up and faction resources).
- [ ] Not yet covered: detachment rules and stratagems in the profile, manifestation warscrolls, spell and aura effects other than the read shapes, whether the identity text helps a player (no holdout claim).

## Local copy with Claude and ChatGPT keys (2026-12-07)

Bryan asked for a ChatGPT fallback when Claude hits its limit. The Claude viewer blocks outside requests, so this works only in a local copy: paste Anthropic and OpenAI API keys (kept in that browser only); Claude answers first and ChatGPT takes over on limits, then the paste box. The published artifact is unchanged. See docs/DATA.md "Fallback when Claude is unavailable".

## Decision-point validation milestone (M6)
- [x] Separate pre-decision packets from later observations with cutoff/source metadata; freeze eight retrospective expert-game decisions.
- [x] Controlled paired raw versus grounded prompts, identical shared rules and observations, exact engine/prompt hashes, non-overwriting response locks and anonymous grade prompts.
- [x] Check structured mechanical claims, count missing/invalid/recognized responses, and calculate game-clustered paired usefulness intervals with a preregistered human-grade release gate.
- [x] Replay four reported scoring observations in CI, refusing an unsupported score when event facts are missing.
- [ ] Complete the external known-game source registry and applicable historical rules snapshots; collect fresh independent holdout decisions, model responses and expert grades. Do not claim a coaching improvement until the gate passes.

- [x] Fresh-game, AI-graded baseline on 18 untouched battle reports (preregistered 2026-12-07); exploratory only. See [report](../reports/fresh_validation_2026-12-07/README.md).

See [decision validation protocol](DECISION_VALIDATION.md) and [pilot report](../reports/decision_point_validation_2026-12-01/README.md).

## Scientific guardrails

Previously analyzed Art of War games and the November 30 25-game validation set are development/regression material; exclude them from future independent holdouts. Store immutable pregame data/rules/prompt versions and outcomes separately. An outcome-free schema reduces direct leakage but does not rule out temporal leakage or model recognition. No claims of win prediction superiority until a preregistered time-forward holdout beats the strongest eligible baseline with uncertainty bounds. Measure coaching quality, legality and calibration independently.

## 40K attached units and list comparisons (2026-12-12)

- What If shows detachments, upgrades and attached groups for each list. The group table resolves one baseline activation against each of three high-cost targets separately. It reports expected wounds and the probability of eliminating the full target, including attached characters. The separate profile table identifies bodyguard-only targets.
- The list reader example, leader labels and comparison caches now retain the selected bodies and costs across edits. Pasted prices remain user inputs. Recheck upgrades, equipment costs and current points before registering a list.
- Focused checks cover Deep Strike granted to an attached unit, Stealth from an attached bearer, AP reduction, Hunter target eligibility, Riled Up, the effects of Green Tide, and led-unit bonuses. The comparison uses supported effects only. It does not calculate paths, combined stratagem sequences, every detachment bonus or new win odds.
- Regression checks live in `tests/js/engagement_guards.test.js`, `tests/js/stealth_grant.test.js` and `tests/js/whatif_groups.test.js`. The app still needs its separately staged data for release.

## Build and evidence

Compile permitted exports using `python -m whpredict.rules_build <export-root> <rules-dir>`, then stage using `python tools/stage_web.py --rules <rules-dir> --out <new-directory>`. Add permitted aggregate data with `--extras <dir>` if needed (`meta_40k.json`, `meta_aos.json`, `meta_world_40k.json`, `meta_world_aos.json`; the last two feed the worldwide data forecast). `web/index.html` declares UTF-8 and a phone viewport itself, so any static host renders it as the Claude artifact host does. End-to-end check with the real bundle, 2026-12-07: three development matchups and AoS at 400px (phone emulation) and 1280px, every tab and panel, no script errors. Serve the staged directory via `python -m http.server --directory <new-directory>`. Claude-specific persistence is not available outside the artifact; manual AI mode is intended as fallback. `release.json` describes the staged files, not an attestation of official accuracy or proof of live artifact parity. Do not publish rules or private data without authorization.

Export pregame evidence from the matchup page to save the generated prompt, hash, versioned packet, matched units, partial list checks and unresolved assumptions. The packet is explicitly conditional. No claim of full legality is made; the zone walkthrough and model-provided scoring remain experimental until independently adjudicated.

## Coaching and practice · 12 December 2026

The Matchup page now starts with **Train with Pip**. Pick a side, then use one of four local actions. The full analysis, manual prompt flow and evidence export remain available in setup. Rules and mission decks come from the staged page.

| Action | Try it | Where the advice stops |
| --- | --- | --- |
| Learn my army | Open a single roster. Assign a group to home and centre, change its location, then mark it unavailable. Check the next free backup. | Role, control, timing and output suggest jobs. A suggestion cannot establish legal reach or survival. |
| Prepare a matchup | Compare the two scoring cards, switch sides, and review first and second turn openings. Set a roll and a casualty goal. | Charge odds, results after contact and combined probability are separate. The fixed example profiles carry their own assumptions. Check terrain and reactions at the table. |
| Improve my list | Use the same opponent, mission and turn order. Compare whole lists and record a table observation for each build. | The four stress tests and resource checks prompt questions. Only a supplied opposing roster represents a particular opponent. Observations last for the current tab. |
| Practice decisions | Commit before reading feedback. Change one fact and try again. Use Games to practise a past or manually described position. | A saved game exposes only earlier observations before the choice. The suggested alternative is a question for review. The observed result cannot prove the alternative would win. |

The five optional 40K comparisons cover Nazdreg with three or five Meganobz, five with Runt Swarm, Awakened Dynasty with the Casket, and Canoptek Court with Hand of the Dynasty. Both Necron builds retain the Nightbringer. Loading a comparison offers undo. Compare matched points with the supplied total and check any discrepancies against the current catalog, model count, equipment and upgrades. These are dated examples. Their presence makes no claim about current legality or tournament strength.

Roster examples, saved lists and edits are labelled separately. Reminders tracks multiple selections. Mission labels refresh after the deck and form arrive in either order. A blank AoS battle tactic count remains unknown. Reopening a forecast uses the original saved rankings and evidence where available. Older missing information stays unavailable.

The Ledger separates forecast grading from up to 120 local practice attempts per game system. First attempts, retries and self-reviews are separate. If browser storage is blocked, practice works in memory. Personal practice stays out of benchmark inputs. Results on these drills establish neither player improvement on unseen games nor a gain in forecast accuracy.

### Regression checks

Run the full repository suites. The page integration test uses a small synthetic catalog and both mission load orders. The focused tests cover reminders, scoring, grouped assignments, build comparisons, scouting, conditional delivery, blind drills, replay and frozen forecast restoration. For browser review stage the entire tracked web directory, including the coaching scripts and stylesheet, with the existing compiled rules and optional aggregates. For fresh matched comparisons regenerate the optional winning-list summary with patch and attachment data. Missing patch data and small samples limit comparisons.

## Reviewing the decision process · 12 December 2026

On **Matchup → Practice decisions**, choose a move. Answer **Test my plan** for four local checks or use **Explain my reasoning** for a written critique. A move and its supporting decisions are evaluated separately. A good choice can coexist with a missed reply. Each extra condition applies to one check. Skips stay open.

| Question | Evidence available |
| --- | --- |
| What will score and when? | A scoring window, cap or denial calculation from the exercise |
| Can the unit do it? | The stated path, timing, eligibility and resources |
| What could stop it? | The opponent’s best available reply under the stated conditions |
| What remains on failure? | Another reachable scorer, a preserved option or a different objective |

- **Games** accepts a manual position or a saved game at the selected cutoff. Only earlier, catalog-matched observations, canonical faction names and details the player supplies enter the position. Review the actual play and final result separately after committing.
- **Ask Pip to critique my plan** is optional. The preview contains the game system, exercise type, skill, position, choice and four written fields. The configured assistant or manual copy workflow receives this single decision only when requested. The packet omits the answer key, results, later events, grades and history. Players must omit names and later information from their own notes.
- Each written judgement must quote the corresponding field. A blank field stays unknown. The response must offer an alternative, an observable trigger, a tradeoff and one follow-up question. Matching a quotation verifies attribution only. It cannot establish tactical correctness, legality or the value of the alternative. Rejected or cancelled reviews leave the original attempt intact.
- **Ledger → My practice history** separates first attempts, retries, self-reviews and written advice. A gap can lead directly to one of eight additional hypothetical positions, one per skill per system. Changing sides or unit labels cannot turn a repeated test into a new one. New means no prior attempt in the retained local history. This history covers up to 120 attempts per system. It never supplies benchmark examples, forecast grades or a change to the player rating.
- Automatic tests use synthetic examples and assistant responses. Live assistant quality and transfer to tournament play remain unmeasured. Recheck the manual prompt, cancellation, outcome exclusion, storage fallback and the link from a missed skill to another position before release.

## Objective contests and detachment checks · 12 December 2026

### Test a table decision

1. In **Prepare a matchup**, open **Simulate an objective contest**. Pick a challenger, an opposing holder and the disputed marker. Replace the example charge or range, turn order, scoring limits and other objectives with observations from the table.
2. Compare the chance to hold after a successful charge with the overall chance to hold. Try reversing the activation order. Test whether a separate scorer can reach along a measured legal route. If it leaves another objective vacant, adjust the other markers too.
3. In **Improve my list**, compare the two builds under the same conditions. For example, try three and five Meganobz alongside Nazdreg against the same Wraith group. Check what happens to the scoring job of any group cut to make room. For Necrons, compare the same Immortals in Awakened Dynasty and Canoptek Court and vary Power Matrix coverage. The exercise does not change the saved rosters.
4. In Prepare, **Use in full analysis** attaches one local result to the matchup prompt. Remove it from setup or start another exercise to replace it. Changing the matchup clears it. A list comparison includes its current rule checks and exercise when asking Pip about that comparison. Benchmark mode excludes both tools. They supply no outcome labels or forecast calibration.

### What the numbers cover

- The attack calculator supplies a distribution of casualties. Each branch recalculates the surviving group's reply, remaining control and each side's scoring window on an otherwise fixed board. The no-exchange comparison keeps the same support moves. A failed charge leaves both fighting groups untouched. A shooting group stays off the marker. A ranged reply assumes a later window at the same distance.
- Check the listed allocation order, retained equipment and full starting strength. Surviving leaders keep their own supported leading abilities when the last bodyguard falls. Lost models no longer provide their keywords. The application flags unsupported profiles, assumptions, oversized volleys and missing scoring facts. It uses the existing 40K primary and AoS battleplan evaluators. Some scores will remain open or bounded.
- The map shows a marker or category on a known layout, with an unscaled fallback. Support uses listed Move and a route supplied by the player. Verify movement, terrain, line of sight, reserves, actual models in control range and legal activations. Multiple turns, autonomous deployment and per-model pathfinding remain outside this exercise.

### Check the rule behind a change

**Detachments** checks the active roster against the staged rules. The list comparison shows changes to recipients, applicable conditions, costs and conflicts. An attached group counts once. The audit separates known eligibility, exclusions, missing conditions and unknown text. Its CP selections stay inside the audit.

Only supported wording produces automatic effects. Examples include led units under Awakened Dynasty, Power Matrix conditions for Canoptek Court, charge and target restrictions for Green Tide, Bully Boyz recipients and supported AoS formation effects. The Ork exercise can enable Armed to da Teef when the loaded rule, recipient, phase and CP permit it. A paid charge reroll reserves one CP even when the first roll succeeds. Select the free reroll option only if a separate rule permits it. Check conditional fight-on-death and transport effects manually.

Regression checks use synthetic profiles and rule text. Validate the staged catalogue before relying on particular wording. These calculations do not establish tournament viability, rules completeness, better forecasts or improved player performance.

## Five-round practice and paired replays · 12 December 2026

**Prepare a matchup → Play five rounds on the map** runs locally. **Deploy only** starts a turn-by-turn exercise. Try an alternate order for one friendly group in one round. A hold order keeps that group in place and rules out charging. The group may still shoot or fight. If it has already been destroyed or is engaged, check the turn log to see why the move did not happen.

**Improve my list → Compare five rounds with both builds** runs both lists against the same opposing deployment, first player, terrain and seed. Random draws are keyed by turn, side, group name, duplicate number and action. Matching groups reuse draws even when a different group disappears. Renamed groups and reordered duplicates may differ. Compare the first scoring difference and check which marker changed hands. Try several seeds and switch first player before drawing conclusions.

- Select a group on either map or in the menu. The review counts damage and charge attempts through the selected turn. It checks whether removing only that group's control changes the holder at each recorded turn end, keeping the other positions fixed. This is a prompt to examine the group's job. Its contribution may also include screening, threats and earlier trades.
- For example, compare three and five Meganobz with Nazdreg, then select the same group on each map. Inspect the number of surviving models when it first reached an objective. Compare the Necron examples against the same opponent. Check whether detachment recipients actually survived long enough to benefit.
- Replays stay in the active exercise and are excluded from assistant prompts, the outcome ledger, training, blind forecasts and benchmark mode. The existing assisted walkthrough and the separate single-marker calculator remain available.

### Assumptions and checks

| Area | Implementation | Scope to verify on the table |
| --- | --- | --- |
| Deployment | All six 40K deployment cards and twelve AoS battleplans use the board catalogue. Groups start on sampled positions within their zones. | The map uses one point per group. Friendly groups can share positions. Individual bases, coherency, footprint and placement exceptions require separate checks. |
| Movement | Example walls can be replaced with up to twelve solid rectangles in inches. The planner routes around those walls with a quarter-inch margin. Opposing points can stop a move. A different approach may work if a screen stops the chosen path. | Sample terrain has no official layout status. Sight uses straight lines and the original rectangles. Height, area terrain, cover, flight and moving through walls are outside the model. |
| Activation | Select visible targets, sample damage from the combat kernel, carry partial wounds, adjust surviving profiles and recheck leadership. Apply the 40K rolled target distance and charging priority. AoS uses its own approach and contact distances. | Automatic choices are heuristics. Surviving attached leaders share one position. Verify allocation, equipment, other priority abilities, pile-ins and consolidation. |
| Reserves | The optional 40K setting attempts ordinary entry on a one-inch grid in rounds two and three using the existing edge, enemy-distance and territory checks. A group entering this way receives no additional normal move that turn. | Check full placement and limits. No automatic Deep Strike or Rapid Ingress. One Ork passenger plan is available separately. Unresolved placements and skipped groups are listed. |
| Missions | Evaluate the loaded primary or battleplan against actual marker snapshots. Track previous ownership, casualties, turn order, round allowances and battle-end points. A star flags incomplete scoring. | Group positions determine control within three inches. AoS uses a fixed priority order for the exercise. Check tactics, independent actions, special markers, additional scoring and twists. No winner or tournament strength is inferred. |
| Rules | Detachments displays automatic effect coverage, keyword and timing gates, costs, overlapping recipients and missing conditions. The separate Reminders index can cross-check named recipients, phases, turns and steps. | Timing references never authorize a spend. The full replay uses supported passive effects and only spends core CP on the two options below. Verify live wording against the private staged snapshot before relying on it. |

Automated tests use synthetic rosters. Run all JavaScript and Python tests and stage the application with the intended private rules before release. At phone and desktop widths verify deployment, step and replay controls, group details, score comparisons and input changes during a run. Check that both systems can load their own board and scoring data without cross-contamination. These checks establish reproducibility under the exercise assumptions. They do not establish full game legality or forecast accuracy.

### 40K Command, reactions and transport practice · 12 December 2026

In **Prepare a matchup**, open **Play five rounds on the map** and expand **Command and reactions**. The same settings are available for comparing two builds. The replay runs locally with the loaded rosters. Its outputs never enter the forecasting prompts or outcome records. AoS keeps its own rules.

- **Check a close score.** Follow a group at a marker, open **Which models are in control range?** and untick models outside 3″. Each check recalculates just that marker and the applicable awards from the recorded allowances and earlier events. Command uses the position before movement. Turn end uses the position after fighting. A different answer leaves the replay unchanged. Unknown control and incomplete scoring stay unresolved.
- **Test a delivery plan.** Choose one Ork carrier and one complete attached group. Check spaces in each build. In a single matchup, **Compare rapid round 1 with tactical round 2** runs both plans with the same starting positions and dice. Inspect **When did the passengers matter?** for the actual exit, first melee attack and a turn end where the group was decisive. If the carrier was destroyed, inspect the emergency exit before attributing the result to the planned timing.
- **Check the cost of a reaction.** Enable Insane Bravery or one Heroic Intervention mode. Each side has its own budget. Compare the same seed with reactions off. Check the marker the defender left and the CP remaining before the next Command phase.

| Step | What the exercise resolves | What still needs checking |
| --- | --- | --- |
| Command | Both players gain one core CP. The active player tests Battle-shock at or below half original strength or while still shocked. Use wounds for a starting single model. Use the best surviving Leadership. A failed roll removes control until a pass. With Insane Bravery enabled, each side may spend 1 CP once before its first eligible test that risks a held marker. | Missing Leadership leaves control open. Additional CP, modifiers, other stratagems, out-of-phase tests and action eligibility require review. |
| Necrons | After tests, before mission scoring, a damaged surviving group with confirmed Reanimation Protocols restores D3 wounds. A named nearby Reanimator beam adds a single D3. Heal the injured model before returning models in reverse casualty order. Recompute movement, attacks and control. | No automatic recovery for wiped groups or missing ability names. A dead Character blocks further returns through that slot. Check other return orders, actual placement and special rules. |
| Attachments | Surviving leaders stay attached, retain supported leading abilities and use the highest surviving leader or support Toughness when no bodyguards remain. Grants and keywords are checked against surviving entries. | The engine uses the listed allocation order, one position per group and entry-level keywords. Precision puts a CHARACTER first in that order (22 December 2026). Check model-specific exceptions separately. |
| Ork transport | A supported loaded card takes precedence. If absent, the dated Trukk and Battlewagon checks use model keywords and space costs. A tactical exit can precede a normal move and charge. A rapid exit after a normal carrier move prevents both. A stationary carrier allows a tactical exit. Destruction tests hazards per model, applies supported wound prevention and leaves survivors shocked. | One initial passenger group. Unknown rules or special costs block that plan. Placement uses points within 3″. Check bases and coherency, exceptional or engaged exits, Deadly Demise, combat disembarkation and later embarkation. Other declared passengers remain off the map. |
| Heroic Intervention | At the end of the opposing Charge phase, spend 1 CP on Leap to Defend against a charger or 2 CP on Into the Fray within 6″. Commit before rolling. Prefer a threat to a held marker, then an easier roll. Alternate chargers first and continue with the next side. | One response per phase. The planner checks sampled routes, basic eligibility and supported keywords. Other reactions, extra priority rules, alternate targets and pile-ins require review. |
| Core stratagems (22 December 2026) | Tick **More core stratagems** (both sides; the rehearsal menu compares yours off and on). Each stratagem once per phase per army, paid from the core CP pool, never on a Battle-shocked unit. Command Re-roll (1 CP) re-rolls both dice of a failed charge roll that needed 9 or less. Explosives (1 CP, your Shooting phase, before shooting): the first unengaged GRENADES or EXPLOSIVES unit with a visible unengaged enemy within 8″, an enemy on a marker first; six dice, each 4+ one mortal wound, Feel No Pain applies. Crushing Impact (1 CP) after a MONSTER or VEHICLE (not AIRCRAFT or FORTIFICATION) ends a charge: dice equal to its Toughness, each 1 a mortal wound on itself and each 5+ one on the target, at most six each. Counteroffensive (2 CP) after an enemy charger fights while that side has another charger to fight: your first unit able to fight goes next. Second pass (same day), at the end of the opponent's Movement phase and the start of its Shooting phase: Fire Overwatch (1 CP, only while 2 CP stay in hand) snap shoots from an unengaged non-TITANIC unit at an enemy that moved or arrived this phase within 24″ and range, on a marker first; the attack maths (calc.js `mods.snap`) hits only on unmodified 6s, never critical hits, with no hit re-rolls, and Torrent still hits. Rapid Ingress (1 CP, keeps 1 CP, rounds 2-3, needs reserve arrivals on) brings in one non-AIRCRAFT waiting reserve by the ingress placement rules. Smokescreen (1 CP, keeps 2 CP) gives a SMOKE unit an enemy can shoot the benefit of cover for that phase (BS worsened by 1; Ignores Cover removes it). | Fire Overwatch targets only units that moved or were set up this phase, and the firing unit's ban on starting actions is not tracked. Smokescreen covers the SMOKE unit only, not units it hides. All stratagems share one CP pool, so the long-gun reactions can leave no CP for Rapid Ingress. Epic Challenge (added the same day) is bought when a CHARACTER's melee weapons have at least a 1 in 4 chance to destroy the CHARACTER in the unit it fights; Precision always goes to that CHARACTER, assumed visible. The fixed spending rules are not a recommendation. |

Reference checks used the [core rules](https://assets.warhammer-community.com/eng_01-06_warhammer40k_new40k_core_rules-was6fbu1ix-hfewhmxyiy.pdf) sections 08, 12, 15, 18 and 19, the [December transport update](https://www.warhammer-community.com/en-gb/articles/1hsti6ax/warhammer-40000-december-core-rules-updates-this-week/), the [Necrons faction pack](https://assets.warhammer-community.com/eng_09-12_warhammer_40000_faction_pack_necrons-pkiznjz5rf-w2rh5jkc5r.pdf), the [rules appendix](https://wahapedia.ru/wh40k11ed/the-rules/rules-appendix/) section 02.02.04 and the [Trukk](https://wahapedia.ru/wh40k11ed/factions/orks/Trukk) and [Battlewagon](https://wahapedia.ru/wh40k11ed/factions/orks/Battlewagon) cards. Recheck the dated fallbacks when updating the rules bundle.

The focused regression suites use synthetic cards and fixed seeds. Check both orders of play and compare a held Command marker before and after shock, including a recovered group that remains shocked. Check a passenger swap that changes seat cost, a missing carrier in the edited build, an emergency exit, and a failed intervention that still spends CP. Confirm an input change cancels the old replay and benchmark mode exposes no exercise.

### Compare a decision across both openings · 12 December 2026

Open **Prepare a matchup → Play five rounds on the map → Does it still work going second?** Choose a comparison and select **Test six pairs**. The review uses the selected deployment and walls, the current seed and the following two seeds, wrapping to zero after 999999999. Both sides take a turn going first for each seed. Within each pair the dice for a matching group, turn and action are keyed alike. Swapping who goes first changes which actions happen on which turn.

| Decision | What changes | What to check |
| --- | --- | --- |
| Ork transport | Choose one carrier and passenger in Command and reactions. Try a second eligible carrier, compare a rapid first-round exit with a tactical second-round exit, or compare walking with the selected ride when the unit can deploy on foot. | Keep timing fixed when changing carriers. Look at the starting lane, the actual exit and the first turn end with meaningful control. Count emergency exits separately from planned ones. |
| Insane Bravery or Heroic Intervention | Compare your side with the chosen stratagem off and on. The opponent retains the setting selected before the comparison. | Inspect a real spend, whether it worked and the next score. A plan with no eligible triggers gives no evidence about its effect. |
| Movement order | Deploy, select a group under **Test a different order with the same dice**, then select **Test this order across six pairs**. This also works for Age of Sigmar. | Check the order actually happened. An approach records progress even if it falls short. Other groups can change their choices when a lane opens. |
| Two builds | Use **Improve my list → Compare five rounds with both builds**. The comparison tests the full edit, including points, roles, abilities and changes to deployment. | Identify which other groups changed positions or goals. Track a specific job across the lists. A missing group is shown as absent. A match by side, name and occurrence cannot distinguish two reordered copies with identical names. |

The table counts higher, unchanged and lower five-round VP for each player separately. Any pair with an unresolved award is excluded from the directional counts for both players. Review the grouped checks for exclusions, unconfirmed rules and skipped attacks. Each result describes the automated plans on one map. Three seeds per opening provide examples only. No win probability or general list ranking follows from them.

- **Inspect a pair** loads its actual replays. **Switch first player with this seed** preserves the selected map, turn number and focus. It changes the active player at that step. A direct link opens the actual order, reaction or passenger exit when available.
- **First score difference** compares individual scoring windows. For Command it uses the captured position before movement. Where the scoring rules permit, the explanation removes a single group's control at one marker and recalculates that award with earlier allowances unchanged. A changed holder can leave VP unchanged. The test cannot establish why the group got there.
- **What did this group contribute?** counts replays through round three with a turn-end contribution to a held objective, decisive control, ranged or melee attacks, and survival. A group decides control when removing its contribution alone changes the holder. The denominator omits unknown observations. A group can survive without reaching the battlefield.
- **Stop comparison** discards an unfinished series. Changing inputs or entering benchmark mode cancels an active comparison. A new series replaces the prior one. Results remain local to the current exercise.

The movement order takes effect on the player's movement step. A hold can suppress a later reaction in the same round. An order that cannot move the group leaves its existing target intact. Heroic Intervention ranks threats using current sampled control after movement and charges, preserving the separate Command snapshot.

Regression checks use synthetic cards in the round plans, trials, review, decisions and UI suites. Exercise narrow and desktop widths, both openings, roster reordering, one-sided CP settings, unknown control, a blocked order, emergency exits, stale runs and rebinding on a new matchup.

## Personal coaching program · 14 December 2026

A plan to turn Pip into a coaching loop for four personal armies (two per system) is tracked in `docs/COACHING_PROGRAM.md`, with its backlog in `docs/coaching_backlog_2026-12-13.csv`. R0 (baseline checks) is recorded there: the live page matches `main`, staging reproduces it, and all four coaching journeys run in both systems at phone and desktop widths. R1 is built: the Today screen, the private coaching record with backup, My armies, the game goal and bookmark, progress counts, and two new exercises (Necron beam and AoS charge-or-hold). See DATA.md, "Coaching record and Today". R2 is built: the course with evidence states, the quick check, army books with your notes, a glossary and 12 practice families per system. R3 is built: every practice case passes a scenario contract, feedback shows a grade, you can challenge feedback, AoS replays take who goes first in each round, and there are two new timing lessons. R4 is built: measuring lessons on exact boards, a move-by-move view of games imported from transcripts (with a guess mode), and Plan first in the five-round replay. R5 is built: an opponent portfolio of four plans per system, plan-first playbooks with battle cards, list experiments in the private record, a practice clock, and multi-file transcript import.

### Phase 2 · 16 December 2026

An outside review proposed 15 improvements in five releases. Phase 2 R1 (personalized coaching) is built: three confirmed bugs fixed (PR 82), army focus with per-army emphasis and roster-change notes, a skill profile whose patterns always show their rule, Today's session led by that evidence, and guided replays chosen by skill with new Priority and Timing pauses. Bryan approved R2 to R5 on 16 December 2026. R2 (tactical decisions) is built: a counterplay check on every committed decision, a side-by-side comparison of saved alternatives with measured and judgment rows kept apart, and one overlay board in Inspect models. R3 (competitive preparation) is built: a guided Prepare for a game flow that ends in a playbook and battle card, a list lab with a reference Nazdreg fight and tracking, kill-or-score exercises and eight opponent plans per system. R4 (learning and retention) is built: a postgame review from bookmarks with dice described only from recorded rolls, rules-change flags against the last acknowledged export, and 7/30-day retention with due revisits. R5 (usability and reliability) is built: activity navigation with the research sections under More, a tabletop mode, a version line, one backup file, and a scripted deploy plan with a smoke check (`docs/DEPLOY.md`). Phase 2 is complete. See `docs/COACHING_PROGRAM.md`, "Phase 2".

### Phase 3 · 18 December 2026

A second outside review (17 December 2026) proposed ten milestones in Releases 6 to 9. Its reported bugs were all reproduced and fixed first (PR 99; DATA.md, "Fixes from an outside review"). Bryan chose the order matchup context (M5), then Practice this matchup (M7), then permanent army history and recoverable backups (M2). M5 is built: a game links to its playbook, army version and mission, and Today, the table view, Prepare's battle card and the postgame review read that one record (DATA.md, "Matchup context"). M7 is built: Practice this matchup in Today, a session of up to six decisions for the planned game with a reason for each, answers kept with the game and shown at the table (DATA.md, "Practice this matchup"). M2 is built: version history with the games, playbooks and answers made with each version, up to five copies of the record on this device (daily, before imports and erases) that merge back in, and the last backup-file date (DATA.md, "Army history and recoverable copies"). Bryan's chosen order is complete. On 19 December Bryan approved the rest, built in this order, one PR each: M1 lossless imports (curly apostrophes, bracketed AoS points, regiment headers, loose reads reported; DATA.md, "Lossless imports"), M3 command calculations (eligibility and a round CP planner; DATA.md, "Command calculations"), M4 unit effects (one bearer per enhancement, no VP difference from partial scores; DATA.md, "Unit effects and simulation accounting"), M6 adaptive learning (fresh replay positions, spaced revisits from the last answer; DATA.md, "Adaptive learning"), M8 consequence comparison (every enemy's charge chance, objective contest and the change from option 1; DATA.md, "Consequence-based comparison"), M9 interactive command decisions (replay without one of your commands, same dice; DATA.md, "Interactive command decisions"), and M10 real-game learning (results, lessons and new-position answers per army version; list experiments counted by army and saved version; DATA.md, "Real-game learning and list experiments"). All ten milestones are built.

## List creator picks for you · 21 December 2026

Bryan asked that an unset theme or interaction type be chosen by the tool, and for a switch between theme-based and rules-based lists. Added "Build by" (Rules interactions / Theme); both pickers default to "Let the tool choose", and the list says what was chosen. See DATA.md, "Build by".

## Phone navigation · 21 December 2026

Bryan found the More menu awful on his phone. The cause: the nav bar scrolled sideways (overflow-x), which clipped the dropdown to one visible item. Now the nav never clips it; on screens up to 700px the six activity links sit in a three-column grid (44px targets, the version line hidden since the header shows the build), and More opens as a sheet from the bottom over a dimmed page: two columns of 48px tiles, a Close button, and a tap outside or Escape closes it. Desktop keeps the dropdown. `tests/js/nav_groups.test.js`.

## List creator · 21 December 2026

Bryan asked for a unique list creator for both games that finds niche interactions in the rules for armies and units, to make lists that are fun to play and play against. Built: the List creator tab reads each army's rules text for five stated patterns (rules naming another unit, rules for a rare keyword, keyword hand-offs, Leader gifts, critical-hit engines), scores how uncommon the units are from the event-list counts, and builds a list around a chosen or random interaction within the list-building limits it keeps, with an option to leave out feel-bad rules. Later the same day Bryan asked it to generate lists on its own by deep dives into units, detachments and Armies of Renown: it now reads AoS Armies of Renown and builds a list for every detachment, formation and Army of Renown of an army, or the best for every army, sorted by fun score. Then Bryan asked the page to check Army of Renown units for him: the roster options of 67 Armies of Renown were read from Wahapedia's faction pages (facts only, `web/aos_renown.json`), and both the creator and the Matchup list check use them. He also asked for thematic lists from the background: themes come from background keywords, named characters and Armies of Renown, and "Thematic lists" builds one per theme. Reinforced AoS units are now used to spend spare points (21 December, evening). On 22 December: a Leader and a Support (or two Leaders where allowed) share a 40K unit, Support units are always attached, and lists take an option weapon when one of their rules names it. Later on 22 December: Regiments of Renown (points and eligible armies now compiled from the export) can be added to AoS lists, with a gallery of one list per regiment. Then saved lists (this browser only), gallery buttons grouped in one row, and "Find a fun opponent" (a list for a random other army, both into Matchup). Then lists from the models you own ("My models", per army, this browser only; item 9 of Bryan's 22 December list of 15). Open: the units inside a Regiment of Renown, wargear by weapon type, how many models take an option, background text (not in the data, so themes use names only), Army of Renown notes that are shown but not checked, and any measure of whether the lists are actually fun (that needs games). See DATA.md, "List creator".

## Games map replay · 13 December 2026 (America/Denver)

**Games → Study on the map** shows a
battlefield alongside each revealed action. The previous/next buttons, round
jumps, slider and keyboard share one cursor. Guess mode leaves the map on the
last revealed action. Selecting a unit shows its evidence without clearing a
partially written guess. Reserve arrival rounds are no longer announced in the
deployment card.

- Older records use a labelled, unscaled region diagram. Only narrow, explicit
  completed-move wording supports an inferred centre or deployment destination.
  Unknown positions, reserves and destroyed units remain visible in their own
  lists. A move without a supported endpoint clears the previous position.
- Optional spatial observations support a board with supplied inch dimensions,
  terrain footprints, deployment polygons, objective ownership, distinct squad
  IDs, movement endpoints and recorded waypoints. Missing geometry stays absent.
  Source quotes are displayed for inspection; their presence is not independent
  verification. The extractor now requests these fields only when reported.
- The snapshot-and-SVG interaction adapts the user's VTT spectator pattern into
  the existing static page. It adds no React, Three.js, Firebase or engine
  dependency. Games accepts resolved simulation exports from the VTT full
  autonomous spectator. Video reconstruction, movement adjudication and control
  calculations remain outside this replay. Forecast inputs are unchanged.
- Choose **Decision practice** to commit a scoring plan, opponent reply and
  fallback before the reveal. Save one next-game cue in the existing Ledger.
  Optional corrections, bookmarks and attempts reference the source revision
  and cutoff. An ambiguous match keeps prior work with its original record.
- Regression tests use synthetic 40K/AoS records and cover chronological state,
  hidden future actions, stable identities, missing/invalid coordinates, return
  after destruction, overlapping labels, escaping and keyboard interaction.
  Chromium checks at 400 and 1366 pixels passed with synthetic staging data.
  The public Claude artifact reported d188faa1f4d7 on December 14.
  The compiled release catalog, permitted aggregates and a signed-in publisher
  are needed to verify and publish that separate build.
- A local, single-step frame reviewer can suggest a broad region after a
  hand-marked reference. For a missed comparison, an optional short interval
  check can suggest a placement after temporary obstruction in the same video.
  Require human confirmation for every change. Keep the experiment opt-in.
  [Independent labels and paired workloads](FRAME_EVALUATION.md) on authorized
  footage remain prerequisites for expanding the experiment.

See [Games map contract and usage](GAME_MAP.md) for evidence rules, bounds and
the pinned VTT references.

## Pip website burndown

### 50 · Load optional replay tools on demand

The model diagram now requests each of six optional trials when selected. Study loads the seven frame tools when the frame editor mounts. Failed loads offer an inline retry. Core diagrams, movement, sequence, detours and direct Games entry stay available.

For a local comparison against cab8db7, serve each web directory on loopback with the small synthetic rules in tests/js/learning_ui.test.js. Alternate builds five times each in fresh Chromium 141 browser contexts with external requests blocked and routing enabled. Start timing at navigation to #predict, activate Practice decisions as soon as the control is visible and the learning module is ready, and record performance.now() on the first animation frame with a visible enabled choice. The local values in milliseconds were as follows.

| Build | 1 | 2 | 3 | 4 | 5 | Median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | 3140 | 1861 | 1875 | 1629 | 1967 | 1875 |
| Deferred tools alone | 1607 | 1460 | 1641 | 2609 | 2211 | 1641 |

Frame script requests fell from seven to zero on this path. Direct #games opened Game records without script exceptions. These noisy local timings isolate the loader change. They cannot predict hosted performance or the effect of a full rules bundle.

### 49–40 · Keyboard, replay review and forecasts

The manual assistant dialog announces errors and returns focus. Games can resume a revision at its revealed step. Batch import lets the reviewer inspect exclusions and retry individual failures. Video review preserves the source clock when a clip starts later. Bookmarks keep their map revision even after undo. A guess identifies the visible squad and forward jumps require an explicit choice. Conflicting score rows remain disputed. Forecast grades require a matching revision and side mapping and preserve draws separately from wins.

### 39–30 · Evidence, review and practice

Forecast explanations distinguish the model supplying the number from the comparison model. Calibration needs held-out observations and an actual band mean. Older exports that omit a mean remain incomplete until re-scored. Score gaps use paired observations for the same category. Review opens its own history and past-game form. Recorded games keep their original playbook. List experiments use completed results for the matching versions. Unknown exposure cannot earn first-attempt credit. Matchup drills check both rosters and the scoring context. Quick checks count available questions and practice variants carry separate names.

### 29–19 · Table, tactical decisions and navigation

Age of Sigmar uses its own language and sources. Live boards are separate by game and keep the chosen rosters and scores. A proposed trade links to a delivery test. Reserve and objective diagrams show the point tested and move-and-shoot comparisons use the firing position. Sampled geometry can establish a candidate but cannot prove the whole area is blocked. Nazdreg comparisons keep the opponent and scoring assumptions fixed. Prepare starts with the current pairing. My armies switches saved versions. The URL follows coaching shortcuts and the first action on setup can resume unfinished work.

### 18–9 · Lists, models and combat

Results refer to the saved army ID and version. Named variants can retain their deployment notes, manual leaders and detachments. Owned-only galleries check stock for the army in question. Inventory imports distinguish models from whole units, preview removals, and keep the original when saving fails. Damage calculations refresh on equipment changes, share allowances across alternate profiles and subtract replacements from default weapons. Resolve mission and detachment conflicts at import. A shared weapon name with multiple variants requires evidence or a choice before exact calculations.

### 8–1 · Setup, points and list parsing

Both screens use web/army_limits.js with the 11th edition formats documented in DATA.md. This supersedes the former fixed three-enhancement builder cap. Named unit upgrades and conditional Leader limits use the selected datasheet text. Custom limits are carried in a separate points-limit line, independent of spend. Unknown format limits require checking against the relevant pack. Review both armies above Analyse matchup. The historical estimate identifies its inputs and keeps roster warnings separate from the forecast. Selected model counts, pasted prices and catalog costs share a breakdown. Missing prices leave a named subtotal. An explicit zero remains known. The reader distinguishes totals from expensive misspellings and top-level squad counts from wrapped equipment.

### Verification limits

Tests use synthetic catalogs and the checked-in development fixtures. No private rules, report data or saved browser state are included. The local scenarios verify software behavior. They do not establish tournament legality, calibration on new data, coaching efficacy or a hosted performance guarantee.
