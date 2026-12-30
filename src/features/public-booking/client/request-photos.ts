// Photos joined to a request, made small on her own device before they leave:
// quicker on a phone, and the place where they were taken stays with her.
// Four of them must fit in one request to our host (4.5 MB at most).

export const MOST_PHOTO_BYTES = 1_000_000;

export type RequestPhoto = { id: string; blob: Blob; url: string };

const TRIES = [
  { side: 1800, quality: 0.82 },
  { side: 1600, quality: 0.68 },
  { side: 1200, quality: 0.6 },
  { side: 900, quality: 0.5 },
];

/** Null: not a picture this device can read. */
export async function preparePhoto(file: Blob): Promise<RequestPhoto | null> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    for (const { side, quality } of TRIES) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(picture.width * scale));
      canvas.height = Math.max(1, Math.round(picture.height * scale));
      const pen = canvas.getContext("2d");
      if (!pen) return null;
      // A transparent picture on white, not on black.
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, "image/jpeg", quality),
      );
      if (blob && blob.size <= MOST_PHOTO_BYTES)
        return {
          id: crypto.randomUUID(),
          blob,
          url: URL.createObjectURL(blob),
        };
    }
    return null;
  } finally {
    picture.close();
  }
}
