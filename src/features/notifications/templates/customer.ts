import type { LoyaltyCardLook } from "@/features/loyalty/card/schemas";
import { addDaysToLocalDate, weekdayOfLocalDate } from "@/lib/time/local-date";

import { MONTHS, WEEKDAYS, escapeHtml, formatLocalTime } from "./render-text";

// A professional's email to a customer, in the professional's own look:
// tables and inline styles. It stays complete without a single picture and
// without the <style>, which only adds the dark mode and the wide screen.
// Every value is escaped here. The date, the address and the button are
// never a setting.

const SANS = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/** What the professional chose (docs/EMAIL_LOOK_CONTRACT.md), pictures as addresses. */
export type CustomerLook = {
  card: Pick<LoyaltyCardLook, "base" | "one" | "two" | "metal" | "font">;
  background: string;
  patternedBackground: boolean;
  style: "billet" | "affiche" | "lettre";
  showCard: boolean;
  signature: string | null;
  phrases: Partial<Record<Phrase, string | null>>;
  images: Partial<
    Record<
      "cardGif" | "cardWebp" | "still" | "frieze" | "motif" | "background",
      string | null
    >
  >;
};

export type Phrase =
  | "confirmation"
  | "reminder"
  | "changed"
  | "cancelled"
  | "slotFreed"
  | "refunded";

/** Until the professional writes their own: right for every trade. */
export const BASE_PHRASES: Record<Phrase, string> = {
  confirmation:
    "Au plaisir de vous voir. Si quelque chose change, vous pouvez le faire en un instant ci-dessous.",
  reminder: "Tout est prêt de notre côté. À très vite.",
  changed:
    "Si ce nouveau moment ne vous va pas, changez-le ci-dessous ou répondez à cet e-mail.",
  cancelled:
    "Au plaisir de vous revoir. Vous pouvez choisir un autre moment quand vous voulez.",
  slotFreed: "On pense à vous dès qu’une place se libère.",
  refunded: "Au plaisir de vous revoir.",
};

export const DEFAULT_LOOK: CustomerLook = {
  card: {
    base: "#1b1917",
    one: "#f6f1ea",
    two: "#c9b79c",
    metal: null,
    font: "jost",
  },
  background: "#ece6dd",
  patternedBackground: false,
  style: "billet",
  showCard: false,
  signature: null,
  phrases: {},
  images: {},
};

export type CustomerEmail = {
  subject: string;
  preheader: string;
  business: string;
  title: string;
  /** Under the title, line by line. */
  intro: string[];
  /** The professional's words about this very event (an unexpected closure). */
  message?: string[];
  /** Business wall clock "YYYY-MM-DDTHH:MM", or the money given back. */
  moment?: { at: string; service: string } | { amount: string };
  /** Nothing is happening any more: sober, the hour struck out. */
  cancelled?: boolean;
  gestures?: { label: string; url: string }[];
  details: { label: string; lines: string[] }[];
  phrase?: Phrase;
  button?: { label: string; url: string };
  notes: string[];
  footer: { note?: string; url?: string };
};

/* Colours: legible whatever was chosen. */
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number) => {
  const to = rgb(b);
  return `#${rgb(a)
    .map((v, i) =>
      Math.round(v + (to[i]! - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
const light = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) =>
    v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** This colour, pushed towards black or white until it reads on this one. */
export function readable(color: string, on: string) {
  const to =
    contrast("#ffffff", on) > contrast("#000000", on) ? "#ffffff" : "#000000";
  for (let t = 0; t < 1; t += 0.05) {
    const pushed = mix(color, to, t);
    if (contrast(pushed, on) >= 4.5) return pushed;
  }
  return to;
}
const inkOn = (color: string) =>
  contrast("#ffffff", color) >= contrast("#0d0b0c", color)
    ? "#ffffff"
    : "#0d0b0c";
const grey = (hex: string) =>
  Math.max(...rgb(hex)) - Math.min(...rgb(hex)) <= 20;
const frank = (hex: string) => {
  const parts = rgb(hex);
  return Math.max(...parts) - Math.min(...parts) > 70 || light(hex) < 0.05;
};

const METALS = {
  or: "#e3b75e",
  argent: "#eceae6",
  cuivre: "#dc8c63",
  rose: "#eda9a6",
};
/** [weight, closest fonts every mailbox has, tracking, slant] */
const FONTS: Record<
  LoyaltyCardLook["font"],
  [number, string, number, string?]
> = {
  bodoni: [500, "Didot,'Bodoni MT',Georgia,serif", -0.03],
  news: [400, SERIF, -0.03],
  italique: [400, SERIF, -0.02, "italic"],
  shoulders: [900, "Impact,'Arial Black',sans-serif", -0.005],
  marcellus: [400, SERIF, -0.01],
  jost: [600, `'Avenir Next','Century Gothic',${SANS}`, -0.03],
  mono: [700, "'Courier New',Courier,monospace", -0.05],
};

export function renderCustomerEmail(
  mail: CustomerEmail,
  look: CustomerLook | null = null,
) {
  const L = look ?? DEFAULT_LOOK;
  const { card, images, style } = L;
  const e = escapeHtml;
  const off = mail.cancelled ?? false;
  const base = card.base;
  const gold = card.metal
    ? METALS[card.metal]
    : contrast(card.one, base) > contrast(card.two, base)
      ? card.one
      : card.two;
  // A cancellation stays sober: the colour only comes back on the button.
  const top = off ? "#4a4744" : L.background;
  const onTop = inkOn(top);
  const block = off ? "#2b2927" : base;
  const ink = off ? "#ffffff" : readable(gold, base);
  const main = frank(base)
    ? base
    : readable(
        [L.background, card.one, card.two].find(frank) ?? card.one,
        "#ffffff",
      );
  const onMain = main === base ? readable(gold, base) : inkOn(main);
  // A grey card says nothing of a colour: a pale background gives its own.
  const wash =
    grey(base) && light(top) > 0.4 && !frank(top)
      ? mix(top, "#ffffff", 0.4)
      : mix(frank(top) && light(top) > 0.02 ? top : base, "#ffffff", 0.86);
  const dark = "#1b1917";
  const soft = "#5d5a57";
  const accentFrom =
    contrast(L.background, "#ffffff") > 1.6 ? L.background : card.two;
  const accent = readable(accentFrom, "#ffffff");
  const [weight, stack, track, slant] = FONTS[card.font];
  const letter = style === "lettre";
  const centred = letter ? 'align="center" ' : "";
  const radius = letter ? 6 : 28;
  const inner = letter ? 4 : 18;
  const pill = letter ? 4 : 999;
  const big = (px: number) =>
    `font-family:${stack};font-weight:${weight};${slant ? `font-style:${slant};` : ""}font-size:${px}px;line-height:${Math.round(px * 1.06)}px;letter-spacing:${(track * px).toFixed(1)}px;`;
  const plain = `font-family:${SANS};`;
  const strike = off ? "text-decoration:line-through;" : "";
  const row = (html: string, above: number, align = "") =>
    `<tr><td class="p" ${align}style="padding:${above}px 24px 0;">${html}</td></tr>`;
  const motif = (size: number) =>
    images.motif
      ? `<td width="${size}"><img src="${e(images.motif)}" width="${size}" height="${size}" alt="" style="display:block;border:0;border-radius:${size / 2}px;"></td>`
      : "";

  // 1. The card, or the sign: who writes. Pictures blocked, the name stays.
  const corners = `border-radius:${radius}px ${radius}px 0 0;`;
  const still = off || !images.cardGif ? images.still : null;
  const picture = still ?? (off ? null : images.cardGif);
  const alt = `display:block;width:100%;max-width:600px;height:auto;border:0;color:${onTop};${big(34)}text-align:center;${corners}`;
  const opening =
    L.showCard && picture
      ? `<tr><td bgcolor="${top}" style="background-color:${top};${corners}">${!still && images.cardWebp ? `<picture><source type="image/webp" srcset="${e(images.cardWebp)}">` : ""}<img src="${e(picture)}" width="600" height="430" alt="${e(mail.business)}" style="${alt}">${!still && images.cardWebp ? "</picture>" : ""}</td></tr>`
      : `<tr><td class="p" ${centred}bgcolor="${top}" style="background-color:${top};${corners}padding:28px 24px 14px;"><table ${table}><tr>${motif(52)}<td style="${images.motif ? "padding-left:14px;" : ""}${big(26)}color:${onTop};">${e(mail.business)}</td></tr></table></td></tr>`;
  const head = `<tr><td class="p" ${centred}bgcolor="${top}" style="background-color:${top};padding:8px 24px 32px;"><h1 class="big" style="margin:0;${big(card.font === "shoulders" ? 50 : 42)}color:${onTop};">${e(mail.title)}</h1><p style="margin:14px 0 0;${plain}font-size:17px;line-height:26px;color:${onTop};">${mail.intro.map(e).join("<br>")}</p></td></tr>`;

  // 2. The moment, or the money.
  let moment = "";
  let week = "";
  const slab = (html: string) =>
    `<tr><td class="q" style="padding:22px 10px 0;"><table ${table} width="100%" bgcolor="${block}" style="background-color:${block};border-radius:${inner}px;"><tr>${html}</tr></table></td></tr>`;
  const small = `${plain}font-weight:bold;color:${ink};`;
  if (mail.moment && "amount" in mail.moment) {
    moment = slab(
      `<td align="center" style="padding:30px 12px;"><p style="margin:0;${small}font-size:15px;line-height:20px;">Vous recevez</p><p style="margin:6px 0 0;${big(mail.moment.amount.length > 7 ? 42 : 60)}color:${ink};">${e(mail.moment.amount)}</p></td>`,
    );
  } else if (mail.moment) {
    const date = mail.moment.at.slice(0, 10);
    const weekday = weekdayOfLocalDate(date);
    const day = String(Number(date.slice(8)));
    const month = MONTHS[Number(date.slice(5, 7)) - 1]!;
    const hour = formatLocalTime(mail.moment.at);
    if (style === "affiche") {
      moment = slab(
        `<td valign="bottom" style="padding:24px 0 22px 22px;"><span style="display:block;${small}font-size:18px;line-height:24px;">${WEEKDAYS[weekday]}</span> <span class="day" style="display:block;${big(116)}color:${ink};">${day}</span></td><td valign="bottom" align="right" style="padding:24px 22px 26px 0;"><span style="display:block;${small}font-size:18px;line-height:24px;">${month}</span> <span class="hour" style="display:block;${big(34)}color:${ink};${strike}">${hour}</span></td>`,
      );
    } else if (style === "billet") {
      moment = slab(
        `<td class="stub" width="112" align="center" valign="middle" style="width:112px;padding:24px 6px;border-right:3px dotted ${mix(block, ink, 0.5)};"><span style="display:block;${small}font-size:15px;line-height:20px;">${WEEKDAYS[weekday]}</span> <span class="tday" style="display:block;${big(62)}color:${ink};">${day}</span> <span style="display:block;${small}font-size:15px;line-height:20px;">${month}</span></td><td valign="middle" style="padding:22px 14px 22px 20px;"><span class="hour" style="display:block;${big(38)}color:${ink};${strike}">${hour}</span> <span style="display:block;margin-top:8px;${small}font-size:15px;line-height:21px;">${e(mail.moment.service)}</span></td>`,
      );
    } else {
      moment = row(
        `<p class="accent" style="margin:0;${big(32)}line-height:40px;color:${accent};">${WEEKDAYS[weekday]} ${day} ${month}<br><span style="${strike}">à ${hour}</span></p>`,
        34,
        'align="center" ',
      );
    }
    if (!off) {
      // 3. The week, Monday first, the day in colour.
      const monday = addDaysToLocalDate(date, -((weekday + 6) % 7));
      week = row(
        `<table ${table} width="100%"><tr>${[0, 1, 2, 3, 4, 5, 6]
          .map((i) => {
            const each = addDaysToLocalDate(monday, i);
            const on = each === date;
            const name = WEEKDAYS[(i + 1) % 7]!.slice(0, 3);
            return `<td align="center" width="14%" style="${plain}font-size:12px;line-height:16px;"><span class="${on ? "ink" : "soft"}" style="color:${on ? dark : soft};font-weight:${on ? "bold" : "normal"};">${name}.</span><table ${table} align="center" style="margin:6px auto 0;"><tr><td class="${on ? "btn" : "soft"}" align="center" width="38" height="38" ${on ? `bgcolor="${main}" ` : ""}style="width:38px;height:38px;border-radius:19px;${on ? `background-color:${main};color:${onMain};font-weight:bold;` : `color:${soft};`}${plain}font-size:16px;line-height:20px;">${Number(each.slice(8))}</td></tr></table></td>`;
          })
          .join("")}</tr></table>`,
        24,
      );
    }
  }

  // 4. What they came for.
  const gestures = mail.gestures?.length
    ? row(
        `<table ${table} width="100%"><tr>${mail.gestures
          .map(
            ({ label, url }, i) =>
              `${i ? '<td width="8" style="font-size:0;">&nbsp;</td>' : ""}<td width="${Math.floor(100 / mail.gestures!.length)}%" align="center" class="line" style="border:1px solid #d9d3cd;border-radius:${pill}px;"><a href="${e(url)}" class="ink" style="display:block;padding:13px 2px;text-decoration:none;${plain}font-size:14px;line-height:20px;font-weight:bold;color:${dark};">${e(label)}</a></td>`,
          )
          .join("")}</tr></table>`,
        22,
      )
    : "";
  const message = mail.message?.length
    ? row(
        `<p class="ink" style="margin:0;${plain}font-size:16px;line-height:25px;color:${dark};"><strong>Message de ${e(mail.business)} :</strong><br>${mail.message.map(e).join("<br>")}</p>`,
        24,
      )
    : "";
  const line = (i: number) => (i ? "border-top:1px solid #e9e5e1;" : "");
  // The ticket already names the service.
  const shown = mail.details.filter(
    ({ label }) => !(label === "Prestation" && style === "billet"),
  );
  const details = shown.length
    ? row(
        `<table ${table} width="100%">${shown
          .map(
            ({ label, lines }, i) =>
              `<tr><td class="soft line" valign="top" style="padding:13px 16px 13px 0;${line(i)}${plain}font-size:14px;line-height:21px;color:${soft};">${e(label)}</td><td class="ink line" align="right" valign="top" style="padding:13px 0;${line(i)}${plain}font-size:16px;line-height:21px;font-weight:bold;color:${dark};">${lines.map(e).join("<br>")}</td></tr>`,
          )
          .join("")}</table>`,
        16,
      )
    : "";

  // 5. The professional's phrase, signed.
  const phrase = mail.phrase
    ? (L.phrases[mail.phrase] ?? BASE_PHRASES[mail.phrase])
    : null;
  const signed =
    L.signature || images.motif
      ? `<table ${table} style="margin-top:14px;"><tr>${motif(40)}<td class="soft" style="${images.motif ? "padding-left:10px;" : ""}${plain}font-size:14px;line-height:19px;color:${soft};">${L.signature ? `<strong class="ink" style="color:${dark};">${e(L.signature)}</strong><br>` : ""}${e(mail.business)}</td></tr></table>`
      : "";
  const word = phrase
    ? row(
        `<table ${table} width="100%"><tr><td class="word" style="padding:20px;background-color:${wash};border-radius:${inner}px;"><p class="ink" style="margin:0;font-family:${SERIF};font-style:italic;font-size:19px;line-height:28px;color:${dark};">${e(phrase)}</p>${signed}</td></tr></table>`,
        14,
      )
    : "";

  const button = mail.button
    ? row(
        `<table ${table} width="100%"><tr><td align="center" class="btn" bgcolor="${main}" style="background-color:${main};border-radius:${pill}px;"><a href="${e(mail.button.url)}" class="btn" style="display:block;padding:19px 16px;text-decoration:none;${plain}font-size:17px;line-height:22px;font-weight:bold;color:${onMain};border-radius:${pill}px;">${e(mail.button.label)}</a></td></tr></table>`,
        24,
      )
    : "";
  const notes = `<tr><td class="p" ${centred}style="padding:16px 24px 30px;"><p class="soft" style="margin:0;${plain}font-size:13px;line-height:20px;color:${soft};">${mail.notes.map(e).join("<br>")}</p></td></tr>`;

  // 6. The frieze closes it, from edge to edge.
  const bottom = `border-radius:0 0 ${radius}px ${radius}px;`;
  const frieze = off
    ? ""
    : `<tr><td height="${images.frieze ? "" : 14}" bgcolor="${base}" style="background-color:${base};font-size:0;line-height:0;${bottom}">${images.frieze ? `<img src="${e(images.frieze)}" width="600" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0;${bottom}">` : "&nbsp;"}</td></tr>`;
  const paper =
    L.patternedBackground && images.background && !off
      ? `background-image:url(${e(images.background)});background-size:120px 120px;background-position:center top;`
      : "";
  const footer = [
    mail.footer.note ? e(mail.footer.note) : "",
    mail.footer.url
      ? `<a href="${e(mail.footer.url)}" class="soft" style="color:${soft};text-decoration:underline;">Voir la page de réservation</a>`
      : "",
    "Réservé avec Higani",
  ]
    .filter(Boolean)
    .join("<br>");

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${e(mail.subject)}</title>
<style>
@media (prefers-color-scheme:dark){.bg{background-color:#111012!important;background-image:none!important}.card{background-color:#1c1b1d!important}.ink{color:#f3f0ed!important}.soft{color:#b5afaa!important}.line{border-color:#39363a!important}.word{background-color:#29272b!important}.accent{color:${readable(accentFrom, "#1c1b1d")}!important}${light(main) < 0.05 ? `.btn{background-color:${onMain}!important;color:${main}!important}` : ""}}
@media (min-width:560px){.p{padding-left:40px!important;padding-right:40px!important}.q{padding-left:22px!important;padding-right:22px!important}.big{font-size:60px!important;line-height:62px!important}.day{font-size:140px!important;line-height:146px!important}.hour{font-size:48px!important;line-height:52px!important}.stub{width:170px!important}.tday{font-size:86px!important;line-height:88px!important}}
</style>
</head>
<body class="bg" style="margin:0;padding:0;background-color:${wash};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(mail.preheader)}</div>
<table ${table} width="100%" class="bg" bgcolor="${wash}" style="background-color:${wash};${paper}"><tr><td align="center" style="padding:${paper ? 64 : 24}px 10px;">
<table ${table} width="100%" class="card" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;border-radius:${radius}px;">
${[opening, head, moment, week, gestures, message, details, word, button, notes, frieze].filter(Boolean).join("\n")}
</table>
<table ${table} width="100%" class="${paper ? "card" : ""}" style="max-width:600px;${paper ? `background-color:${wash};border-radius:${radius}px;margin-top:12px;` : ""}"><tr><td align="center" style="padding:16px 20px 8px;"><p class="soft" style="margin:0;${plain}font-size:12px;line-height:19px;color:${soft};">${footer}</p></td></tr></table>
</td></tr></table>
</body>
</html>`;
}
