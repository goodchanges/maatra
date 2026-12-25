# Maatra’s Kannada checks

Generated on 2026-12-25 UTC by `npm run check:sarvam`. The script reuses saved responses for identical requests. The script sends recordings to Sarvam for transcription. Git excludes audio files and raw responses.

## A. Can Prism fill in a missing word?

`sarvam-prism` must rank the expected answer first in at least five of six sentences. In a seventh sentence, both ರಾಜ and ರಾಮ fit. Neither may receive more than 80% probability. Only the whole-word test determines the verdict.

| Options | Correct first choices | Ambiguous sentence (80% limit) | Verdict |
| --- | --- | --- | --- |
| Whole words | 6/6 | ರಾಮ 92.41%, ರಾಜ 4.18% | fail |
| Bare syllables (comparison only) | 2/6 | ಜ 38.67%, ಮ 25.42% | fail |

## B. Does Saaras preserve a changed name?

**Verdict — not decided, needs a real voice.** We tested `saaras:v4` in Kannada (`kn-IN`). The same mode must recognize at least four of five words in order and preserve ರಾಮ without inserting ರಾಜ in the changed line. Scoring ignores spaces and punctuation.

| Source | Mode | Words in order | Kept the changed name | Result |
| --- | --- | --- | --- | --- |
| Real reader | verbatim | — | — | missing clips |
| Real reader | transcribe | — | — | missing clips |
| AI voice | verbatim | 5/5 | yes | pass |
| AI voice | transcribe | 5/5 | yes | pass |

Bulbul generated each word separately. The script added 0.6 seconds of silence between words. We need both real recordings. AI speech alone cannot show how Saaras handles a beginner’s pauses or mistakes.

## C. How clear is the generated speech?

`bulbul:v4-flash` used the Kannada voice `chaitra_kn_narration`. A listener must judge clarity.

| Samples | Speeds | WAV files | Verdict |
| --- | --- | --- | --- |
| Three words and one sentence | 1.0× and 0.8× | 8/8 | Awaiting listening review |

## D. Can Prism identify events in a retelling?

**Verdict — pass (14/15 correct).** We asked `sarvam-prism` five yes/no questions per retelling. A probability of 0.5 or higher counts as mentioned. Passing requires 14 correct decisions out of 15.

| Retelling | Expected events | Detected events | Correct decisions |
| --- | --- | --- | --- |
| 1 | goats, maya, map | goats, maya, map | 5/5 |
| 2 | home, tea | home, tea | 5/5 |
| 3 | none | home | 4/5 |

The event labels cover Rama losing the goats, Maya bringing them back, Raja already being in his town, a goat eating the map, and Rama selling tea.

## Limits

These are small, fixed samples. The three retellings were supplied as text. They do not test speech recognition or demonstrate how much a reader remembers.
