const formats = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"];

// A permission prompt can outlive the page. Always release even a late stream,
// and never submit a recording when navigation caused it to stop.
export async function record(
  signal: AbortSignal,
  onTime: (seconds: number) => void,
  onAudio: (audio: File) => void,
  onError: () => void,
  limitSeconds = 25,
) {
  const mimeType = formats.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error("No supported recording format");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) {
    release();
    return;
  }

  try {
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.start();
    const start = Date.now();
    const clock = window.setInterval(() => onTime(Math.min(limitSeconds, Math.floor((Date.now() - start) / 1000))), 250);
    const limit = window.setTimeout(stop, limitSeconds * 1000);

    function stop() {
      window.clearInterval(clock);
      window.clearTimeout(limit);
      if (recorder.state !== "inactive") recorder.stop();
      release();
    }

    signal.addEventListener("abort", stop, { once: true });
    recorder.onerror = () => {
      recorder.onstop = null;
      stop();
      if (!signal.aborted) onError();
    };
    recorder.onstop = () => {
      stop();
      if (signal.aborted) return;
      const type = mimeType.split(";")[0];
      onAudio(new File(chunks, "story." + type.split("/")[1], { type }));
    };
    return stop;
  } catch (error) {
    release();
    throw error;
  }
}
