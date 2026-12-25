import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { inventory, model, runBatch, sarvam, spokenSpellings, voice } from "./sound-tools.ts";

const params = { model: "saaras:v4", language_code: "kn-IN", mode: "verbatim" } as const;
const folder = "checks/results/word-transcripts";
mkdirSync(folder, { recursive: true });
const clips = inventory().map((word) => {
  const data = readFileSync("public/sounds/" + word.file);
  const hash = createHash("sha256").update(JSON.stringify(params)).update(data).digest("hex");
  return { ...word, data, cache: folder + "/" + hash + ".json" };
});

// A repeated recording with the same recognition settings needs only one call.
const unique = [...new Map(clips.map((clip) => [clip.cache, clip])).values()];
const pending = unique.filter(({ cache }) => !existsSync(cache));
console.log(clips.length + " words, " + pending.length + " new transcriptions, " +
  (unique.length - pending.length) + " cached.");
if (pending.length) {
  const client = sarvam();
  await runBatch(pending, async ({ data, file, cache }) => {
    const response = await client.speechToText.transcribe({ ...params, file: { data, filename: file } });
    if (typeof response.transcript !== "string") throw new Error("Missing transcript");
    writeFileSync(cache + ".tmp", JSON.stringify({ params, response }, null, 2));
    renameSync(cache + ".tmp", cache);
  });
}

function compact(text: string) {
  return text.replace(/[\s\p{P}]/gu, "");
}

function cell(text: string) {
  return text.replaceAll("|", "\\|").replace(/\r?\n/g, "<br>");
}

const rows: string[] = [];
for (const { native, roman, file, cache } of clips) {
  const { response } = JSON.parse(readFileSync(cache, "utf8"));
  const heard: string = response.transcript;
  if (compact(native) !== compact(heard)) {
    rows.push(`| ${cell(native)} | ${cell(roman)} | ${cell(heard) || "*(empty)*"} | [MP3](../public/sounds/${file}) |`);
  }
}

const exact = clips.length - rows.length;
const report = `# Kannada word recordings

Bulbul (\`${model}\`) read each word in Kannada (\`kn-IN\`) at normal pace with the voice \`${voice}\`. Saaras (\`${params.model}\`) transcribed each MP3 in \`${params.mode}\` mode.

For two words we gave Bulbul a different spelling to guide its pronunciation. The printed spellings remain in the book and are used for comparison.

${Array.from(spokenSpellings, ([printed, spoken]) => `- Printed ${printed}, spoken from ${spoken}`).join("\n")}

**${exact} of ${clips.length} words matched** after removing spaces and punctuation from both sides. The remaining ${rows.length} recordings need a listener. A difference can come from either speech generation or recognition.

| Word | English spelling | What Saaras heard | Audio |
| --- | --- | --- | --- |
${rows.join("\n")}
`;
writeFileSync("checks/SOUNDS.md", report);
console.log(exact + "/" + clips.length + " matched. " + rows.length + " for listening review in checks/SOUNDS.md.");
console.log(rows.slice(0, 20).join("\n"));
