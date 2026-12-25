# Retelling the opening of Koti Chennaya

**203 of 208 decisions right, 5 events missed, 0 credited wrongly.**

These retellings were written by an AI for testing. They are not from real readers.

We sent each of the [49 cases](retelling-cases.json) to Sarvam Prism (`sarvam-prism`) with the same questions as the reader. Each event in its part counted as one decision. A probability of 0.5 or higher counted as mentioned. This checks text matching only. It does not measure speech recognition or how much readers remember.

## Wrong decisions

Case numbers start at 1 and follow the order in the JSON file.

| Case | Part | ID | Event | Error | Probability |
| ---: | ---: | --- | --- | --- | ---: |
| 13 | 3 | begged | The Ballala begged her to save his life. | Missed | 0.22927626967430115 |
| 22 | 2 | thin | He could not sleep or eat. | Missed | 0.053215816617012024 |
| 25 | 2 | thin | He could not sleep or eat. | Missed | 0.11149943619966507 |
| 26 | 3 | bedside | She sat down beside his bed. | Missed | 0.06694754958152771 |
| 42 | 3 | begged | The Ballala begged her to save his life. | Missed | 0.08220557868480682 |

Run `npm run check:retelling` to reproduce the report. The script reuses answers in `checks/results/retelling/` for identical requests. Prism reported 15502 input tokens across all cases.
