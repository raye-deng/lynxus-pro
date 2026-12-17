function legalSite() {
  try {
    const url = new URL(process.env.EXPO_PUBLIC_LYNXUS_PRO_LEGAL_URL?.trim() ?? "");
    if (url.protocol !== "https:" || url.username || url.password) return null;
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/\/+$/, "") + "/";
    return url;
  } catch {
    return null;
  }
}

const site = legalSite();
export const hasBrandedLegalSite = site !== null;

function legalDocumentUrl(path: string): string {
  return site ? new URL(path, site).toString() : "";
}

const PRIVACY_POLICY_URL = legalDocumentUrl("privacy-policy");
const SECURITY_POLICY_URL = legalDocumentUrl("security-policy");
const TERMS_OF_SERVICE_URL = legalDocumentUrl("terms-of-service");
export const LEGAL_URL = legalDocumentUrl("legal");

const ALLOWED_LEGAL_DOCUMENT_URLS = [
  LEGAL_URL,
  PRIVACY_POLICY_URL,
  TERMS_OF_SERVICE_URL,
  SECURITY_POLICY_URL,
] as const;

function webDocumentIdentity(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;

    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    return `${url.origin}${pathname}`;
  } catch {
    return null;
  }
}

const ALLOWED_LEGAL_DOCUMENT_IDENTITIES = new Set(
  ALLOWED_LEGAL_DOCUMENT_URLS.map(webDocumentIdentity).filter(
    (value): value is string => value !== null,
  ),
);

export function isLegalDocumentUrl(value: string): boolean {
  const identity = webDocumentIdentity(value);
  return identity !== null && ALLOWED_LEGAL_DOCUMENT_IDENTITIES.has(identity);
}
