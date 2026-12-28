import { escapeHtml } from "./render-text";

// Higani's own emails: the night of the sign-in page, one title, one gesture.
// Tables and inline styles; the small <style> only widens the title on a
// computer, the email holds without it. The pictures are public
// (public/email): never put a code or a token in their address.

const SANS = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const NIGHT = "#0a0a0c";
// The plain gradient keeps Gmail from lightening the night in dark mode.
const night = `background-color:${NIGHT};background-image:linear-gradient(${NIGHT},${NIGHT});`;
const table =
  'role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"';
const image = `display:block;width:100%;max-width:600px;height:auto;border:0;color:#ffffff;font-family:${SANS};font-size:22px;line-height:60px;font-weight:bold;text-align:center;`;

export type HiganiEmail = {
  subject: string;
  preheader: string;
  title: string;
  lines: string[];
  note: string;
} & (
  | {
      /** The end of the title, in italics. */
      italic: string;
      button: { label: string; url: string };
      /** Animated header (public/email/nuit-*); without one, the still night. */
      header?: { name: "bienvenue" | "essai"; alt: string };
      /** The animated signature, for the good news. */
      animated?: boolean;
    }
  | { code: string }
);

export function renderHiganiEmail(mail: HiganiEmail, appUrl: string) {
  const src = (file: string) =>
    escapeHtml(new URL(`/email/${file}`, appUrl).toString());
  const text = (value: string, style: string) =>
    `<p style="margin:0;font-family:${SANS};${style}">${escapeHtml(value)}</p>`;
  const lines = mail.lines
    .map((line) =>
      text(
        line,
        "padding-top:16px;font-size:17px;line-height:27px;color:#c3c9d6;",
      ),
    )
    .join("\n");
  const title = (tail = "") =>
    `<h1 class="h" style="margin:0;font-family:${SANS};font-size:33px;line-height:37px;font-weight:800;letter-spacing:-1.1px;color:#f4f6fb;">${escapeHtml(mail.title)}${tail}</h1>`;

  let body: string;
  if ("code" in mail) {
    body = `<tr><td align="center" style="padding:52px 24px 0;"><img src="${src("fleur.png")}" width="76" alt="Higani" style="display:block;border:0;color:#ffffff;font-family:${SANS};font-size:18px;font-weight:bold;"></td></tr>
<tr><td class="p" align="center" style="padding:26px 24px 0;">${title()}
${lines}</td></tr>
<tr><td class="p" style="padding:28px 24px 0;"><table ${table}><tr><td align="center" bgcolor="#16090f" style="border:1px solid #4a1524;border-radius:22px;padding:26px 4px;background-color:#16090f;font-family:${SANS};font-size:38px;line-height:46px;font-weight:bold;letter-spacing:4px;color:#ffffff;">${escapeHtml(mail.code)}</td></tr></table></td></tr>
<tr><td class="p" align="center" style="padding:22px 24px 34px;">${text(mail.note, "font-size:13px;line-height:21px;color:#8d95a6;")}</td></tr>
<tr><td align="center" style="padding:0 24px 36px;font-family:${SANS};font-size:13px;color:#8d95a6;">Higani</td></tr>`;
  } else {
    const { header, button } = mail;
    const picture = header
      ? `<picture><source type="image/webp" srcset="${src(`nuit-${header.name}.webp`)}"><img src="${src(`nuit-${header.name}.gif`)}" width="600" alt="${escapeHtml(header.alt)}" style="${image}"></picture>`
      : `<img src="${src("trou-noir.jpg")}" width="600" alt="Higani" style="${image}">`;
    body = `<tr><td>${picture}</td></tr>
<tr><td class="p" style="padding:6px 24px 0;">${title(`<br><em style="font-family:Georgia,'Times New Roman',serif;font-weight:400;font-style:italic;letter-spacing:-0.6px;">${escapeHtml(mail.italic)}</em>`)}
${lines}</td></tr>
<tr><td class="p" style="padding:28px 24px 0;"><table ${table}><tr><td align="center" bgcolor="#d3173d" style="background-color:#d3173d;border-radius:999px;"><a href="${escapeHtml(button.url)}" style="display:block;padding:18px 24px;text-decoration:none;font-family:${SANS};font-size:16px;line-height:20px;font-weight:bold;color:#ffffff;border-radius:999px;">${escapeHtml(button.label)}</a></td></tr></table></td></tr>
<tr><td class="p" style="padding:22px 24px 0;">${text(mail.note, "font-size:13px;line-height:21px;color:#8d95a6;")}</td></tr>
<tr><td style="padding:34px 0 0;"><img src="${src(mail.animated ? "bienvenue-higani.gif" : "signature-compte.png")}" width="600" alt="L’équipe Higani" style="${image}"></td></tr>`;
  }

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${escapeHtml(mail.subject)}</title>
<style>@media (min-width:560px){.h{font-size:46px!important;line-height:48px!important}.p{padding-left:48px!important;padding-right:48px!important}}</style>
</head>
<body style="margin:0;padding:0;background-color:${NIGHT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(mail.preheader)}</div>
<table ${table} style="${night}"><tr><td align="center"><table ${table} style="max-width:600px;${night}">
${body}
</table></td></tr></table>
</body>
</html>`;
}

/** Pros' account emails leave from compte@, the customers' from reservation@. */
export function accountSender(from: string) {
  return from.replace("reservation@", "compte@");
}
