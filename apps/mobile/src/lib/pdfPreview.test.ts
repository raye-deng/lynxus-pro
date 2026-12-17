import { describe, expect, it } from "vite-plus/test";
import { isPdfPreviewUri, pdfOpenTarget } from "./pdfPreview";

describe("external PDF routing", () => {
  it.each([
    ["https://environment.test/api/assets/token/Syllabus.PDF?x=1#page=8", "browser", true],
    ["http://127.0.0.1:3000/report.pdf", "browser", true],
    ["https://environment.test/index.html?file=syllabus.pdf", "browser", false],
    ["https://environment.test/api/assets/opaque", "browser", false],
    ["file:///local/document.pdf", "local", true],
    ["content://media/document", "local", false],
    ["https://username:password@environment.test/report.pdf", null, false],
    ["intent://open/document.pdf", null, false],
    ["javascript:alert(1)", null, false],
    ["data:application/pdf,PDFrender", null, false],
    ["invalid", null, false],
  ] as const)("%s classifies as %s", (uri, target, isPdf) => {
    expect(pdfOpenTarget(uri)).toBe(target);
    expect(isPdfPreviewUri(uri)).toBe(isPdf);
  });
});
