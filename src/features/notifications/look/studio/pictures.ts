import { EMAIL_IMAGES, type EmailImageKind } from "../schemas";
import {
  canvasOf,
  drawBadge,
  drawFrieze,
  drawPaper,
  type Carton,
  type CartonStage,
} from "./carton";
import { withoutDetails } from "./files";
import { encodeGif } from "./gif";

// The pictures of her emails, made in her own browser once she saves.

const [WIDTH, HEIGHT] = [600, 430];
const MOST = EMAIL_IMAGES.cardGif.maxBytes;
/** Glittering matters weigh more: they are drawn again more sparingly. */
const TRIES = [
  { frames: 36, threshold: 6, most: 700 * 1024 },
  { frames: 36, threshold: 14, most: MOST },
  { frames: 24, threshold: 20, most: MOST },
  { frames: 1, threshold: 0, most: MOST },
];

export type Pictures = Partial<Record<EmailImageKind, Blob>>;

async function fileOf(
  canvas: HTMLCanvasElement,
  type: "image/png" | "image/jpeg",
  most: number,
): Promise<Blob> {
  let file: Blob | null = null;
  for (const quality of [0.86, 0.68, 0.45]) {
    file = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, type, quality),
    );
    if (file && file.size <= most) break;
  }
  if (!file) throw new Error("picture");
  const clean = withoutDetails(new Uint8Array(await file.arrayBuffer()));
  return new Blob([clean], { type });
}

const breath = () => new Promise((done) => setTimeout(done));

async function lightPassing(stage: CartonStage): Promise<Blob> {
  const large = canvasOf(WIDTH * 2, HEIGHT * 2);
  const canvas = canvasOf(WIDTH, HEIGHT);
  const x = canvas.getContext("2d", { willReadFrequently: true })!;
  x.imageSmoothingQuality = "high";
  let gif = new Uint8Array(new ArrayBuffer(0));
  for (const { frames, threshold, most } of TRIES) {
    const pictures = [];
    for (let i = 0; i < frames; i++) {
      stage.draw(large, frames > 1 ? i / (frames - 1) : 0, true);
      x.drawImage(large, 0, 0, WIDTH, HEIGHT);
      pictures.push(x.getImageData(0, 0, WIDTH, HEIGHT).data);
      await breath();
    }
    gif = await encodeGif(pictures, {
      width: WIDTH,
      height: HEIGHT,
      // The light crosses, then rests a moment.
      delays: pictures.map((_, i) => (i === frames - 1 ? 180 : 5)),
      threshold,
      rest: breath,
    });
    if (gif.length <= most) break;
  }
  return new Blob([gif], { type: "image/gif" });
}

/** `stage` must already wear this look. */
export async function makePictures(
  stage: CartonStage | null,
  look: Carton,
  { card, paper }: { card: boolean; paper: boolean },
): Promise<Pictures> {
  const drawn = (
    width: number,
    height: number,
    draw: (look: Carton, canvas: HTMLCanvasElement) => void,
  ) => {
    const canvas = canvasOf(width, height);
    draw(look, canvas);
    return canvas;
  };
  const most = (kind: EmailImageKind) => EMAIL_IMAGES[kind].maxBytes;
  const pictures: Pictures = {
    frieze: await fileOf(
      drawn(1200, 190, drawFrieze),
      "image/jpeg",
      most("frieze"),
    ),
    motif: await fileOf(drawn(120, 120, drawBadge), "image/png", most("motif")),
  };
  if (paper)
    pictures.background = await fileOf(
      drawn(240, 240, drawPaper),
      "image/png",
      most("background"),
    );
  if (card && stage) {
    pictures.cardGif = await lightPassing(stage);
    pictures.still = await fileOf(
      drawn(1200, 860, (_, canvas) => stage.drawOff(canvas)),
      "image/jpeg",
      most("still"),
    );
  }
  return pictures;
}
