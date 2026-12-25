// Decode with the phone's orientation, then copy only the pixels. Sending a
// fresh JPEG keeps the original filename and EXIF location off the network.
export async function preparePhoto(photo: Blob, signal: AbortSignal): Promise<File | null> {
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  const image = new Image();
  const url = URL.createObjectURL(photo);
  function release() {
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  }

  signal.addEventListener("abort", release, { once: true });
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      return null;
    }
    signal.throwIfAborted();
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, 1600 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    signal.removeEventListener("abort", release);
    if (!signal.aborted) release();
  }

  for (const quality of [0.9, 0.8, 0.65]) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    signal.throwIfAborted();
    if (jpeg?.type === "image/jpeg" && jpeg.size > 0 && jpeg.size <= 2_000_000) {
      return new File([jpeg], "page.jpg", { type: "image/jpeg" });
    }
  }
  throw new Error("Could not prepare JPEG");
}
