# Maatra

A book reader for people who speak Kannada but can't read it.

[Open Maatra](https://maatra-wheat.vercel.app) · [Watch the 96-second demo](https://youtu.be/8sbwLxjuDoQ)

![Kannada letters replace English letters in the name Raja as the story unfolds.](docs/letters.gif)

## What happens

A book starts in English letters. Kannada letters take over one at a time, always inside a word you already know by ear. By the end, you get a whole page with no English letters.

We built Maatra for the **Read More Books** track of the Sarvam Year-End Hackathon.

## Try it in this order

If you already read Kannada, [try the two-minute proof in Malayalam](https://maatra-wheat.vercel.app/malayalam).

1. **The two-minute proof.** Meet nine letters. Then read four real place names on station boards.
2. **The snake song.** Read the poem. Tap any word to hear it.
3. **A page with no English letters.** Read the lines aloud. Words the app hears turn yellow.
4. **Koti Chennaya.** Read the opening of the story. Retell each part aloud or type it. Go back to the page for an event you missed.
5. **Your own page.** From Books, choose a photo of a printed Kannada page or try the 1924 scan. Come back as you learn more letters to see more of the page in Kannada.

You can read the proof and both books without a login or microphone.

<p>
  <img src="docs/review/360-board.png" width="31%" alt="A station board asks you to read a place name in Kannada.">
  <img src="docs/review/360-poem-1.png" width="31%" alt="The first verse of The snake song mixes Kannada and English letters.">
  <img src="docs/review/360-aloud-some.png" width="31%" alt="Two words in the current line are yellow. The middle word is ready to tap and hear.">
</p>

## How it decides which letter comes next

A *shape* can be a consonant, a vowel sign or a group of joined consonants. A syllable appears in Kannada only when you've met all its shapes. Otherwise the whole syllable stays in English letters.

Maatra [looks for shapes](lib/letters.ts) that complete several syllables here and help with the next few pages.

`npm run coverage` ranks shapes across the full *Koti Chennaya* text, including the preface. With **12 shapes**, Maatra can show **43.23%** of its syllables in Kannada. With **30 shapes**, it can show **82.50%**. Each occurrence counts.

## What each Sarvam product does

| Product and model | Job | Code |
| --- | --- | --- |
| Saaras `saaras:v4` | Turns a spoken retelling or a line read aloud into text. Maatra matches the text to the printed words. | [Retelling](app/api/retell/route.ts) · [Reading aloud](app/api/aloud/route.ts) |
| Prism `sarvam-prism` | Decides which story events a retelling mentions. | [Retelling](app/api/retell/route.ts) |
| Bulbul `bulbul:v4-flash` | Records the voice behind every word you can tap. | [Build word recordings](scripts/build-sounds.ts) |
| Document AI `sarvam-vision-v1` | Reads a page photo. Maatra uses the printed text to show what you can already read. | [Page photos](app/api/page/route.ts) |

We first planned to use Prism to choose where letters appear, but [our check failed](checks/RESULTS.md), so we don't.

## What we checked, and what we haven't

An AI wrote the test retellings. Bulbul supplied the voices.

- [Retelling](checks/RETELLING.md) — Prism got 203 of 208 decisions right across 49 retellings. It missed 5 events and credited none in error.
- [Reading aloud](checks/ALOUD.md) — All 290 word decisions matched across 87 recordings. We wrote the rule after seeing 63 and made 24 more afterwards.
- [Word recordings](checks/SOUNDS.md) — 333 of 410 transcriptions matched the printed words after removing spaces and punctuation. The other 77 need a listener.
- [Page photos](checks/PAGES.md) — Document AI found 172 of 173 printed syllables in order on the poem page and 373 of 379 on the modern-font page. A computer made the rough photos from scans and rendered text. Extra text in the answer does not lower these counts.

**Still open**

- Only one person's first try is recorded so far. The builder read 2 of the 4 signs on 26 December. We then added a practice scene before the signs, and we haven't measured whether it helps.
- No real reader's voice is in these results.
- No fluent Kannada reader has checked the texts yet.
- No fluent Malayalam reader has checked the Malayalam proof yet.
- We haven't tested a real phone photo yet.

## Run it yourself

1. Install Git and Node.js with npm. We tested Node.js 25.2.1 and npm 11.6.2.
2. In an empty folder, run `git clone https://github.com/goodchanges/maatra.git .`
3. Run `npm ci`.
4. Copy the settings file.
   - PowerShell — `Copy-Item .env.example .env.local`
   - macOS or Linux — `cp .env.example .env.local`
5. For live checks, set `SARVAM_API_KEY` in `.env.local`. Leave it empty to try the app without a key.
6. Run `npm run dev` and open [http://localhost:3000](http://localhost:3000).

Reading, word playback and reopening a saved page work without a key. Checking spoken lines or retellings and reading a new photo need a key and can spend Sarvam credits. This includes typed retellings and the 1924 sample.

| Command | Purpose | Can spend Sarvam credits? |
| --- | --- | --- |
| `npm test` | Run unit tests | No |
| `npm run lint` and `npm run typecheck` | Check the code | No |
| `npm run build` | Build the app | No |
| `npx playwright install chromium` | Install the browser once | No |
| `npm run test:e2e` | Build and run browser tests with stand-in responses | No |
| `npm run coverage` | Count readable syllables | No |
| `npm run check:aloud` | Check saved transcripts | No |
| `npm run check:pages` | Compare saved Document AI answers with printed text | No |
| `npm run build:sounds` and `npm run check:sounds` | Make and transcribe word recordings | Yes, for uncached requests |
| `npm run check:retelling` and `npm run check:sarvam` | Run the Sarvam checks | Yes, for uncached requests |

## Privacy

Your progress stays in your browser. **Forget my letters** on the bookshelf clears your progress and your saved page.

Your browser resizes the photo and removes its location metadata before sending it to Sarvam Document AI. Maatra saves only the page text in your browser. **Remove this page** clears that text.

Sarvam's [retention policy](https://docs.sarvam.ai/doc-ai/resources/data-retention) says it keeps uploads and results for **45 days by default**. Its [Parse guide](https://docs.sarvam.ai/doc-ai/parse/response-format) mentions 8 days. The app uses the longer period in its notice.

Maatra sends recordings to Sarvam for transcription. Prism receives typed or transcribed retellings. Maatra doesn't save your recordings or retelling text. The server keeps request times and IP addresses in memory to limit checks.

## The books

Panje Mangesh Rao (1874–1937) wrote *The snake song* and this telling of *Koti Chennaya*. The texts come from Kannada Wikisource under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [sources and corrections](content/source/SOURCES.md).
