import { DEFAULT_HOSTED_APP_URL } from "@lynxus-pro/shared/connectAuth";
import { afterEach, expect, it, vi } from "vite-plus/test";

import assetLinks from "../web/public/.well-known/assetlinks.json";
import appleAppSiteAssociation from "../web/public/.well-known/apple-app-site-association.json";

// Keep config parsing independent of local env files and build credentials.
vi.mock("../../scripts/lib/public-config.ts", () => ({
  loadRepoEnv: () => ({ APP_VARIANT: process.env.APP_VARIANT }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

async function loadConfig(variant: string | undefined) {
  vi.resetModules();
  vi.stubEnv("APP_VARIANT", variant);
  return (await import("./app.config.ts")).default;
}

it.each(["prod", ""])("rejects APP_VARIANT=%j before selecting production IDs", async (value) => {
  await expect(loadConfig(value)).rejects.toThrow(
    "APP_VARIANT must be development, preview, or production.",
  );
});

it.each([
  [undefined, "cn.makesall.lynxus.pro"],
  ["development", "cn.makesall.lynxus.pro.dev"],
  ["preview", "cn.makesall.lynxus.pro.preview"],
  ["production", "cn.makesall.lynxus.pro"],
])("keeps the iOS and Android identifiers for APP_VARIANT=%j", async (value, identifier) => {
  const config = await loadConfig(value);
  const iosId = value === undefined || value === "production" ? "cn.makesall.lynxus" : identifier;
  expect(config.ios?.bundleIdentifier).toBe(iosId);
  expect(config.ios?.appleTeamId).toBe("SASMKU853H");
  expect(config.android?.package).toBe(identifier);
  // Copied thread links open this app only while app.t3.codes lists it.
  const host = new URL(DEFAULT_HOSTED_APP_URL).host;
  expect(config.ios?.associatedDomains).toContain(`applinks:${host}`);
  expect(appleAppSiteAssociation.applinks.details[0]?.appIDs).toContain(
    `${config.ios?.appleTeamId}.${iosId}`,
  );
  expect(config.android?.intentFilters?.[0]?.data).toEqual([
    { scheme: "https", host, pathPrefix: "/threads/" },
  ]);
  expect(config.android?.intentFilters?.[0]?.autoVerify).toBe(
    assetLinks.some((link) => link.target.package_name === identifier),
  );
});
