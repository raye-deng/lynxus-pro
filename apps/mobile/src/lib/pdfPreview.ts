/** PDF handoffs must not open arbitrary app or script schemes. */
export function pdfOpenTarget(uri: string): "browser" | "local" | null {
  try {
    const url = new URL(uri);
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname && !url.username && !url.password
    ) return "browser";
    if (url.protocol === "file:" || url.protocol === "content:") return "local";
  } catch {
    // Invalid URL.
  }
  return null;
}

export function isPdfPreviewUri(uri: string): boolean {
  return pdfOpenTarget(uri) !== null && /\.pdf$/i.test(new URL(uri).pathname);
}
