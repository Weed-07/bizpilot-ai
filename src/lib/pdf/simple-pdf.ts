import "server-only";

export type PdfLine = {
  text: string;
  bold?: boolean;
  size?: number;
  spacing?: number;
  indent?: number;
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 40;
const MARGIN_TOP = 52;
const MARGIN_BOTTOM = 46;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

function sanitize(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7e]/g, "?");
}

function escapePdf(text: string): string {
  return sanitize(text).replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function wrapText(text: string, size: number, maxWidth: number): string[] {
  const maxChars = Math.max(12, Math.floor(maxWidth / (size * 0.52)));
  const paragraphs = sanitize(text).split(/\r?\n/);
  const output: string[] = [];
  for (const paragraph of paragraphs) {
    if (paragraph.length <= maxChars) {
      output.push(paragraph);
      continue;
    }
    let current = "";
    for (const word of paragraph.split(/\s+/)) {
      if (!word) continue;
      if (word.length > maxChars) {
        if (current) {
          output.push(current);
          current = "";
        }
        for (let index = 0; index < word.length; index += maxChars) {
          output.push(word.slice(index, index + maxChars));
        }
        continue;
      }
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length > maxChars) {
        if (current) output.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) output.push(current);
  }
  return output.length > 0 ? output : [""];
}

type PositionedLine = {
  x: number;
  y: number;
  size: number;
  bold: boolean;
  text: string;
};

export function buildSimplePdf(lines: PdfLine[]): Uint8Array {
  const pages: PositionedLine[][] = [];
  let currentPage: PositionedLine[] = [];
  let cursorY = PAGE_HEIGHT - MARGIN_TOP;

  const pushPage = () => {
    if (currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
    }
    cursorY = PAGE_HEIGHT - MARGIN_TOP;
  };

  for (const rawLine of lines) {
    const size = Math.max(7, Math.min(22, rawLine.size ?? 10));
    const bold = Boolean(rawLine.bold);
    const spacing = rawLine.spacing ?? Math.round(size * 1.45);
    const indent = rawLine.indent ?? 0;
    const wrapped = wrapText(rawLine.text ?? "", size, CONTENT_WIDTH - indent);
    for (const part of wrapped) {
      if (cursorY - spacing < MARGIN_BOTTOM) pushPage();
      cursorY -= spacing;
      currentPage.push({ x: MARGIN_X + indent, y: cursorY, size, bold, text: part });
    }
  }
  pushPage();
  if (pages.length === 0) pages.push([]);

  const pageCount = pages.length;
  const firstPageObjectId = 5;
  const pageObjectIds = pages.map((_, index) => firstPageObjectId + index * 2);
  const contentObjectIds = pages.map((_, index) => firstPageObjectId + index * 2 + 1);

  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>`,
  );
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

  pages.forEach((pageLines, index) => {
    const contentStream = pageLines
      .map((line) => {
        const font = line.bold ? "/F2" : "/F1";
        return `BT ${font} ${line.size} Tf 1 0 0 1 ${line.x.toFixed(2)} ${line.y.toFixed(2)} Tm (${escapePdf(line.text)}) Tj ET`;
      })
      .join("\n");
    const contentLength = Buffer.byteLength(contentStream, "latin1");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjectIds[index]} 0 R >>`,
    );
    objects.push(`<< /Length ${contentLength} >>\nstream\n${contentStream}\nendstream`);
  });

  const chunks: string[] = ["%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(chunks[0], "latin1");

  objects.forEach((body, index) => {
    offsets.push(byteOffset);
    const chunk = `${index + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(chunk);
    byteOffset += Buffer.byteLength(chunk, "latin1");
  });

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xref, trailer);

  return Buffer.from(chunks.join(""), "latin1");
}

export function pdfResponse(
  fileName: string,
  lines: PdfLine[],
): Response {
  const bytes = buildSimplePdf(lines);
  const safeName = fileName.replace(/[^A-Za-z0-9._-]+/g, "-") || "document.pdf";
  return new Response(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
