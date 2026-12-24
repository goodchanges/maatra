# Maatra: project rules

## What this is

Maatra is a book reader for people who speak Kannada but can't read it. A book starts in English letters. Kannada letters take over one at a time, always inside a word the reader already knows by ear, until no English letters are left.

It is an entry for the Sarvam Year-End Hackathon, track "Read More Books: build something that helps people read more and remember it". Books are the goal and letters are the means. Never describe it as a language course or alphabet app.

Building ends at 12 AM IST on 30 December 2026.

## Words we use

- **Syllable:** one written Kannada unit, such as `ರಾ` or `ಲ್ಲಿ`.
- **Shape:** one thing the reader has to learn: a consonant (`ರ`), a vowel sign (`ಾ`), an independent vowel (`ಊ`), a mark (`ಂ`), or a whole joined cluster (`ಲ್ಲ`).
- **Learned:** a shape the reader has already met.
- **The core rule:** a syllable is shown in Kannada only when every one of its shapes is learned. Otherwise the whole syllable stays in English letters. Never break this rule.

## Stack

- Next.js (App Router), TypeScript in strict mode, npm, hosted on Vercel.
- Vitest for unit tests, Playwright for browser tests.
- Plain CSS with CSS Modules. No Tailwind, no component library.
- No login and no database. Progress lives in `localStorage`.

## How to work

- Do only what the current prompt asks. Don't start later features.
- For logic in `lib/`, write the test first, watch it fail, then write the code.
- Never weaken, skip or delete a test to make it pass. If a test looks wrong, stop and say why.
- Before saying you're done, run `npm test`, `npm run lint`, `npm run typecheck` and `npm run build`, and report the real output of each.
- Commit small, working steps with clear messages. Don't push or deploy unless asked.
- Don't add a dependency without saying why it's needed.

## Honesty

This repo is public and judges will read it.

- Never invent user numbers, test results, quotes or testimonials.
- Never leave a fake or mocked Sarvam call that looks real. If something is a stand-in, label it.
- Don't write or change Kannada text on your own. Use only the text given in prompts or in `content/`.

## Sarvam API

Read https://docs.sarvam.ai/llms.txt before writing any Sarvam code. If these rules and the live docs disagree, follow the docs and tell me.

- Use the official `sarvamai` npm package. Base URL: `https://api.sarvam.ai`.
- Read the key from `SARVAM_API_KEY`. Call Sarvam only from the server or from scripts, never from the browser.
- Never print, log or commit the key. `.env.local` must be in `.gitignore`, and `.env.example` holds the name with no value.
- Always name the model: `saaras:v4`, `bulbul:v4-flash`, `sarvam-105b`, `sarvam-prism`. Don't use `saaras:v3`, `bulbul:v3` or `sarvam-30b`.
- We have 1,000 credits in total. Save results to disk so the same request is never paid for twice.
