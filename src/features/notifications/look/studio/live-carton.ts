import { createStage, type Carton, type CartonStage } from "./carton";

// The card alive in the preview, and the real renders on the buttons: one
// drawing at a time, on one stage.

const LOOP = 3_600; // ms

export type LiveCarton = NonNullable<ReturnType<typeof createLiveCarton>>;

export function createLiveCarton(still: boolean) {
  const stage = createStage();
  if (!stage) return null;
  let look: Carton | undefined;
  let target: { canvas: HTMLCanvasElement; off: boolean } | undefined;
  let jobs: { canvas: HTMLCanvasElement; look: Carton }[] = [];
  let [dirty, busy, ended] = [false, false, false];
  let last = 0;
  let running = 0;
  const paint = (now: number) => {
    if (!target) return;
    if (target.off) stage.drawOff(target.canvas);
    else stage.draw(target.canvas, still ? 0 : (now / LOOP) % 1);
  };
  async function step(now: number) {
    const job = jobs.shift();
    if (job) {
      await stage!.wear(job.look);
      if (!ended) stage!.draw(job.canvas, 0);
      dirty = true;
    } else if (dirty && look) {
      dirty = false;
      await stage!.wear(look);
      if (!ended) paint(now);
    } else if (target && !target.off && !still && now - last > 24) {
      last = now;
      paint(now);
    }
  }
  const tick = (now: number) => {
    running = requestAnimationFrame(tick);
    if (busy || document.hidden) return;
    busy = true;
    void step(now).finally(() => (busy = false));
  };
  running = requestAnimationFrame(tick);
  return {
    wear(next: Carton) {
      look = next;
      dirty = true;
    },
    show(canvas: HTMLCanvasElement | undefined, off = false) {
      target = canvas && { canvas, off };
      dirty = true;
    },
    tiles(list: typeof jobs) {
      jobs = [...list];
    },
    /** The stage alone with this look, until `work` is done. */
    async borrow<T>(own: Carton, work: (stage: CartonStage) => Promise<T>) {
      cancelAnimationFrame(running);
      while (busy) await new Promise((done) => setTimeout(done, 16));
      try {
        await stage.wear(own);
        return await work(stage);
      } finally {
        dirty = true;
        if (!ended) running = requestAnimationFrame(tick);
      }
    },
    end() {
      ended = true;
      cancelAnimationFrame(running);
      stage.end();
    },
  };
}
