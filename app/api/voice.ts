import { unavailable, uploadRoute, type UploadCheck } from "./upload";

export { reply, unavailable } from "./upload";

async function audioFormat(audio: File) {
  const type = audio.type.split(";")[0].trim();
  const header = new Uint8Array(await audio.slice(0, 64).arrayBuffer());
  const signature = new TextDecoder().decode(header);
  if (type === "audio/webm" && header[0] === 0x1a && header[1] === 0x45 &&
      header[2] === 0xdf && header[3] === 0xa3 && signature.includes("webm")) return "webm";
  if (type === "audio/mp4" && signature.slice(4, 8) === "ftyp") return "mp4";
}

type VoiceCheck<Input> = Omit<UploadCheck<Input>, "maxBytes" | "timeoutSeconds" | "parse"> & {
  maxAudioBytes: number;
  parse: (form: FormData, audio?: File) => Input | Response;
};

export function voiceRoute<Input extends { audio?: File }>(route: VoiceCheck<Input>) {
  return uploadRoute<Input>({
    ...route,
    maxBytes: route.maxAudioBytes,
    timeoutSeconds: 12,
    async parse(form) {
      const audio = form.get("audio");
      if (typeof audio === "string") return unavailable(400);
      const input = route.parse(form, audio ?? undefined);
      if (input instanceof Response) return input;
      if (audio) {
        if (!audio.size) return unavailable(400);
        if (audio.size > route.maxAudioBytes) return unavailable(413);
        const format = await audioFormat(audio);
        if (!format) return unavailable(415);
        input.audio = new File([audio], "story." + format, { type: "audio/" + format });
      }
      return input;
    },
  });
}
