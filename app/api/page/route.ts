import { tokenize } from "../../../lib/akshara";
import { pageText, type PageBlock } from "../../../lib/page";
import { syllables } from "../../../lib/pages";
import { reply, unavailable, uploadRoute } from "../upload";

export const maxDuration = 30;
const timeoutSeconds = 25;
const maxBytes = 2_000_000;

function validBlock(block: Partial<PageBlock>): block is PageBlock {
  return typeof block?.text === "string" && typeof block.layout_tag === "string" &&
    Number.isSafeInteger(block.reading_order);
}

const finished = (status: string) => status === "completed" || status === "partially_completed";

export const POST = uploadRoute<File>({
  maxBytes,
  timeoutSeconds,
  fieldCount: 1,
  perHour: 6,
  perDay: 60,

  async parse(form) {
    const photo = form.get("photo");
    if (!photo || typeof photo === "string" || !photo.size) return unavailable(400);
    if (photo.size > maxBytes) return unavailable(413);
    const bytes = new Uint8Array(await photo.slice(0, 3).arrayBuffer());
    if (photo.type !== "image/jpeg" || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return unavailable(415);
    }
    return new File([photo], "page.jpg", { type: "image/jpeg" });
  },

  async check(photo, client, abortSignal) {
    const options = { abortSignal, timeoutInSeconds: timeoutSeconds };
    const job = await client.docAi.parse({
      file: [photo], model: "sarvam-vision-v1", language: "kn-IN", output_format: "json", auto_orient: true,
    }, options);
    const id = job.job_id;
    if (typeof id !== "string" || !id) return unavailable(502);
    let status = job.status;
    while (status === "pending" || status === "running") {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      abortSignal.throwIfAborted();
      const update = await client.docAi.getStatus(id, {}, options);
      if (update.job_id !== id) return unavailable(502);
      status = update.status;
    }
    if (!finished(status)) return unavailable(502);

    abortSignal.throwIfAborted();
    const result = await client.docAi.getResults(id, {}, options);
    if (result.type !== "digitise" || result.job_id !== id || !finished(result.status) ||
        result.documents?.length !== 1) return unavailable(502);
    const pages = result.documents[0].pages;
    if (pages?.length !== 1) return unavailable(502);
    const blocks = pages[0].blocks;
    if (!Array.isArray(blocks) || !blocks.every(validBlock)) return unavailable(502);
    const text = pageText(blocks);
    if (!syllables(tokenize(text)).length) return reply({ error: "no-kannada" }, 422);
    return reply({ text });
  },
});
