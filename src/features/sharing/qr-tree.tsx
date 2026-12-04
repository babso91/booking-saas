"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { qrSvg } from "./qr";
import { seasonOf, treeLook, treeScene, type TreeLook } from "./qr-tree-model";
import { useClientWords } from "@/features/experience/studio/wording";

const DURATION = 950; // ms, tree ↔ code
const BIRTH = 2800; // ms, the square, the trunk, the crown, its blossoms
const TRUNK = "#6B4A2F";

/**
 * Her QR code as a tree (Higani point 30). Tapped, the camera rises above it
 * while the leaves become columns: seen from straight above, it is her code,
 * and it scans. three.js is only loaded here, once the tree is shown; with
 * less motion it is the code at once; without WebGL, the flat code.
 */
export function QrTree({
  address,
  colors,
  born = false,
}: {
  address: string;
  /** Her day paper, its ink and her accent. */
  colors: { paper: string; ink: string; accent: string };
  /** Grows from nothing first (her site was just published). */
  born?: boolean;
}) {
  const { clients } = useClientWords();
  const bornSaid = `Ton site est en ligne. Voici ton QR code : tes ${clients} le scannent et réservent.`;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [asCode, setAsCode] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  // Her first publication: the tree grows, then becomes her code, said.
  const [said, setSaid] = useState<"" | "live" | "code">("");
  const scene = useMemo(() => treeScene(address), [address]);
  const flat = failed || !scene;
  const { paper, ink, accent } = colors;
  const look = useMemo(
    () => treeLook({ paper, ink, accent }, seasonOf(new Date())),
    [paper, ink, accent],
  );
  const lookRef = useRef<TreeLook>(look);
  const turn = useRef<(code: boolean) => void>(() => {});
  const repaint = useRef<() => void>(() => {});

  useEffect(() => {
    lookRef.current = look;
    repaint.current();
  }, [look]);

  useEffect(() => {
    if (!scene) return;
    let stopped = false;
    let frame = 0;
    let dispose = () => {};
    let later = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

    import("three")
      .then((THREE) => {
        if (stopped) return;
        let renderer: InstanceType<typeof THREE.WebGLRenderer>;
        try {
          renderer = new THREE.WebGLRenderer({
            canvas: canvas.current!,
            antialias: true,
            alpha: true,
          });
        } catch {
          return setFailed(true);
        }
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        // Flat-shaded voxels: top face as is, sides darker. No light, no
        // shadow: a shadow on the paving would darken a light module.
        const box3 = () => {
          const geometry = new THREE.BoxGeometry(1, 1, 1);
          const normal = geometry.attributes.normal!;
          const shade: number[] = [];
          for (let i = 0; i < normal.count; i += 1) {
            const [nx, ny, nz] = [
              normal.getX(i),
              normal.getY(i),
              normal.getZ(i),
            ];
            const s =
              ny > 0.5
                ? 1
                : ny < -0.5
                  ? 0.5
                  : nx > 0.5
                    ? 0.84
                    : nz > 0.5
                      ? 0.7
                      : 0.62;
            shade.push(s, s, s);
          }
          geometry.setAttribute(
            "color",
            new THREE.Float32BufferAttribute(shade, 3),
          );
          return geometry;
        };
        const { cells, wood, size, height } = scene;
        const world = new THREE.Scene();
        const material = new THREE.MeshBasicMaterial({ vertexColors: true });
        const voxels = new THREE.InstancedMesh(box3(), material, cells.length);
        const trunks = new THREE.InstancedMesh(box3(), material, wood.length);
        const groundMaterial = new THREE.MeshBasicMaterial();
        const ground = new THREE.Mesh(
          new THREE.BoxGeometry(size + 2, 0.6, size + 2),
          groundMaterial,
        );
        ground.position.y = -0.3;
        world.add(voxels, trunks, ground);
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
        const m4 = new THREE.Matrix4();
        const [col, a, b] = [
          new THREE.Color(),
          new THREE.Color(),
          new THREE.Color(),
        ];
        const target = new THREE.Vector3();

        let T = 0; // 0 tree, 1 code
        let B = born && !calm ? 0 : 1; // birth
        let width = 1;
        let tall = 1;

        const draw = () => {
          const look = lookRef.current;
          groundMaterial.color.set(look.ground);
          const bloomIn = span(B, 0.86, 1);
          cells.forEach((k, i) => {
            const t = clamp((T - k.delay) / (1 - 0.35));
            const g = backOut(span(B, k.birth[0], k.birth[1]));
            const bottom = lerp(k.bottom[0], k.bottom[1], t);
            const top = lerp(k.top[0], k.top[1], t);
            let w =
              k.kind === "paving"
                ? 0.97
                : k.kind === "fall"
                  ? 0.92 * (1 - t)
                  : lerp(k.kind === "leaf" ? 0.92 : 0.94, 1, t);
            let h = Math.max(0.02, top - bottom);
            let y = (top + bottom) / 2;
            if (k.kind === "paving") {
              h *= Math.min(1, g);
              y = h / 2;
            } else if (k.kind === "grass" || k.kind === "shrub") {
              h *= g;
              y = h / 2;
              w *= Math.min(1, g);
            } else {
              w *= g;
              h *= g;
            }
            m4.makeScale(
              Math.max(0.001, w),
              Math.max(0.001, h),
              Math.max(0.001, w),
            );
            voxels.setMatrixAt(i, m4.setPosition(k.x, y, k.z));
            const tree =
              k.kind === "paving"
                ? look.pavings[Math.floor(k.tone * 3)]!
                : k.kind === "grass"
                  ? look.grass
                  : k.kind === "shrub"
                    ? look.shrub
                    : look.leaves[Math.floor(k.tone * look.leaves.length)]!;
            const code =
              k.kind === "paving"
                ? look.paving
                : k.kind === "fall"
                  ? tree
                  : look.code;
            a.set(tree);
            if (k.bloom) a.lerp(b.set(look.accent), bloomIn);
            voxels.setColorAt(i, col.copy(a).lerp(b.set(code), t));
          });
          wood.forEach((k, i) => {
            const g = k.w > 0.6 ? span(B, 0.08, 0.38) : span(B, 0.3, 0.46);
            const h = (k.top - k.bottom) * ease(g);
            m4.makeScale(g ? k.w : 0.001, Math.max(0.001, h), g ? k.w : 0.001);
            trunks.setMatrixAt(i, m4.setPosition(k.x, k.bottom + h / 2, k.z));
            trunks.setColorAt(i, col.set(TRUNK));
          });
          voxels.instanceMatrix.needsUpdate =
            trunks.instanceMatrix.needsUpdate = true;
          voxels.instanceColor!.needsUpdate =
            trunks.instanceColor!.needsUpdate = true;

          // Isometric → straight above, turning so the code stands upright.
          const t = T;
          const e = THREE.MathUtils.degToRad(lerp(35.264, 90, t));
          const az = THREE.MathUtils.degToRad(lerp(45, 0, t));
          const needH = lerp(
            (size * Math.SQRT2 * Math.sin(e) + height * Math.cos(e)) / 2,
            size / 2,
            t,
          );
          const needW = lerp((size * Math.SQRT2) / 2, size / 2, t);
          const perPx =
            Math.max((2 * needH) / tall, (2 * needW) / width) *
            lerp(1.04, 1.02, t);
          camera.left = (-width / 2) * perPx;
          camera.right = (width / 2) * perPx;
          camera.top = (tall / 2) * perPx;
          camera.bottom = (-tall / 2) * perPx;
          camera.updateProjectionMatrix();
          target.set(0, lerp(height * 0.32, 0, t), 0);
          camera.position.set(
            100 * Math.cos(e) * Math.sin(az),
            target.y + 100 * Math.sin(e),
            100 * Math.cos(e) * Math.cos(az),
          );
          camera.up.set(
            -Math.sin(e) * Math.sin(az),
            Math.cos(e),
            -Math.sin(e) * Math.cos(az),
          );
          camera.lookAt(target);
          renderer.render(world, camera);
        };

        const animate = (
          ms: number,
          step: (p: number) => void,
          done = () => {},
        ) => {
          cancelAnimationFrame(frame);
          const start = performance.now();
          const tick = (now: number) => {
            const p = Math.min(1, (now - start) / ms);
            step(p);
            draw();
            if (p < 1) frame = requestAnimationFrame(tick);
            else done();
          };
          frame = requestAnimationFrame(tick);
        };

        turn.current = (code) => {
          // Her own tap wins over the birth's own turn.
          clearTimeout(later);
          if (calm) {
            T = code ? 1 : 0;
            return draw();
          }
          const from = T;
          // A birth cut short: the tree stands whole before it turns.
          B = 1;
          // Moves on the very next frame, fast first, then settles: no
          // slow start between her tap and the tree.
          animate(DURATION, (p) => (T = lerp(from, code ? 1 : 0, out(p))));
        };
        repaint.current = draw;

        const resize = () => {
          const rect = box.current!.getBoundingClientRect();
          width = Math.max(1, rect.width);
          tall = Math.max(1, rect.height);
          renderer.setSize(width, tall, false);
          draw();
        };
        const observer = new ResizeObserver(resize);
        observer.observe(box.current!);
        if (born && calm) {
          T = 1;
          setAsCode(true);
          setSaid("code");
        }
        resize();
        setShown(true);
        if (B < 1)
          animate(
            BIRTH,
            (p) => (B = p),
            () => {
              setSaid("live");
              later = window.setTimeout(() => {
                setAsCode(true);
                setSaid("code");
                turn.current(true);
              }, 900);
            },
          );

        dispose = () => {
          clearTimeout(later);
          observer.disconnect();
          voxels.geometry.dispose();
          trunks.geometry.dispose();
          ground.geometry.dispose();
          material.dispose();
          groundMaterial.dispose();
          renderer.dispose();
          turn.current = () => {};
          repaint.current = () => {};
        };
      })
      .catch(() => setFailed(true));

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      dispose();
    };
  }, [scene, born]);

  if (flat) {
    const svg = qrSvg(address, {
      dark: look.code,
      light: look.paving,
      level: "H",
    });
    return svg ? (
      <div className="flex w-full flex-col items-center gap-3">
        <div
          role="img"
          aria-label="Le QR code de ton site"
          className="aspect-square w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        {born ? <p className="text-center text-[16px]">{bornSaid}</p> : null}
      </div>
    ) : null;
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div
        ref={box}
        role="img"
        aria-label={
          asCode
            ? "Le QR code de ton site"
            : "Ton arbre : vu de dessus, il est ton QR code"
        }
        className="relative aspect-square w-full"
      >
        <canvas
          ref={canvas}
          aria-hidden="true"
          onClick={() => {
            setAsCode(!asCode);
            turn.current(!asCode);
          }}
          className={`absolute inset-0 size-full cursor-pointer touch-manipulation transition-opacity duration-300 motion-reduce:transition-none ${shown ? "opacity-100" : "opacity-0"}`}
        />
      </div>
      <button
        type="button"
        onClick={() => {
          setAsCode(!asCode);
          turn.current(!asCode);
        }}
        className="h-11 cursor-pointer rounded-full px-5 text-[15px] font-semibold ring-1 ring-current/40 ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
      >
        {asCode ? "Revoir l’arbre" : "Voir le QR code"}
      </button>
      {born ? (
        <p role="status" className="min-h-6 text-center text-[16px]">
          {said === "live"
            ? "Ton site est en ligne."
            : said === "code"
              ? bornSaid
              : ""}
        </p>
      ) : null}
    </div>
  );
}

/** Fetches three.js ahead, so the tree shows at once when asked for. */
export function preloadTree() {
  import("three").catch(() => {});
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (x: number, y: number, t: number) => x + (y - x) * t;
const span = (x: number, from: number, to: number) =>
  clamp((x - from) / (to - from));
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t: number) => 1 - (1 - t) ** 3;
const backOut = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
