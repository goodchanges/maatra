import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { inventory, runBatch, sarvam, speech } from "./sound-tools.ts";

// Check each Layer III frame, including the final frame, before publishing.
// Bulbul may prefix the bitstream with an ID3v2 metadata tag.
function completeMP3(data: Buffer) {
  let offset = 0;
  if (data.toString("ascii", 0, 3) === "ID3") {
    offset = 10 + data.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0);
  }
  let frames = 0;
  while (offset + 4 <= data.length) {
    const header = data.readUInt32BE(offset);
    const version = (header >> 19) & 3;
    if ((header >>> 21) !== 0x7ff || version === 1 || ((header >> 17) & 3) !== 1) return false;
    const rates = version === 3
      ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
      : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    const rate = rates[(header >> 12) & 15];
    const frequency = [44100, 48000, 32000][(header >> 10) & 3] / [4, 0, 2, 1][version];
    if (!rate || !frequency) return false;
    const padding = (header >> 9) & 1;
    offset += Math.floor((version === 3 ? 144000 : 72000) * rate / frequency) + padding;
    frames++;
  }
  return frames > 1 && offset === data.length;
}

const folder = "public/sounds/";
const words = inventory();
const missing = words.filter(({ file }) => !existsSync(folder + file) || !completeMP3(readFileSync(folder + file)));
const count = missing.reduce((sum, word) => sum + [...word.native].length, 0);
console.log(words.length + " words in both books. " + missing.length + " new words, " + count +
  " characters, estimated " + (count * 2 / 1000).toFixed(3) + " credits.");
if (count > 4000) throw new Error("More than 4,000 new characters. Stopping before any Sarvam calls.");

mkdirSync(folder, { recursive: true });
if (missing.length) {
  const client = sarvam();
  mkdirSync("checks/results/bulbul-words", { recursive: true });
  await runBatch(missing, async ({ native, file }) => {
    const cache = "checks/results/bulbul-words/" + file + ".json";
    const cached = existsSync(cache);
    const result = cached ? JSON.parse(readFileSync(cache, "utf8")) :
      await client.textToSpeech.convert({ ...speech, text: native });
    const data = Buffer.from(result.audios?.[0] ?? "", "base64");
    if (!completeMP3(data)) throw new Error("Bulbul returned an invalid or incomplete MP3");
    if (!cached) writeFileSync(cache, JSON.stringify(result));
    const temp = folder + file + ".tmp";
    try {
      writeFileSync(temp, data);
      renameSync(temp, folder + file);
    } finally {
      rmSync(temp, { force: true });
    }
  });
}
const manifest = Object.fromEntries(words.map(({ native, file }) => [native, file]));
writeFileSync(folder + "manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log("Saved public/sounds/manifest.json");
