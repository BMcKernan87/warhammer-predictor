# Checking frame suggestions

Run from the repository root with Node 22. The first command uses invented
pixels. The second reads an optional private set of selected frame pairs.
Both write an aggregate JSON report to stdout.

```sh
node tools/frame_benchmark.js --synthetic
node tools/frame_benchmark.js --labels data/private/frame-pairs.json
```

By default the evaluator passes two small images and a previously marked
point to `WHGameFrameMatch.match`. An optional second pass checks intervening
frames only when the first comparison found no point. The separate squad
identity option runs `WHGameFrameIdentity.check` on the whole interval,
including cases where a direct comparison would find a point. All modes
use `WHGameFrameReview.region` with the supplied view orientation. Matchers
never receive target labels, scenario tags, army names, future actions or
outcomes. The Study interface has additional checks for the
replay step, timestamp, unit status, duplicate names and changed viewpoint.

## Synthetic results

The [fixture generator](../tests/js/fixtures/frame_pairs.js) builds 11 scenes
per system with opposite left/right orientations. The 22 pairs produced eight
visual matches. Two lacked confirmed orientation, leaving six region hints.
Four matched both the target and region. In both substitution cases the
original unit left and one identical squad appeared elsewhere. Pixel
similarity alone could not distinguish them. **Check the squad even when the
hint looks confident.**

| Check | Result |
| --- | --- |
| Region hints across all cases | 6 of 22 |
| Hints on independently locatable targets | 4 of 10 |
| Correct target and region among hints | 4 of 6 |
| Hints needing rejection | 2 |
| Visible targets needing manual entry | 6 |
| Appropriate abstentions | 10 |

The simple move and hold worked in each system. Changing the background
contrast, turning the camera around or reappearing on a darker area caused
misses. The method withheld regions on cuts, occlusions, simultaneous
duplicates, incomplete views and unknown orientations. The return case tests
appearance only. No status, legal return or tabletop distance follows.

These are regression scenes with intentionally difficult negatives. Their
mix cannot establish real footage accuracy or how much work the tool saves.

## Preparing private pairs

Use only authorized development material. Keep source files, labels,
measurements and case keys outside Git. Exclude reserved blind evaluations.
The tool rejects known reserved video IDs in case names but cannot identify
the origin of pixels. Choose adjacent observations for which a player could
have marked the first frame. Before running the matcher, independently label
the same unit in the second frame or indicate that its location is unsafe to
infer. Include ambiguous cases and camera changes.

Open [the local label tool](../tools/frame_labels.html) from a checkout.
It displays no matcher suggestions during labelling.

1. Choose the earlier and later files separately. For two times from the
   same clip, select it twice. For video, enter seconds and use **Show frame**.
2. Mark the unit on the earlier image. On the later image, select opposite
   corners of a tight rectangle around the same unit or choose **No reliable
   target**. The percentage fields also work with a keyboard.
3. Identify the system, challenge and later camera orientation. Supply the
   map region independently when the target is identifiable. Leave uncertain
   positions unlabelled by choosing **No reliable target**.
   If the same complete overhead board appears inside both broadcast frames,
   open **Board inside a broadcast frame** and enter the four table edges
   as percentages from the image's top left. Verify the dashed outline in
   both previews. The tool clears those edges after adding a pair or replacing
   a preview. Leave the fields blank for a board filling the image. A cropped
   or angled board still requires an unknown viewpoint.
4. Choose at most one interval option before seeing any suggestions.
   Leave both off for ordinary two-frame tests. Each option requires a
   confirmed orientation and two previews from the same video. The browser
   checks both previews against the earlier file and reads up to 29 extra
   frames strictly between them. **Cancel reading** discards the pending pair.

   - **Include frames between these times** tests recovery across a short
     obstruction. Use two times 1.5–15 seconds apart with a fixed overhead
     view throughout. Include cases where the unit stays hidden.
   - **Check squad identity** tests a location hint when similar squads are
     present or the camera cuts away and returns. Choose times 1.5–90 seconds
     apart with the same fixed overhead board and framing at both ends.
     Optionally enter the centre of one similar squad in the earlier image,
     in full-image percentages. Verify the blue square marks the other unit.
     Clear both fields if there is no second reference. A location hint
     cannot rule out an off-camera swap. Choose **No reliable target** when
     the reviewer cannot establish which squad is which.

5. Optionally enter matched measurements under **Paired review**. Choose
   **Add pair**, check the queue and use **Export labels** before closing.
   The queue exists in memory only. The exported JSON contains private
   image pixels. Store it securely.
6. Choose **Finish labelling and evaluate** to lock edits for this session
   and run the same evaluator locally. **Download results without images**
   exports aggregate metrics and case numbers. This report omits file
   names, image data and private case IDs. The original label export remains
   available until you close the tab.

## Private set format

Use a JSON object with `format` set to `pip-frame-pairs`, numeric `version` 1
and a `cases` array of 1–100 rows, up to 32 MiB total. Each row contains the
following fields.

| Field | Value |
| --- | --- |
| `id` | Unique private code of 1–64 letters, digits, hyphens or underscores. |
| `game` | `40k` or `aos`. |
| `challenge` | `move`, `hold`, `contrast`, `camera`, `occlusion`, `duplicate`, `cut`, `return`, `incomplete`, `unoriented` or `substitute`. |
| `previous`, `current` | Each is an object with `width` 240, `height` 60–480, and `rgba`, base64 of the row-major 8-bit RGBA bytes. |
| `between` | Optional array of 2–29 reduced images in time order, excluding both endpoints. All images must have the same dimensions. Use a confirmed orientation. These private pixels count toward the 32 MiB limit. |
| `identity` | Optional. Set to `true` with `between` for the separate squad identity check. Omit for ordinary or short obstruction pairs. |
| `other` | Optional only with `identity: true`. Mark a different unit in the earlier image with `[x,y]` fractions of the full image. Both marks must lie inside the board and at least 10 reduced-image pixels apart. |
| `point` | Prior mark as `[x,y]` fractions of image width and height from the upper left. |
| `board` | Optional `[left,top,right,bottom]` rectangle in full-image fractions. Width and height must each span at least 10% of the image. The earlier mark must be inside and any later target box must overlap the rectangle. Omit to use the full image. |
| `orientation` | `normal` if screen left is map left, `reversed` if screen left is map right. Use `null` for unclear or partial views. |
| `expected` | `{"box":[0.45,0.12,0.51,0.26],"region":"centre"}` for a visible target. Box edges are left, top, right, bottom in normalized image fractions. Region is `left`, `centre` or `right`. Use `null` when a hint must be withheld. |
| `review` | Optional paired observations in the form `{"manual":{"seconds":27,"edits":1},"assisted":{"seconds":33,"edits":2}}`. Values here are examples. |

## Reading the report

The direct matcher uses the same full images and mark with or without a board
rectangle. The rectangle changes where the three map regions begin and end.
A visual match outside it yields no region. Mark and target coordinates
remain relative to the full image. For a comparison, keep all labels fixed
and vary only the board rectangle.

- `coverage` divides region hints by all cases. `labelledCoverage` counts
  hints on locatable targets divided by the number of those targets.
- `accuracy` divides correct hints by all hints. A different unit in the same
  third counts as `wrongTarget`. A hint when abstention was required counts
  as `unsafe`. A zero denominator produces `null`.
- `corrections` counts suggestions needing an edit or rejection and missed
  locations needing manual entry. Every hint still needs human review.
  `caseNumbers` identifies outcomes by one-based input order.
- For short obstruction pairs, `motion.attempts` counts cases where
  the direct matcher found no point and recovery ran. `motion.additionalHints`
  includes correct, wrong-target, wrong-region and unsafe proposals, each
  counted separately. These hints are already included in the overall
  figures. To compare with direct matching, remove only `between` and rerun
  the same cases. A successful recovery still needs visual verification.
- `identity.attempts` counts every selected identity check. `cuts` counts
  intervals where a cut was detected. `hints` counts suggested locations and
  `abstentions` counts cases left unresolved, divided into `missed` and
  `withheld`. An abstention stays unresolved even when the direct match would
  have succeeded. `correct` requires both the independent target box and the
  region to match. Verify squad identity manually. These cases appear once
  in overall totals and are excluded from `motion`. For a direct comparison,
  rerun a copy of the same cases after removing `identity`, `other` and
  `between`. Downloaded results omit marks, intermediate pixels and times
  of cuts.
- `measuredBurden` totals paired observations only. Use the same transcript,
  cutoff and acceptance criteria with and without assistance. Include frame
  selection and verification time. Count actual manual entries, corrections
  and rejections. Counterbalance order across reviewers and check the final
  annotations against independent labels. Missing measurements remain absent.

Before broader use, evaluate a representative authorized set for both
systems. Check the error cases separately and compare paired workload with
transcript enrichment plus manual correction. A synthetic run or a lower
edit count alone cannot demonstrate a net benefit.
