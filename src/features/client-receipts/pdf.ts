import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, rgb, PageSizes } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { describeDocument, type Snapshot } from "./document";

const ink = rgb(0.1, 0.12, 0.19),
  purple = rgb(0.26, 0.21, 0.56),
  muted = rgb(0.3, 0.34, 0.42);
const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim();

export async function renderPdf(id: string, s: Snapshot) {
  const model = describeDocument(s);
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(
    await readFile(
      join(
        process.cwd(),
        "node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
      ),
    ),
    { subset: true },
  );
  const chars = new Set(font.getCharacterSet());
  pdf.setTitle(model.title + " " + (model.ref ?? id));
  pdf.setCreationDate(new Date(s.issued));
  let page = pdf.addPage(PageSizes.A4),
    y = 784;
  function text(
    value: string,
    x: number,
    at: number,
    size: number,
    color = ink,
  ) {
    const safe = clean(value);
    // An unsupported glyph must not silently change a buyer's name or amount.
    if (Array.from(safe).some((c) => !chars.has(c.codePointAt(0)!)))
      throw Error("unsupported_glyph");
    page.drawText(safe, { x, y: at, size, font, color });
  }
  function space(h: number) {
    if (y - h < 62) {
      page = pdf.addPage(PageSizes.A4);
      y = 780;
      text(model.ref ?? id, 46, y, 9, muted);
      y -= 32;
    }
  }
  function paragraph(value: string, size = 11, color = ink) {
    let line = "";
    const flush = () => {
      space(size + 6);
      text(line, 46, y, size, color);
      y -= size + 6;
      line = "";
    };
    for (const word of clean(value).split(" ")) {
      if (line && font.widthOfTextAtSize(line + " " + word, size) > 500)
        flush();
      if (line) line += " ";
      if (font.widthOfTextAtSize(word, size) <= 500) line += word;
      else
        for (const ch of word) {
          if (font.widthOfTextAtSize(line + ch, size) > 500) flush();
          line += ch;
        }
    }
    if (line) flush();
  }
  function rule() {
    page.drawLine({
      start: { x: 46, y },
      end: { x: 549, y },
      thickness: 0.65,
      color: rgb(0.82, 0.83, 0.88),
    });
    y -= 23;
  }
  text("H I G A N I", 46, y, 11, purple);
  text("Émis le " + model.issueDate, 370, y, 10, muted);
  y -= 47;
  paragraph(model.title, 25);
  paragraph(model.ref ?? id, 10, purple);
  y -= 10;
  rule();
  paragraph("ÉMETTEUR", 9, purple);
  paragraph(s.issuer?.legal_name ?? s.business, 14);
  if (s.issuer) {
    paragraph(s.issuer.address);
    paragraph(
      "SIREN " +
        s.issuer.siren +
        (s.issuer.vat_number ? "   /   TVA " + s.issuer.vat_number : ""),
      10,
      muted,
    );
    paragraph(s.issuer.legal_details, 10, muted);
  }
  if (s.buyer) {
    y -= 10;
    paragraph("CLIENT", 9, purple);
    paragraph(s.buyer, 13);
    if (s.buyerAddress) paragraph(s.buyerAddress);
  }
  y -= 12;
  space(86);
  rule();
  paragraph(
    (s.kind === "visit" ? "PRESTATION DU " : "RENDEZ-VOUS PRÉVU LE ") +
      model.visitDate,
    10,
    purple,
  );
  paragraph(s.service, 14);
  y -= 12;
  space(32 * model.rows.length + 42);
  for (const [i, [name, amount]] of model.rows.entries()) {
    const last = i === model.rows.length - 1;
    if (last) {
      page.drawRectangle({
        x: 38,
        y: y - 10,
        width: 519,
        height: 32,
        color: rgb(0.94, 0.93, 0.99),
      });
    }
    const size = last ? 12 : 11;
    text(name, 46, y, size);
    text(
      amount,
      546 - font.widthOfTextAtSize(clean(amount), size),
      y,
      size,
      purple,
    );
    y -= 30;
  }
  y -= 8;
  for (const note of model.notes) paragraph(note, 10, muted);
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    text(
      (model.ref ?? id) + "    /    " + (i + 1) + " sur " + pages.length,
      46,
      34,
      9,
      muted,
    );
  });
  return pdf.save();
}
