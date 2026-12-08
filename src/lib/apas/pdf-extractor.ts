import path from "node:path";
import { pathToFileURL } from "node:url";

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  lines: string[];
  charCount: number;
}

export interface PdfExtractionResult {
  pages: ExtractedPdfPage[];
  pageCount: number;
  totalCharCount: number;
  isScannedOrUnreadable: boolean;
}

interface TextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
}

/**
 * Extracts text from every page of a PDF buffer while preserving page boundaries
 * and tabular line alignment by grouping text fragments on shared Y baselines.
 */
export async function extractPdfPages(
  buffer: Uint8Array | ArrayBuffer,
): Promise<PdfExtractionResult> {
  // pdfjs-dist v6 rejects Node Buffer subclasses; copy into a pure Uint8Array
  const bytes =
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));

  // Dynamic import keeps pdfjs-dist server-safe in Next.js Turbopack
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // Resolve workerSrc cleanly for Node.js fake worker
  if (pdfjs.GlobalWorkerOptions) {
    const workerPath = path.join(
      process.cwd(),
      "node_modules",
      "pdfjs-dist",
      "legacy",
      "build",
      "pdf.worker.mjs",
    );
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
  }

  const loadingTask = pdfjs.getDocument({
    data: bytes,
    useWorkerFetch: false,
    disableFontFace: true,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  const pages: ExtractedPdfPage[] = [];
  let totalCharCount = 0;

  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const rawItems = content.items as TextItemLike[];

      // Group items into rows by Y coordinate (within 2.5pt tolerance)
      const rows: Array<{ y: number; items: Array<{ x: number; text: string }> }> = [];

      for (const item of rawItems) {
        const str = item.str ?? "";
        if (!str.trim()) continue;
        const x = item.transform?.[4] ?? 0;
        const y = item.transform?.[5] ?? 0;

        let targetRow = rows.find((r) => Math.abs(r.y - y) <= 2.5);
        if (!targetRow) {
          targetRow = { y, items: [] };
          rows.push(targetRow);
        }
        targetRow.items.push({ x, text: str });
      }

      // Sort rows top-to-bottom (higher Y first in PDF coordinate space)
      rows.sort((a, b) => b.y - a.y);

      const lines = rows
        .map((row) => {
          row.items.sort((a, b) => a.x - b.x);
          return row.items
            .map((it) => it.text.trim())
            .filter(Boolean)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
        })
        .filter(Boolean);

      const text = lines.join("\n");
      totalCharCount += text.length;
      pages.push({
        pageNumber: p,
        text,
        lines,
        charCount: text.length,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  const avgChars = doc.numPages > 0 ? totalCharCount / doc.numPages : 0;
  const isScannedOrUnreadable = doc.numPages === 0 || totalCharCount < 100 || avgChars < 35;

  return {
    pages,
    pageCount: doc.numPages,
    totalCharCount,
    isScannedOrUnreadable,
  };
}
