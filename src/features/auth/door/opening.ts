import styles from "./door.module.css";

// The way in: the sign, turned to « Ouvert », covers the screen, the page
// changes behind it, and it rises like a shop's shutter. It lives outside
// React, on the body: the page that raised it is gone when it lifts.

let shutter: HTMLElement | null = null;
let giveUp = 0;

export function coverFrom(sign: DOMRect, radius: number) {
  shutter?.remove();
  const sheet = document.createElement("div");
  sheet.className = styles.shutter!;
  sheet.setAttribute("aria-hidden", "true");
  const word = document.createElement("span");
  word.className = styles.shutterWord!;
  word.textContent = "Ouvert";
  sheet.append(word);
  document.body.append(sheet);
  shutter = sheet;

  const { innerWidth: w, innerHeight: h } = window;
  const from = `inset(${sign.top}px ${w - sign.right}px ${h - sign.bottom}px ${sign.left}px round ${radius}px)`;
  const dx = sign.left + sign.width / 2 - w / 2;
  const dy = sign.top + sign.height / 2 - h / 2;
  const timing = {
    duration: 520,
    easing: "cubic-bezier(0.7, 0, 0.2, 1)",
    fill: "both",
  } as const;
  word.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${(sign.width * 0.74) / word.offsetWidth})`,
      },
      { transform: "none" },
    ],
    timing,
  );
  // A page that never comes must not stay hidden.
  giveUp = window.setTimeout(liftShutter, 10_000);
  return sheet.animate(
    [{ clipPath: from }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }],
    timing,
  ).finished;
}

export function liftShutter() {
  const sheet = shutter;
  if (!sheet) return;
  shutter = null;
  window.clearTimeout(giveUp);
  sheet.dataset.lifting = "";
  sheet
    .animate(
      [
        { transform: "none", easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
        {
          transform: "translateY(-7%)",
          offset: 0.22,
          easing: "cubic-bezier(0.7, 0, 0.15, 1)",
        },
        { transform: "translateY(-103%)" },
      ],
      { duration: 900, delay: 120, fill: "both" },
    )
    .finished.finally(() => sheet.remove());
}
