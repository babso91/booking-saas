// @vitest-environment node
import sharp from "sharp";
import { expect, it } from "vitest";

import { encodeGif, type Picture } from "./gif";
import { withoutDetails } from "./files";

const [width, height] = [160, 90];
/** A light that crosses a coloured ground, then leaves it as it was. */
const picture = (light: number): Picture => {
  const p = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const on = Math.abs(x - light) < 12 ? 90 : 0;
      p.set([40 + x + on, 60 + y + on, 130 + on, 255], (y * width + x) * 4);
    }
  return p;
};

it("writes a GIF a real reader reads, faithful and back at rest", async () => {
  const pictures = [-99, 30, 70, 110, -99].map(picture);
  const gif = await encodeGif(pictures, {
    width,
    height,
    delays: [5, 5, 5, 5, 180],
    threshold: 6,
  });
  const read = await sharp(gif, { animated: true }).metadata();
  expect(read).toMatchObject({
    format: "gif",
    width,
    pageHeight: height,
    pages: 5,
    loop: 0,
    delay: [50, 50, 50, 50, 1800],
  });
  const { data, info } = await sharp(gif, { animated: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const page = width * height * info.channels;
  pictures.forEach((wanted, n) => {
    let away = 0;
    for (let i = 0; i < width * height; i++)
      away += Math.abs(data[n * page + i * 3]! - wanted[i * 4]!);
    expect(away / (width * height)).toBeLessThan(8);
  });
  expect(data.subarray(4 * page)).toEqual(data.subarray(0, page));
});

it("takes the hidden details out, and keeps the picture", async () => {
  const drawn = sharp({
    create: { width: 40, height: 30, channels: 3, background: "#e2521d" },
  }).withExif({ IFD0: { Copyright: "Quelqu’un" } });
  for (const format of ["png", "jpeg"] as const) {
    const from = await drawn.clone().toFormat(format).toBuffer();
    expect((await sharp(from).metadata()).exif).toBeDefined();
    const to = withoutDetails(new Uint8Array(from));
    expect(await sharp(to).metadata()).toMatchObject({ format, width: 40 });
    expect((await sharp(to).metadata()).exif).toBeUndefined();
    expect(await sharp(to).raw().toBuffer()).toEqual(
      await sharp(from).raw().toBuffer(),
    );
  }
});
