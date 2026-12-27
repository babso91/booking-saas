import styles from "./door.module.css";

// Through the hole: once its dark fills the screen, the page changes behind
// it, then its ring of light opens again on the next one. It lives outside
// React, on the body: the page that closed it is gone when it opens.

let dark: HTMLElement | null = null;
let giveUp = 0;

export function closeDark() {
  dark?.remove();
  dark = document.createElement("div");
  dark.className = styles.dark!;
  dark.setAttribute("aria-hidden", "true");
  document.body.append(dark);
  // A page that never comes must not stay hidden.
  window.clearTimeout(giveUp);
  giveUp = window.setTimeout(openDark, 10_000);
}

export function openDark() {
  const veil = dark;
  if (!veil) return;
  dark = null;
  window.clearTimeout(giveUp);
  const { innerWidth: w, innerHeight: h } = window;
  const [x, y] = [w / 2, h * 0.42];
  const end = Math.hypot(w, h);
  const begun = performance.now() + 60;
  const open = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - begun) / 1000));
    const r = end * t ** 2.6;
    const ring = 3 + r * 0.035;
    veil.style.background = `radial-gradient(circle at ${x}px ${y}px, transparent ${r}px, #fff ${r + 1.5}px, #f3f6ff ${r + ring}px, rgb(196 208 236) ${r + ring * 1.9}px, rgb(70 80 108) ${r + ring * 4.2}px, #10131d ${r + ring * 9}px, #050609 ${r + ring * 16}px)`;
    if (t < 1) requestAnimationFrame(open);
    else veil.remove();
  };
  requestAnimationFrame(open);
}
