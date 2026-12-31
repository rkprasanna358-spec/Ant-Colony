# Rootbound - Ant Colony

## Level 1 playthrough verification

Tested locally in the browser at a 1280 x 900 viewport. The canvas uses 960 x 540 logical coordinates.

| Check | Input | Observed result |
| --- | --- | --- |
| Fresh load and first hint | Load `index.html` | Hint visible; progress 0 / 3 roles; food, construction, and defense counts are 0; Start is disabled; timer shows 00:00. |
| Incorrect action / near miss | Click logical canvas position (218, 261), just outside the forage sprite bounds | No worker assigned; progress stays 0 / 3 and the hint remains visible. |
| Keyboard restart | Press `R` | Counts, progress, timer, and work-object states return to the opening values; first hint returns. |
| Retry button restart | Press `1`, then click Retry | Same clean opening values as the keyboard restart. |
| Winning sequence | Click the logical centers of the forage patch (178, 261), nest entrance (480, 251), and lookout (810, 260) | Counts become 1 / 1 / 1; progress reaches 3 / 3; first hint disappears; Start becomes enabled; Level 1 reports that each role has a worker. |
| Completion freeze | Wait 1.1 seconds after success | Timer remains at 00:00 for this quick run. |

No browser console errors were observed. Level 1 is untimed; Retry and `R` provide voluntary restart.

## Level 2 hazard challenge

Level 2 has a separate setup with 12 workers, live food and nest-stock readouts, and three 12-second hazard waves. The arena draws three colored attack routes: Berry skimmers threaten food, Tunnel gnawers pressure the nest, and a Lookout swarm approaches the entrance. Each hazard wave is a round. Level 2's separate constraint allows each worker at most three task assignments in a round, then resets the limit for the next wave. Click an ant to select it, then use the existing pointer or `1`, `2`, and `3` task actions; an over-limit action is rejected and asks the player to choose another worker. Level 1 remains unchanged. Retry or `R` resets the current level.

| Check | Input | Observed result |
| --- | --- | --- |
| Next-level transition | Complete Level 1 with the three target clicks above, then click Next | Level 2 opens with 0 / 3 waves, zero assigned workers, Start disabled, and the three hazard routes/steps visible. |
| Transient-state reset | Assign one worker to each crew, then press `R` | Level 2 remains selected; all counts and wave progress return to zero, timer resets to 00:00, and Start is disabled. |
| Per-worker limit / changed tactic | Click the idle ant at logical canvas (432, 455); press `1`, `2`, `3`, then `1` | Ant 1 reaches 3 / 3 assignments and remains on defense; the fourth assignment is rejected with a prompt to choose another ant; task counts stay 0 / 0 / 1. Select the next idle ant at (432, 455) and press `1`: counts become 1 / 0 / 1, with each ant counted once. |
| Round reset | With one ant on each crew, start Level 2; move selected Ant 3 from construction to defense, then wait for the first wave | Wave progress becomes 1 / 3 and Ant 3's counter resets to 0 / 3; assigning it to construction in the next round succeeds and shows 1 / 3. |
| Level 2 win | Assign four workers per crew with `1` x4, `2` x4, `3` x4; click Start and wait for the three waves | Progress reaches 3 / 3 waves; the success reason appears; all three crews remain at four workers; Start is disabled and the timer freezes. |

The Level 2 playthrough completed without browser console errors. A fresh page load at 1280 x 900 and 360 x 900 still opens Level 1 with its original 12 unassigned workers, 0 / 3 role progress, first hint visible, and Next hidden.
