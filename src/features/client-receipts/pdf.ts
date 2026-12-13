import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  PDFDocument,
  rgb,
  PageSizes,
  StandardFonts,
  type PDFFont,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { describeDocument, type Snapshot } from "./document";

const ink = rgb(0.17, 0.11, 0.19),
  plum = rgb(0.23, 0.13, 0.23),
  rose = rgb(0.53, 0.25, 0.32),
  muted = rgb(0.34, 0.3, 0.34),
  ivory = rgb(1, 0.985, 0.965),
  blush = rgb(0.97, 0.93, 0.91),
  silk = rgb(0.99, 0.78, 0.7),
  line = rgb(0.85, 0.8, 0.8);
const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim();
const [width, height] = PageSizes.A4;
const left = 42,
  right = width - left,
  span = right - left;

export async function renderPdf(
  id: string,
  s: Snapshot,
  { specimen = false } = {},
) {
  const model = describeDocument(s);
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkit);
  const [regular, bold, display] = await Promise.all([
    readFile(
      join(
        process.cwd(),
        "node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
      ),
    ).then((data) => pdf.embedFont(data, { subset: true })),
    readFile(
      join(
        process.cwd(),
        "node_modules/@fontsource/noto-sans/files/noto-sans-latin-600-normal.woff",
      ),
    ).then((data) => pdf.embedFont(data, { subset: true })),
    pdf.embedFont(StandardFonts.TimesRoman),
  ]);
  const chars = new Set(regular.getCharacterSet());
  const ref = model.ref ?? id;
  pdf.setTitle((specimen ? "Spécimen · " : "") + model.title + " " + ref);
  pdf.setCreationDate(new Date(s.issued));
  let page = pdf.addPage(PageSizes.A4),
    y = height;
  const measure = (value: string, size: number, font: PDFFont) =>
    font.widthOfTextAtSize(clean(value), size);
  function text(
    value: string,
    x: number,
    at: number,
    size: number,
    color = ink,
    font = regular,
    alignRight = false,
  ) {
    const safe = clean(value);
    if (
      font !== display &&
      Array.from(safe).some((c) => !chars.has(c.codePointAt(0)!))
    )
      throw Error("unsupported_glyph");
    page.drawText(safe, {
      x: alignRight ? x - measure(safe, size, font) : x,
      y: at,
      size,
      font,
      color,
    });
  }
  function rule(at: number, from = left, to = right) {
    page.drawLine({
      start: { x: from, y: at },
      end: { x: to, y: at },
      thickness: 0.65,
      color: line,
    });
  }
  function space(h: number) {
    if (y - h >= 66) return;
    page = pdf.addPage(PageSizes.A4);
    text(model.title, left, height - 48, 20, plum, display);
    text(ref, right, height - 46, 9, rose, bold, true);
    rule(height - 64);
    y = height - 91;
  }
  function wrap(value: string, limit: number, size: number, font: PDFFont) {
    const lines: string[] = [];
    let current = "";
    for (const word of clean(value).split(" ")) {
      const next = current ? current + " " + word : word;
      if (measure(next, size, font) <= limit) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      current = "";
      for (const ch of word) {
        if (measure(current + ch, size, font) > limit) {
          lines.push(current);
          current = "";
        }
        current += ch;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
  // The stationery is vector-only, including the fine-line motif. No remote assets.
  const brand = wrap(s.business, span - 112, 14, bold);
  const banner = 175 + Math.min(brand.length - 1, 2) * 19;
  page.drawRectangle({
    x: 0,
    y: height - banner,
    width,
    height: banner,
    color: plum,
  });
  for (let i = 0; i < 23; i++) {
    const angle = (Math.PI * i) / 23;
    const path = Array.from({ length: 101 }, (_, j) => {
      const t = (2 * Math.PI * j) / 100;
      const a = 78 * Math.cos(t),
        b = 31 * Math.sin(t);
      const x = a * Math.cos(angle) - b * Math.sin(angle),
        v = a * Math.sin(angle) + b * Math.cos(angle);
      return (j ? "L" : "M") + x.toFixed(2) + " " + v.toFixed(2);
    }).join(" ");
    page.drawSvgPath(path + " Z", {
      x: width - 88,
      y: height - banner / 2,
      borderWidth: 0.52,
      borderColor: silk,
      borderOpacity: 0.65,
    });
  }
  if (brand.length <= 3)
    brand.forEach((v, i) =>
      text(v, left, height - 42 - i * 19, 14, ivory, bold),
    );
  else text("HIGANI", left, height - 42, 14, ivory, bold);
  y = height - banner;
  const titleSize = Math.min(
    48,
    (span - 130) / measure(model.title, 1, display),
  );
  text(model.title, left, y + 64, titleSize, ivory, display);
  text(
    (specimen ? "SPÉCIMEN   ·   " : "") + (model.ref ? "N° " : "Réf. ") + ref,
    left,
    y + 28,
    10,
    silk,
    bold,
  );
  if (model.ref)
    text(
      "Émise le " + model.issueDate,
      left + (specimen ? 188 : 135),
      y + 28,
      10,
      ivory,
    );
  y -= 36;
  if (brand.length > 3) {
    for (const v of wrap(s.business, span, 12, bold)) {
      space(20);
      text(v, left, y, 12, plum, bold);
      y -= 18;
    }
    y -= 12;
  }
  if (!model.ref) {
    text("Date d’émission  ·  " + model.issueDate, left, y, 10, muted);
    y -= 29;
  }
  type InfoLine = { value: string; size: number; font: PDFFont };
  const columnWidth = span / 2 - 16;
  function contact(name: string, details: string[]): InfoLine[] {
    return [
      ...wrap(name, columnWidth, 12, bold).map((value) => ({
        value,
        size: 12,
        font: bold,
      })),
      ...details.flatMap((v) =>
        wrap(v, columnWidth, 10, regular).map((value) => ({
          value,
          size: 10,
          font: regular,
        })),
      ),
    ];
  }
  const seller = contact(
    s.issuer?.legal_name ?? s.business,
    s.issuer
      ? [
          s.issuer.address,
          "SIREN " + s.issuer.siren,
          ...(s.issuer.vat_number ? ["TVA " + s.issuer.vat_number] : []),
        ]
      : [],
  );
  const buyer = s.buyer
    ? contact(s.buyer, s.buyerAddress ? [s.buyerAddress] : [])
    : [];
  const rowCount = Math.max(seller.length, buyer.length);
  space(26 + rowCount * 16);
  text("ÉMETTEUR", left, y, 9, rose, bold);
  const split = left + span / 2 + 16;
  if (s.buyer)
    text(model.ref ? "FACTURÉ À" : "DESTINATAIRE", split, y, 9, rose, bold);
  y -= 23;
  for (let i = 0; i < rowCount; i++) {
    space(16);
    for (const [item, x] of [
      [seller[i], left],
      [buyer[i], split],
    ] as const) {
      if (item)
        text(
          item.value,
          x,
          y,
          item.size,
          item.font === bold ? ink : muted,
          item.font,
        );
    }
    y -= i === 0 ? 19 : 16;
  }
  y -= 18;
  const service = wrap(s.service, model.ref ? span - 196 : span, 12, bold);
  const rows = model.rows.slice(model.ref ? 1 : 0);
  const totalHeight = (rows.length - 1) * 24 + 88;
  space(83 + Math.min(3, service.length) * 17);
  rule(y);
  y -= 23;
  text(
    s.kind === "visit" ? "PRESTATION" : "RENDEZ-VOUS PRÉVU",
    left,
    y,
    9,
    rose,
    bold,
  );
  if (model.ref) {
    text("QTÉ", right - 142, y, 9, rose, bold, true);
    text("PRIX UNITAIRE HT", right - 16, y, 9, rose, bold, true);
  }
  y -= 24;
  if (model.ref) {
    text("1", right - 146, y, 12, ink, regular, true);
    text(model.rows[0]![1], right - 16, y, 12, ink, bold, true);
  }
  for (const [i, v] of service.entries()) {
    space(i === service.length - 1 ? 44 : 17);
    text(v, left, y, 12, ink, bold);
    y -= 17;
  }
  text(model.visitDate, left, y - 2, 10, muted);
  y -= 23;
  rule(y);
  y -= 30;
  space(totalHeight);
  for (const [i, [name, amount]] of rows.entries()) {
    if (i === rows.length - 1) {
      y -= 18;
      page.drawRectangle({
        x: left,
        y: y - 32,
        width: span,
        height: 56,
        color: blush,
      });
      text(name, left + 16, y - 8, 12, plum, bold);
      text(amount, right - 16, y - 12, 22, plum, bold, true);
      y -= 61;
    } else {
      const strong = name === "Total TTC";
      text(
        name,
        left + 172,
        y,
        10.5,
        strong ? ink : muted,
        strong ? bold : regular,
      );
      text(amount, right - 16, y, 11, ink, strong ? bold : regular, true);
      y -= 24;
    }
  }
  const notes = [...model.notes, ...(s.issuer ? [s.issuer.legal_details] : [])];
  const lines = notes.map((v) => wrap(v, span, 9.5, regular));
  const noteHeight = lines.reduce((n, block) => n + block.length * 14 + 4, 0);
  space(noteHeight + 27);
  y = Math.min(y, 112 + noteHeight);
  text("INFORMATIONS", left, y, 9, rose, bold);
  y -= 20;
  for (const block of lines) {
    for (const v of block) {
      space(14);
      text(v, left, y, 9.5, muted);
      y -= 14;
    }
    y -= 4;
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    rule(57);
    text("Édité avec Higani", left, 34, 9, muted);
    text(
      ref + "   ·   " + (i + 1) + " / " + pages.length,
      right,
      34,
      9,
      muted,
      regular,
      true,
    );
  });
  return pdf.save();
}
