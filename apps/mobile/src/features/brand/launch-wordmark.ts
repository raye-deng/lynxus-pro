/** The product name is translated only for Chinese; use the canonical name elsewhere. */
export function launchWordmark(locale: string): "灵枢" | "Lynxus" {
  return /^zh(?:[-_]|$)/i.test(locale) ? "灵枢" : "Lynxus";
}
