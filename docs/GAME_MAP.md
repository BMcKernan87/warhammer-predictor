# Games map replay

**Games → Study on the map** follows the recorded actions
in a saved game. The action card, battlefield view and round controls share one
revealed step. Guess mode keeps the map at the current step until the next action
is revealed. Going back or jumping to a round reconstructs that same revealed
history; it does not continue from the final board.

This replay describes the imported record. The separate **Play five rounds on the
map** exercise generates its own deployment, terrain, choices and outcomes. Its
snapshots are not evidence of what happened in an imported game, and neither
view establishes legal movement, line of sight or a stronger forecast.

## Older records and missing positions

The original Games schema contains army lists, deployment prose, event text,
round scores and losses, but no measured positions. Those records remain valid.
They use an unscaled schematic, with unknown locations kept explicit. A token's
arrangement for readability is not a measurement of its place on the table.

Only an explicit completed move onto the centre or an identified army's
deployment area can support a legacy relative destination. A stated intention,
movement toward an area, a charge distance, or the location of a shooting target
does not establish the acting unit's destination. Legacy left/right descriptions
are left unresolved because the speaker's viewpoint can change. An unsupported
move clears the current location; any retained earlier observation is a last-seen
location, not a claim that the unit remains there.

Army lists may contain several squads with the same name. A name alone must not
arbitrarily select one of those squads. An ambiguous action remains unresolved.
Likewise, a hit, wound or model loss does not establish destruction of a unit.

The score and loss summaries retain the stepper's conservative timing: an
aggregate row with only a round number becomes known after that round is
complete, or at the final step. A sufficiently identified event can record a
status change when it happens. Later events and reserve arrival rounds must not
move tokens ahead of the revealed step. The full result remains available in the separate archive. Decision practice
removes the archive results while the player works through a decision.

## Optional spatial schema, version 1

The existing record fields are unchanged. A record may add `spatial`, and an
individual event may add its own `spatial` object. Absence of this extension is
normal. Unknown coordinates and regions are `null` or omitted, never zero-filled.

### Record-level spatial data

| Field | Shape | Meaning |
| --- | --- | --- |
| `version` | `1` | The supported extension version. |
| `width`, `height` | Positive numbers, optional | Explicitly supplied battlefield dimensions in inches. Do not assume a usual board size. |
| `evidence` | String, optional | A short source quote establishing dimensions and the coordinate frame, when present. |
| `units` | Array | Stable unit identities and only their initial deployment observations. |
| `objectives` | Array | Stable objective identities and supported initial observations. |
| `terrain` | Array | Explicitly supplied axis-aligned rectangles. |
| `zones` | Array | Explicitly supplied deployment polygons assigned to an army. |

Unit rows have this shape:

```js
{
  id: "A1",                 // Unique within the record; never a player name.
  side: "A",                // "A" or "B".
  name: "Example squad",
  pos: null,                // Or an explicit [x, y] in the supplied frame.
  region: null,             // Or one of the region values below.
  evidence: "Source quote", // Required for a spatial/status claim.
  status: "reserve"         // Optional: "active" or "reserve" at deployment.
}
```

Use distinct IDs for distinct squads, including identical names. A ten-model
squad is one unit, not ten squads. Reuse the same ID throughout its events. A
generated ID is an identifier, not evidence of a location. Do not fill the
initial position from a later movement, arrival or casualty description.

Objective rows contain `id`, `name`, `pos: null | [x, y]`, optional `region`,
`evidence`, and optional `owner`. `owner` is `"A"`, `"B"`, `"neutral"` or
`"unknown"`. The initial owner must describe deployment. Neutral is a reported
uncontrolled state; unknown means the record does not establish control. Being
near or standing on an objective does not by itself establish ownership.

Terrain rows contain `{x, y, w, h, name, evidence}`. Zone rows contain
`{side, points, evidence}`, with `points` holding at least three `[x, y]` pairs.
Unsupported shapes must not be replaced with guessed rectangles or polygons.
Do not borrow the generated replay's practice terrain to fill missing history.

### Event-level spatial data

| Field | Shape | Meaning at this event |
| --- | --- | --- |
| `unitId` | String, optional | Acting unit, if unambiguously identified. |
| `targetId` | String, optional | Target unit, if unambiguously identified. |
| `to` | `[x, y]`, optional | The acting unit's explicitly supplied destination. |
| `region` | Region value, optional | The acting unit's explicitly reported relative destination. |
| `evidence` | String | A short exact quote supporting the event's spatial claims. |
| `status` | Status value, optional | New status of the acting unit. |
| `targetStatus` | Status value, optional | New status of the identified target. |
| `objectiveId` | String, optional | The objective affected by this event. |
| `owner` | `"A"`, `"B"`, `"neutral"`, `"unknown"` | A supported ownership change for `objectiveId`, when supplied. |
| `path` | Array of `[x, y]`, optional | Explicitly supplied route points; not an inferred legal path. |

Event status values are `"active"`, `"reserve"`, `"destroyed"` and `"unknown"`.
An event must identify the entity to which a change applies. A target status
change needs an explicit ID or an unambiguous recorded target name, as well as
evidence. Do not assign the acting unit's status to its target or vice versa.

Region values are `"a-deployment"`, `"left"`, `"centre"`, `"right"` and
`"b-deployment"`. Use `null` or omission when the region is unknown. Left and right
require an explicitly established viewpoint. Map "our deployment" or "enemy
deployment" to an army only when the speaker's side is clear. Region positions
remain schematic even if the record also names an official layout.

### Evidence and coordinates

The extractor in `web/app2.js` asks for a short exact transcript quote for every
spatial claim: initial placement, region, status, control, dimensions, terrain,
zones and later movement. A shared quote may support several fields only when it
actually states each claim. Quotes omit player names and personal details. A
nonempty evidence string is provenance supplied by the extractor, not independent
proof that the transcript or extraction is correct.

Measured coordinates use inches from an explicitly supplied upper-left origin:
x increases right and y increases down. A source in another coordinate frame
needs an explicit conversion before import. Do not use coordinates when the
dimensions, units or origin are missing or ambiguous. Moving 6 inches, needing a
9-inch charge, or standing within 3 inches of a marker does not give `[x, y]`.
Most transcripts therefore remain unscaled.

The replay boundary must validate version, field shapes, finite numbers, board
bounds, unique IDs, references and evidence before using spatial data. Malformed
or unsupported geometry must remain unresolved rather than become a plausible
location. Record data is untrusted text and must be escaped when rendered.

## Import and persistence

`extractPrompt()` describes this optional extension. `runExtract()` counts the
UTF-8 bytes of the complete request, including these instructions and the title,
against the assistant's advertised input limit. It submits that same counted
prompt. The original source hash groups extractions. Each distinct revision gets its own Games record.
An older record is not re-extracted or migrated merely by opening the map.

The stepper's normalized event list must retain supported spatial data and keep
its relationship to the source event. Preserve extraction order, with the
existing deployment-first treatment, rather than sorting events by inferred
coordinates or phases. Reconstruct the visual state from the revealed prefix.
Future positions, ownership or casualties cannot initialize earlier steps.

## Import a VTT simulation

In the [VTT](https://bmckernan87.github.io/warhammer-vtt/) open **AI vs AI**,
choose **Full supported-phase match**, run a match, and choose **Export for Pip**.
In Pip, open **Games → Import a VTT replay or restore a backup** and choose
that JSON. Choose **Study on the map** or **Decision practice** immediately.
Importing the same simulation again reuses the existing revision. This copy
stays on the device. Back it up to take the game and reviewed map elsewhere.
The simulation stays outside the shared transcript archive and forecast data.

The [VTT exporter](https://github.com/BMcKernan87/warhammer-vtt/blob/c17d2a7d97f477a67b9a34b45348844555e79236/src/domain/coachReplay.ts)
replays a validated autonomous v2 recording and serializes resolved states as
`coach-replay` version 1 or opt-in version 2. The raw autonomous recording, tactical replay and
checkpoint formats cannot be imported here. Pip reads the frames in order,
including frame zero, without executing commands, making new AI decisions or
rolling dice. Side A is the VTT attacker and B the defender. An acting side
may differ from the active turn owner. AoS priority can yield consecutive
turns for the same army.

The exporter converts pixels to inches once. The importer expects a 60 × 44
inch board with the origin at the upper left. Group markers show the centre
of surviving models. Select a unit and expand **Source models and dice** to
inspect simulated bases, health, positions, routes and attack rolls at the
current step. User corrections to a marker leave source models untouched.
AoS allocated damage remains separate from the models’ health. Score and
control come from separate fields. An unknown owner stays unknown. Group
positions alone cannot establish legal reach, line of sight, coherency or
objective control.

`web/game_interchange.js` limits files to 16,000,000 bytes, up to 817 frames
including at most 800 commands after the opening, and the supported practice
versions below. The adapter checks IDs, references, frame ordering, counts,
board bounds, health, score changes, dice and checksum before saving. The
checksum can detect accidental changes. It cannot verify who made the file
or whether a tabletop move is legal.

| System | Rules | Domain | Units per side | Models per unit |
| --- | --- | --- | ---: | ---: |
| 40K | 40k-11e-autonomous-practice-1 | 40k-11e-practice-4 | 4 | 5 |
| AoS | aos-4e-autonomous-practice-15 | aos-4e-practice-9 | 8 | 20 |

### Inspect models and practise objective range

Select a group marker or its entry in the unit list. Under **Unit details**,
choose **Inspect models**. The numbered buttons select individual survivors.
**Formation** shows the supplied bases on a one-inch grid. **Route** appears
when the selected model has a path at this step. AoS tracks allocated damage
on the unit, so a model can still show full health while the unit has damage.
The original group view stays available above the close-up.

Choose **Objective** and select a marker. Estimate which bases are within
3″ of its edge, check their numbers and use **Reveal distances**. Leave all
boxes empty to predict none. **Try again** clears the answers. Move forward
or back to see how casualties or movement change the formation. A pending
guess or committed decision keeps the current models until the action is
revealed. The distance exercise is local to that step and does not count as
a new attempt in the coaching history.

The exercise uses the two VTT practice versions above. It measures planar
gaps between surviving round bases and a 40 mm marker, including markers
that may be inactive. It leaves oval bases unresolved. The measurement alone
cannot establish OC, Control, scoring, coherency, visibility, legal movement
or the effects of height, terrain and special rules. A reviewed group position
or alternative order never moves the source models. Transcript records and
units awaiting placement have no model diagram.

### Compare recorded model routes

In **Study on the map**, open **Decision stops and playback** and choose
**Study next pair of routes**. Playback stops at the next action with two
recorded model paths in the acting unit. This jumps ahead, so guessing
disables it and decision practice leaves it out. At an eligible step you
can also select the unit and open **Inspect models → Compare routes**.

Pick two models using the solid and dashed path selectors. Open circles
mark their starts. Predict which model travelled farther or choose **Same**,
then **Reveal comparison**. The table shows the length along each route,
the straight distance from start to finish and the extra distance along
the route. Expand **Show each segment** for a path with bends. A model
that ends closer to its start can still have travelled farther.

Changing the pair or step clears the answer. **Try again** keeps the same
two models. Guesses stay out of coaching history and the replay tally.
The exercise uses recorded centres in the two practice versions above.
It cannot tell you whether a shortcut was open, a base could fit, or
the move met a movement allowance, charge, coherency or scoring rule.

### Check coherency and base contact

Select a unit with at least two surviving models in a supported simulation.
Open **Inspect models → Coherency**. Start with **As recorded** or tap a
numbered base to try one hypothetical loss. The selector offers the same
choices. **Recorded base positions** lists the original centres and sizes
even when the diagram is too crowded for numbered labels.

Predict whether the unit is in coherency. Optionally predict whether any
of its remaining bases touch. Select **Reveal links** to check your answer.
Lines connect neighbours, diamonds mark touching edges and dashed rings
flag models with too few neighbours. **Check base gaps** lists every pair.
A link can cross a gap. Two groups can each have enough neighbours while
the formation as a whole is disconnected.

Try removing a model in the middle and then one at the end. Look for a
change in the number of groups and the widest gap. **Try again** keeps
the trial loss and clears the answers. Tapping the omitted base restores
it. Changing exercise, unit or step discards the trial. The recorded
models, replay score, guesses, corrections and coaching history stay intact.

The [practice checks](DATA.md#formation-spacing-and-contact--december-14-2026)
measure flat, round bases within one unit. They cannot establish engagement
with an enemy, casualty eligibility, timing, compulsory removals or special
rules. Incomplete or unsupported geometry gets no grade.

### Test an enemy screen

In **Inspect models → Enemy screen**, choose one opposing unit, a model
from your selected unit, a direction and a length. The diagram keeps the
recorded bases fixed. The dashed circle marks the hypothetical endpoint.
The length is an exercise input. Check the model’s actual allowance separately.

Predict whether the units start in range and whether the selected model
is in range at any point along its line. **Reveal screen** shows the
closest pairs, the minimum gap along the line and the ending gap. A unit
can start in range even if the selected model is clear. A path can also
cross a screen between two clear endpoints.

When another direction at the same distance changes the answer, use the
suggested direction to try it. **Try again** clears the answers. Changing
the unit or step discards the trial. Rewind, unrevealed actions and
decision retries use only the models visible at that step.

This is a [pairwise spacing exercise](DATA.md#enemy-screens-in-vtt-practice--december-14-2026).
Other units, friendly models, vertical distances, terrain and movement
exceptions still need checking. Trials leave the source replay, corrections,
coaching history and guesses unchanged.

### Compare two paths through enemy screens

Open **Inspect models → Detour**. Pick the opposing units to check. The
two nearest supported enemies start selected when available. Set a direction,
a straight distance and a bend to the left or right of travel at halfway.
Both paths end in the same place. Every living model moves by the same
offset, preserving the formation. **Trace** and **Zoom** change the diagram
only. A selected enemy outside the close-up still counts.

Predict which paths keep every base clear. **Reveal paths** identifies the
enemy screens reached on each leg, the closest pair and the extra distance
travelled. Try reversing the bend. A longer path can enter another screen.
The check includes the starting position, so an already engaged unit has
no clear path under this definition. Check Fall Back or retreat separately.

### Practise terrain clearance

On a VTT replay with terrain, open **Inspect models → Detour**. Choose
**Terrain** or **Terrain and enemy screens** under **Check routes
against**. Terrain practice also works before an opposing unit deploys.
Without recorded footprints, the original enemy screen exercise is unchanged.

Treat all numbered rectangles as blocking for this exercise. The export
contains their locations and names but omits terrain types. **Starting
positions and diameters** lists the upper left corner and size of each
footprint. Predict which routes keep the entire formation clear. When you
reveal, the dashed boxes show the margin for the traced base. The contact
dots mark its centre when that model first triggers the formation’s terrain
check on either route. Switch **Trace** to inspect another model.

The results identify the first model, footprint and distance travelled
before contact on each route. With no budget, if both paths are blocked, Pip tries bends
at halfway from 1″ through 12″ to each side. Try the suggested bend to
keep your destination and make a fresh prediction. Compare its length
against your movement budget. Other routes may exist outside this search.

The [flat obstacle check](DATA.md#terrain-clearance-in-vtt-practice)
includes corners and touching. It cannot decide whether models can move
through, over or onto real scenery. Check heights, abilities, other units,
movement allowances and the applicable game rules separately.

### Plan a move with a fixed budget

In **Inspect models → Detour**, set a **Practice budget** from ½″ to 24″.
Use the shortest allowance available to the whole unit for the intended
move. The recording has no movement profiles. Choose **Movement budget
only** to practise measuring distance, or combine a budget with other
checks. **No limit** skips the comparison for obstacle exercises.

Commit to direct, detour, both or neither. The reveal separates the budget
left or exceeded from terrain and base contacts. If neither route works,
Pip looks for a clear route to the same destination first. If needed, it
tries progressively shorter whole-inch stops in the same direction. A
suggestion loads the new line and bend for a fresh prediction. It cannot
test every possible path or resolve a unit already in an enemy screen.

**Friendly bases** lets you choose other living formations from the
revealed frame. Select them alone or add them to terrain and enemy checks.
The F labels distinguish allies from numbered moving bases and E labels
for enemies. In 40K practice the bend and finish must clear allies. AoS
ground practice also checks along the path. Trace the model named in the
reveal to see the overlap. Flight and special permissions are excluded.

### Save a route for another day

After **Reveal paths** in Study, add an optional reminder and choose
**Save for a blind retry**. Return to **Games → Saved movement drills**
on the same recording. Retry opens the recorded unit and settings with
no answer selected. Your reminder appears only after a fresh reveal of
that prompt. Changing the route starts a separate exercise.

Keep both the coaching history and replay backups when moving devices.
The card travels with coaching history. The original map and formations
travel with the replay. Restore that exact replay and map if either is
missing. **Remove** forgets the card without deleting the replay.

### Compare advancing with holding

- **Objective reach** asks how many bases can reach the marker together.
  Predict the best count. After revealing, compare holding with the
  tested stops, including the first stop that reaches the best count.
  The path goes straight toward the marker and treats every recorded
  terrain rectangle as blocking. Other units are excluded. This exercise
  cannot award control or points.
- **Charge exposure** asks whether holding or moving gives one fixed enemy
  a lower chance of rolling far enough. Switch between the two positions,
  commit and reveal. The closest pair can change. The dice count excludes
  enemy movement, rerolls, abilities, blockers and path legality. Check
  eligibility and the game-specific charge rules separately.

### Compare bases at a marker

Open **Inspect models → Marker count**. Pick an opposing unit and a marker.
Predict both counts, including zero. **Reveal counts** shows each unit’s
presence within 3″ of the marker edge. Expand **Measured gaps** to see each
living base. Try removing the nearest base on either side to see how much
coverage would remain. Each trial starts from the original placements.

Base counts alone cannot establish an owner. Check marker activity, model OC
and Battle-shock for 40K. Check battleplan timing, assignment, Control and
previous control for AoS. No control observation or VP changes in the replay.

### Choose between two losses

Open **Inspect models → Loss choice** with at least two surviving models.
Pick a marker and two different models. Compare one possible loss against
the other. The exercise first requires coherency and then favours more
remaining bases within 3″. Choose **Tie** for two coherent alternatives with
equal counts or **Neither** if both break coherency. **Reveal comparison**
explains the result. Switch between the diagrams to see the missing base,
the links between survivors and the objective range.

All three [practice checks](DATA.md#formation-decisions-in-vtt-practice)
use the original simulation at the revealed step. They leave unsupported
geometry ungraded. Check terrain, other units, movement allowances, special
rules and casualty eligibility separately. **Try again** keeps the scenario
and clears the answer. Changing exercises, steps or units discards the trial.
A pending replay guess keeps its own text and score.

## Verification

Use synthetic 40K and AoS records for these checks:

- Legacy records work with unknown positions and an unscaled caption.
- Back, round jumps and replaying the same step reconstruct the same state.
- Guess mode reveals no upcoming coordinate, destination, result or casualty.
- Duplicate names, missing evidence and ambiguous targets stay unresolved.
- An unsupported movement clears the current location without inventing one.
- Invalid coordinates, paths, bounds, ownership and zone shapes cannot create
  misleading measured geometry.
- An AoS record stays AoS regardless of the application's current system tab.
- Names, event text and evidence cannot inject markup.
- Phone and desktop layouts keep the map, event description and controls usable.

These checks establish the replay's data handling and presentation. They do not
measure prediction accuracy or player improvement.

## Observation and revision boundary (December 13 update)

The current map accepts legacy records, spatial v1, and spatial v2 with an
`observations` array. A v2 row identifies one fact by `id`, `subjectId` and
`kind`. Values are positions (inch pair, region or null), status, health
(modelsRemaining, modelsLost, healthRemaining or allocatedDamage), objective
position or control. Each has an evidence excerpt, sourceRef, sourceHash,
provenance and precision. Position accuracy is not guaranteed by numeric input.
The inline bridge also accepts positionEvidence, statusEvidence,
targetStatusEvidence and controlEvidence. A change of status or control leaves
the location evidence and its date alone.

`occurredAtEventId` says when to apply the fact. `availableAtEventId` says
when it can first be shown. Both refer to the selected extraction, with
`start` denoting deployment. A late report of an earlier fact enters only at
disclosure and cannot override a more recent move. Import time has no bearing on
either boundary. WHGameStepper.view returns only revealed history, frame,
scores, roster and choices. The next side and phase can cue an exercise.
The source title, later unit names, raw event metadata and reserve arrival
rounds are excluded from this view. Statements in the supplied deployment
and roster must themselves be pregame facts.

WHGameRecord groups extractions by system and full source hash. New extractions
get content-based document IDs. Old documents are still readable and retain
their IDs. A repeated identical extraction reuses its revision. Explicit event
IDs are supported. Otherwise stable action keys include timing, participants
and text, with occurrence suffixes for repeated actions in a single revision.
Local keys are references, never signatures. Reconciliation requires the same event ID, unique matching action
content and a unique subject match. Missing, ambiguous or changed matches stay
on the previous revision. Backups pair the source with separate reviewed
observations, and are checked before restoration. No raw transcript is stored.

## Using the reviewed map

Choose **Study on the map** in Games. Select a unit on the board or in its
list, then expand **Place or correct at this step**. Change a region, type a
point or tap the board. Record what supports the edit and distinguish a source
observation from an estimate. Status and control changes have independent
evidence. Removing a correction restores the underlying observation. Marking
a location unknown clears it until another placement. Undo and redo apply
during that session. Every saved correction becomes available at its selected
step. Only enter facts you could have known then. For a retrospective statement
use the later disclosure step or a v2 pair of occurrence and disclosure IDs.

At Start, supply the dimensions and confirm the origin when no coordinate
context is present. An optional layout from the matching system supplies
assumed objective positions only. Unsupported geometry stays unknown. Review
unresolved actions when useful. Duplicate names require a chosen squad.
A saved location can go stale or be invalidated by a move with no endpoint.
Use Map view to zoom, follow a selected marker or reset the view.

**Back up this replay** includes the extraction and the selected reviewed map.
Restore the JSON from Games. Keep private files private. When local storage is
blocked or full, export before closing the session. Inside the signed-in viewer,
corrections use private storage. A conflict keeps both histories. View each
copy and continue from one. The archive still holds older extractions. Supply
the original file or paste the original text under Transcript import to enrich
a record with a matching source hash. An older record without that hash
cannot be automatically linked. The workflow never retrieves a transcript on
its own.

### Reviewing a local screenshot or video frame

In **Study on the map → Place or correct at this step**, open **Review a
screenshot or video frame**. This optional experiment works with recorded
games. It stays out of decision practice, pending guesses and VTT simulations.
Only use permitted material. Leave blind evaluation games out.

1. Select a PNG or JPEG still, or an MP4 or WebM video supported by the
   browser. For a video, choose a time and use **Show this frame**. Where
   the action has a readable timestamp, it supplies the latest permitted
   offset on the same timeline. A browser may show an adjacent frame near
   a cut. Check the preview, especially with clips, or use a screenshot.
2. Use a complete, straight overhead view. If score panels surround the
   board, choose **Mark board edges** and tap two opposite corners of the
   tabletop. You can also use the arrow keys and Enter for each corner.
   Check the outline. **Use whole image** removes it. Leave cropped or
   angled boards unresolved.
3. Check the squad number. Mark a distinctive feature at the unit's centre.
   You can tap or use the arrow keys, with Shift for larger moves. Confirm
   which side corresponds to the map's left. The dashed lines divide the
   selected board into rough thirds. Marks outside the board cannot be saved.
4. Check the estimate or adjust the region. Approving it replaces any point
   for this unit at this step on the reviewed map. The source stays intact.
   For an inactive unit, verify a return separately. No image can establish
   a casualty, legal return, distance in inches, scoring or control here.
5. At the **next** step, open the same panel. Select another screenshot
   or show the next time from the retained video. A similar image patch
   may suggest a unit and mark. Expand **Compare with the previous frame**
   to check both observations. A similar squad can replace the original
   between frames. Choose a different unit or mark manually if needed.
   Check the orientation and outline again. A possible match carries over
   the previous board. Changing the edges discards the suggested mark.
   If there is no match and the camera framing is identical, you can
   **Reuse previous edges** and mark the unit by hand. **Leave unchanged**
   discards the proposal.

### Scan a video for possible moves

In Study, choose a local video and **Show this frame** at a clear,
straight overhead view. If the picture includes score panels, use **Mark
board edges** first. No unit mark is needed for a scan.

1. Open **Scan for movement**, choose 4 seconds to 10 minutes and check
   the overhead view and outline. Use seconds or MM:SS on the video's own
   clock. Keep the whole interval within what was known at this step.
   A readable action time limits the latest frame. With no timestamp
   you must establish the cutoff yourself.
2. Choose **Scan video**. Pip checks one sample per second locally.
   Cancel to discard work in progress. A camera change can split the
   interval, and the scanner may miss small moves or group placements.
3. Compare the two rings. **Dismiss** a hand, dice or an irrelevant pair.
   Several placements can belong to one action. **Use before frame** or
   **Use after frame** opens just that time in the usual editor. Verify
   it belongs to this step, then select the numbered squad and mark it
   yourself. No position is approved by choosing a time.

The queue stays in the open review. Changing the source, editing the
board, leaving the step or accepting a correction can clear it. A quiet
interval does not prove that every unit stayed put. If you already know
the move, the shorter hand-marked comparison below can be more useful.

Without a game record, open [the standalone scanner](../tools/movement_scan.html)
with the adjacent web scripts available. Choose a reference, tap opposite
corners of the tabletop and scan. **Export times** saves only the remaining
pairs of clip offsets to a private JSON file. This separate tool has no
replay cutoff or access to map corrections.

### When a hand obscures a move

In Study, keep the original video selected. If the next step shows the
same overhead board 1.5–15 seconds later and the two views yield no
match, select the same active squad, confirm orientation and reuse the
edges for an inset. Choose **Check between frames**. This optional
experiment samples only the gap ending at the frame you already selected.
For longer gaps use a closer pair of observations or mark the unit by hand.

Tap an intermediate view to enlarge it. Check the actual squad and final
placement before accepting. Players can put models aside during a move.
A cluster of similar bases can belong to another unit. If uncertain, mark
the unit yourself or leave the map unchanged. A manual mark, time change,
rewind or replacement clip discards a pending result. The next reference
always needs a hand mark.

The ordinary comparison uses a hand-marked sample and one subsequent frame.
Accepted machine hints never become automatic references. Undo, changing
the source, rewinding, leaving Study or **Forget local frames** can clear
the comparison. Returning to the saved map needs no media. To compare again,
reselect the files. The replay stores the estimate, requested video offset
when applicable and a SHA-256 digest of the decoded preview pixels. Unit
details show the first 12 characters. The backup retains the full digest.
A different browser may decode the same media differently.

No media is sent to an assistant or saved with the game. Use a browser
with Web Crypto on HTTPS, localhost or a supported local file. Still files
are limited to 16 MiB and videos to 512 MiB. The comparison uses reduced
images. The [evaluation guide](FRAME_EVALUATION.md) explains the limits and
the separate, private export of labelled image pairs for testing.

### When two squads look alike or the camera cuts away

1. Mark the numbered squad by hand on a full overhead view. If another
   squad looks similar, choose **Mark other squad** and tap its centre.
   The blue square is a comparison point only. Leave it out if the two
   marks are too close to separate. Approve the first estimate.
2. Keep that video open. At the next step show a frame 1.5–90 seconds
   later with the same fixed overhead view. Select the original squad
   number, confirm orientation and reuse the board edges where applicable.
   A repeated name or second mark disables the ordinary automatic hint.
3. Choose **Check squad identity**. This replaces any earlier suggestion.
   Inspect the sampled views before and after the cut. A hint requires
   the same board and stable marks on both sides of a single interruption.
   When a squad moves during an uninterrupted shot, the check can also
   suggest a placement if the other marked squad stays put.
4. Verify the squad number separately before accepting. Identical models
   can trade places out of sight and a cut can fall between samples.
   If the check fails, identify the squad manually or leave the map
   unchanged. Moving the mark or changing the time clears the suggestion.

This check estimates a board third. It never moves the comparison squad,
establishes objective control or decides which models survived.

## Decision practice

Start directly from Games or stop in Study before an action. The phase menu
groups consecutive events in source order. Turn ownership is displayed only
where supplied. Autoplay is opt-in and pauses at decision stops. Use the
previous/next stops and before/after controls, or bookmark the next action.
An action by an identified side and unit is a candidate decision, excluding
end-of-turn and scoring summaries. This is a navigation aid, not a tactical
ranking. When no such action exists, every recorded event is available.

In Decision practice the archive and study controls leave the active view.
Pick a unit or name your action, state how it scores, anticipate the reply
and give a fallback. Commit before revealing. Optional critique uses a frozen
allowlist excluding source excerpts, later facts and record identifiers.
Compare the recorded action with your reasoning and save one tabletop cue.
The session works without an assistant. The Ledger separates attempts,
previously seen positions and retries, including after a source revision.
Use the Today backup for attempts and bookmarks. Neither a successful result
nor agreement with the player proves a move was optimal.

### Take a lesson to the table

1. After revealing the action, save one cue you could act on during a game.
   For example, before moving a unit off an objective, name who takes over.
   Choose **Take to next game**, then **Open Today**. Each system has its
   own pending cue. Replacing one leaves its original lesson in history.
2. In **Next game**, add the cue to your existing plan or save a new game.
   You can also select an older lesson here. Check your active army if a
   saved list is missing. The game goal and the replay cue are separate.
3. In **After a game**, mark the cue **Used**, **Missed** or **No chance**
   and optionally write what happened. Leave it **Unrated** if unsure.
   Choose **Save result**. Winning, meeting the goal and completing a drill
   never mark a cue as used.
4. **Retry this decision** reopens the original map immediately before
   the action, with an empty plan. If the game or correction is missing,
   restore that replay backup in Games. A Today backup alone preserves
   the report, but cannot reconstruct the board.

When you report a miss on a lesson with a skill to revisit, Today can
suggest another exercise for that skill. For example, a counterplay cue
uses the 40K counterplay exercises or the AoS priority exercises. A later
successful exercise retires that suggestion and leaves the report intact.
These are personal observations. The counts cannot establish improvement.

## Trying an alternative at a decision

Open **Games → Decision practice → Try an alternative**. In Study, pause at
the last action you want to see and choose **Decision stops and playback →
Try an alternative**. The worksheet opens immediately before the next action.
Select an acting unit and choose one order. You can hold, move, change the
target, or choose which unit activates next. Add an objective, resource,
expected reply or assumption if it matters to your decision.

For a move, enter a region, or tap the grid or type X and Y when measured
board dimensions are available. The starting and proposed markers have
distinct labels. The preview uses the information available at the pause.
Distances use marker centres and the other units’ last observed positions.
Their paths, bases, threat ranges and scoring eligibility still need checking.
The VTT can supply simulated command-point balances at particular steps.

Choose **Save alternative** to keep several possibilities at the same decision.
**Commit this alternative** records the choice in practice history. Choose
**Reveal the action** to compare your order with the recorded action and save
a lesson. The comparison identifies the proposed input, the starting position
and what the record actually showed one action later. A hypothetical move
does not award points, transfer control, spend resources or roll combat dice.

**Reset changes** restores the selected plan, or the starting worksheet for a
new alternative. From the Games menu, **Saved alternatives** reopens the exact
source, extraction, reviewed map and pre-action cutoff. Branches are personal
coaching data and travel in the **Today** coaching-history backup. To move a
device-only replay or a reviewed map, bring its replay backup as well.

## Practise a decision on a replay

Open **Guided practice** to stop at up to three useful positions. Each
question says what Pip can see at that point. A region supports a discussion
about roles or timing. Only a supported VTT frame supplies measured models.
Commit your plan before revealing the next action. Skip any pause or open
Study if the replay has no useful stops. The review separates the original
position, your decision and the later observations. Select one cue for
**Today**. Use the matching review in Games to retry on the original map.

### Compare movement and risk

1. Export for Pip from the VTT spectator, or choose **Pip v2 · movement
   facts** for per-frame allowances and terrain types. Restore the file in
   Games and open Study. Select a living unit, **Inspect models**, then
   **Plan a move**. Group-only replays retain the alternative order worksheet.
2. Pick the marker and visible enemy. Confirm the recorded or hypothetical
   allowance. Tap the board or choose a direction, distance and optional
   halfway bend. Add a second route or one straight enemy reply if useful.
   Select Hold, A or B and commit. The board rounds taps to the nearest
   45-degree direction and 1–12 whole inches.
3. Compare travel, remaining budget, surviving bases in range, closest pair
   and nominal 2D6 charge distance. The same translated formation supplies
   every measurement. A blocked route has no invented endpoint. Unsupported
   measurements are withheld independently. A response is tested against
   each resulting position, including newly occupied space. Recheck
   eligibility, abilities, modifiers, vertical movement, special terrain,
   charges and combat at the table. The response is a single player choice.
   When more units are visible, expand **Check other charge distances**.
   Numbered enemies stay in place while you compare Hold, A and B.
   With a reply, check its reach to each numbered friendly unit too.
   Each gap uses the closest living bases. The two badge numbers identify
   your model and the enemy model within those units. Count each roll
   separately. A blocked move has no endpoint to measure.
4. **Test a scoring check** opens an optional five-marker practice example.
   40K uses Inescapable Dominion and its supported primary windows and caps.
   AoS uses Into the Fire turn scoring and its own assignment and tie rules.
   Supply the check, current status, effective value per contributing base,
   other friendly and enemy totals, other holdings and any required history.
   Set a common contribution, then change individual models, exclude
   them or mark them unknown. Check which contributors could change
   control or VP. Other holdings stay fixed across your plans. When the
   revealed turn matches a supported window, you can use its timing.
   The exercise excludes tactics and final bonuses. Clear the assumptions
   to see which results the source geometry alone justifies.
5. **Save comparison** keeps the inputs in your coaching record. Reopen it
   in Games to choose again before seeing results. A matching commitment
   also shows the prior fallback and scoring assumptions. Changing a
   route or budget starts a fresh test. Matching saved routes can
   also fill B. Explicitly revealing the recorded action marks it as seen.
   A different acting unit is identified without assigning its action to
   your unit. A pending guess keeps that action hidden.

**Two units** compares two friendly moves in either order. Each second
route sees the first unit's resulting position. Check the selected window
against 40K first player or the two declared AoS round orders. No priority
roll or resource spend is generated. Deployment remains a discussion of
setup constraints. Look for the first difference between orders and
check whether a change in route would alter it. **Save sequence** keeps
the inputs. Use **Saved sequences** in Games for a fresh choice at that
exact action. If Games reports missing boards after a history import,
restore the matching replay and map backups to retry.

### Carry a lesson into another game

Open **Army practice** for Necrons or Orks in 40K and Orruk Warclans or
Soulblight Gravelords in AoS. The four decisions per army include a changed
fact on a familiar board. The sketches show relationships and supply no
measurement scale. Only facts printed on the exercise apply. Read the cue
and fallback after committing. Use the challenge option if an exercise is
ambiguous. A relevant miss can suggest a different position or an explicitly
labelled retry. Take a cue into Today and record whether you used it, missed
it, had no opportunity or left it unrated. No AI service is needed.

After committing, change one assumption to see whether the reasoning
still holds. **Open guided replay** appears when a usable replay has your
army on exactly one side and a pause in the exercise's own skill. The
prompt stays with that army and skill, even if it deployed second. When
no replay has a pause in that skill, the exercise says so instead of
opening one for a different skill (fixed 2026-12-16). AoS replays with
recorded turns offer a Priority pause after both turns of a round, and
replays without command points offer a Timing pause from the phase order.
A position you have already answered is offered again only when no
unseen one exists, labelled as previously seen. Follow-up exercises include timing and replacement roles
for all four armies. Expand the progress summary in Today or Ledger to
compare first attempts, changed facts, retries and tabletop reports. Only
Used and Missed count as opportunities to use a cue.
