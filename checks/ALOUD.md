# Reading a page aloud

**290 of 290 word decisions were correct across 87 recordings. 0 words lit up wrongly and 0 were missed.**

Bulbul supplied the AI voices for these recordings. No real readers took part, so these results do not show how well the page works for beginners.

We wrote the matching rule after seeing 63 recordings. We made the other 24 afterwards to try repeats, self-corrections, skipped words, stopping halfway and reading another line.

| Recordings | Count | Word decisions | Correct | Lit wrongly | Missed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Seen while writing the rule | 63 | 190 | 190 | 0 | 0 |
| Made afterwards | 24 | 100 | 100 | 0 | 0 |
| All | 87 | 290 | 290 | 0 | 0 |

Run `npm run check:aloud` to regenerate this report. It compares the reader’s word highlighting with the expected words in the [saved Saaras cases](aloud-cases.json). It uses the recorded transcripts and makes no new speech requests.
