import { chromium, type Browser } from "playwright";

// One headless Chromium for the process; launching per export is slow.
const globalForExport = globalThis as unknown as { pdfBrowser?: Promise<Browser> };

/** The browser that renders exports: PDFs, and the diagrams embedded in a document. */
export function exportBrowser(): Promise<Browser> {
  globalForExport.pdfBrowser ??= chromium.launch({ headless: true }).catch((err: unknown) => {
    globalForExport.pdfBrowser = undefined;
    throw err;
  });
  return globalForExport.pdfBrowser;
}
