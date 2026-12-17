function downloadPage(value: string | undefined): string | undefined {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
}

export const DESKTOP_DOWNLOAD_URL = downloadPage(
  import.meta.env.VITE_LYNXUS_PRO_DESKTOP_DOWNLOAD_URL,
);
export const MOBILE_APP_URL = downloadPage(import.meta.env.VITE_LYNXUS_PRO_MOBILE_DOWNLOAD_URL);
