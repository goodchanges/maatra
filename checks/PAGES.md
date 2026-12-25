# Reading a printed page

We used 7 saved answers from Sarvam Document AI (`sarvam-vision-v1`). A computer made the rough photos from scans and rendered text. **No real phone photo has been tested yet.**

## How closely did the text match?

For the 2 cases with a printed reference, we counted the longest sequence of identical Kannada syllables in the same order in both texts. Each occurrence counts at most once. This permits gaps and ignores extra text, so it cannot measure how much text the model added.

| Case | Printed syllables found in order |
| --- | ---: |
| poem page, rough photo | 172 of 173 |
| modern font, rough photo | 373 of 379 |

## What would a reader see?

We removed image descriptions, put the remaining blocks in reading order and counted whole Kannada syllables. The percentages use the two sets of known shapes in the [saved cases](page-cases.json). The last column gives the additional shapes needed for 80% coverage from each starting set. These figures describe the printed text. They do not measure a reader's comprehension.

| Case | Syllables | 9 shapes | 20 shapes | More to 80% (from 9 / 20) |
| --- | ---: | ---: | ---: | ---: |
| printed page, 1924, scan | 400 | 22% | 49% | 19 / 10 |
| printed page, 1924, rough photo | 400 | 22% | 50% | 19 / 10 |
| poem page, rough photo | 305 | 20% | 67% | 15 / 5 |
| modern font, rough photo | 377 | 22% | 50% | 19 / 9 |
| station sign | 5 | 100% | 100% | 0 / 0 |
| English only | 0 | No Kannada found | — | — |
| no text at all | 0 | No Kannada found | — | — |

Run `npm run check:pages` to regenerate this report offline. It makes no Sarvam requests.
