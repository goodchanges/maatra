// Decode with the phone's orientation, then copy only the pixels. Sending a
// fresh JPEG keeps the original filename and EXIF location off the network.
export async function preparePhoto(photo: Blob): Promise<File | null> {
  const image = await createImageBitmap(photo, { imageOrientation: "from-image" }).catch(() => null);
  if (!image) return null;

  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    image.close();
  }

  for (const quality of [0.9, 0.8, 0.65]) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (jpeg?.type === "image/jpeg" && jpeg.size > 0 && jpeg.size <= 2_000_000) {
      return new File([jpeg], "page.jpg", { type: "image/jpeg" });
    }
  }
  throw new Error("Could not prepare JPEG");
}
