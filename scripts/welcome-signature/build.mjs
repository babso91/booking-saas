// The welcome email's animated Higani signature (public/email/bienvenue-higani.gif).
// Renders card.html frame by frame at 2x, then ffmpeg makes the 600 px GIF.
// Run: node scripts/welcome-signature/build.mjs (needs ffmpeg and Playwright's
// Chromium). Frame 0 is the whole card: Outlook shows only that one.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const FPS = Number(process.env.FPS ?? 20);
const LOOP = 4.4;
const out = join(here, "frames");
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 600, height: 240 },
  deviceScaleFactor: 2,
});
await page.goto("file://" + join(here, "card.html"));
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
const frames = Math.round(LOOP * FPS);
for (let i = 0; i < frames; i++) {
  await page.evaluate((t) => window.render(t), i / FPS);
  await page.locator("#card").screenshot({
    path: join(out, `f${String(i).padStart(3, "0")}.png`),
  });
}
await browser.close();

const gif = join(here, "../../public/email/bienvenue-higani.gif");
execFileSync("ffmpeg", [
  "-v",
  "error",
  "-y",
  "-framerate",
  String(FPS),
  "-i",
  join(out, "f%03d.png"),
  "-vf",
  "scale=600:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
  "-loop",
  "0",
  gif,
]);
console.log(gif);
