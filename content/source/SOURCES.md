# ಕೋಟಿ ಚೆನ್ನಯ (Koti Chennaya)

- **Author** Panje Mangesh Rao (1874–1937)
- **Edition** 1924
- **Source** [Kannada Wikisource](https://kn.wikisource.org/wiki/ಕೋಟಿ_ಚೆನ್ನಯ), [revision 236040](https://kn.wikisource.org/w/index.php?oldid=236040), transcribed by Wikisource contributors
- **Fetched** 25 December 2026 IST and UTC
- **Text licence shown in the page footer** [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/)

Run `npm run fetch-text` with Node.js 22.18+ to refresh `koti-chennaya.txt` through the MediaWiki parse API. Check the revision, date and licence again when refreshing.

The [sample page](../../public/sample-page.jpg) is printed page 1 of the 1924 edition. It comes from the [Kannada Wikisource scan](https://kn.wikisource.org/wiki/ಪುಟ:ಕೋಟಿ_ಚೆನ್ನಯ-ಪಂಜೆ_ಮಂಗೇಶರಾವ್.pdf/೧೦). Maatra sends this image to Document AI when a reader chooses **Try a page from 1924**.

The plain text includes the title page, preface and story. The importer removes site navigation, edit controls, page markers and three standalone print signatures. It normalizes whitespace and Unicode (NFC).

## Changes to the transcription

Before the scan comparison, Maatra corrected eight places in Wikisource revision 236040 on 25 December 2026.

- In six words, we replaced Kannada digit zero (U+0CE6) with anusvara (U+0C82). The zero followed a Kannada letter or mark and was not followed by another Kannada digit.
- We changed ಮಿಾಸೆ to ಮೀಸೆ once, replacing U+0CBF U+0CBE with U+0CC0.
- We changed ಕೆೇಮರ to ಕೇಮರ once, replacing U+0CC6 U+0CC7 with U+0CC7.

The source file retains Kannada numerals such as ೧೯೦೪ and ೫೦೦. The reader displays them as 1904 and 500.

# ಹಾವಿನ ಹಾಡು (The snake song)

- **Author** Panje Mangesh Rao (1874–1937)
- **Source** [ಪುಟ:ಕನ್ನಡದ ಬಾವುಟ.djvu/೧೩೯](https://kn.wikisource.org/wiki/ಪುಟ:ಕನ್ನಡದ_ಬಾವುಟ.djvu/೧೩೯), [revision 260721](https://kn.wikisource.org/w/index.php?oldid=260721), transcribed by Kannada Wikisource contributors
- **Fetched** 25 December 2026 UTC
- **Licence** [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/)

Maatra extracted the four verses under the heading `೨೨. ಹಾವಿನ ಹಾಡು`. We removed the markup and indentation and kept the original line breaks. The book builder then applies the two poem corrections listed below.

# Comparison with the printed books

On 25 December 2026, with AI help, we compared the opening of *Koti Chennaya* and the poem with scans of the printed books. We corrected [28 places](corrections.json), 26 in the story and two in the poem.

- *Koti Chennaya* opens on printed pages [1](https://kn.wikisource.org/wiki/ಪುಟ:ಕೋಟಿ_ಚೆನ್ನಯ-ಪಂಜೆ_ಮಂಗೇಶರಾವ್.pdf/೧೦), [2](https://kn.wikisource.org/wiki/ಪುಟ:ಕೋಟಿ_ಚೆನ್ನಯ-ಪಂಜೆ_ಮಂಗೇಶರಾವ್.pdf/೧೧), [3](https://kn.wikisource.org/wiki/ಪುಟ:ಕೋಟಿ_ಚೆನ್ನಯ-ಪಂಜೆ_ಮಂಗೇಶರಾವ್.pdf/೧೨) and [4](https://kn.wikisource.org/wiki/ಪುಟ:ಕೋಟಿ_ಚೆನ್ನಯ-ಪಂಜೆ_ಮಂಗೇಶರಾವ್.pdf/೧೩).
- *The snake song* appears on [printed page 108](https://kn.wikisource.org/wiki/ಪುಟ:ಕನ್ನಡದ_ಬಾವುಟ.djvu/೧೩೯).

We kept the transcription’s paragraph breaks and its spaces between whole words. On printed page 2, the word `ಒಳ್ಳೆಯದು` is unclear in the scan, so we left it as transcribed. The rest of *Koti Chennaya* has not been compared with the scans.

# Reader texts

Run `npm run build:books` to rebuild both extracts in `content/books/`. The script fetches the pinned poem revision and takes the opening of the story from the local `koti-chennaya.txt`. The excerpt ends in the tenth paragraph at the first `ಎಂಬವನು ಒಬ್ಬನಾಗಿದ್ದನು.` and contains 479 words. A standalone hyphen remains in the source text and is excluded from the word count.

A fluent Kannada reader has not yet checked either extract for Maatra.

# Malayalam proof

The four boards in the [Malayalam proof](../proof.ml.json) use the Malayalam names from Wikidata and Malayalam Wikipedia.

- [Vijayanagara](https://www.wikidata.org/wiki/Q1611788) — വിജയനഗര
- [Rajagiri](https://www.wikidata.org/wiki/Q101139393) — രാജഗിരി
- [Java](https://www.wikidata.org/wiki/Q3757) — ജാവ (the board omits the island qualifier)
- [Miami](https://ml.wikipedia.org/wiki/മയാമി) — മയാമി
