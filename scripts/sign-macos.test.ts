import type { SignOptions } from "@electron/osx-sign";
import { afterEach, expect, it, vi } from "vite-plus/test";

import sign from "./sign-macos.ts";

const { lookup, signApplication } = vi.hoisted(() => ({
  lookup: vi.fn(),
  signApplication: vi.fn(),
}));
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("@electron/osx-sign", () => ({ sign: signApplication }));

const app = "Lynxus Pro.app";
const unavailable = new Error("codesign: The timestamp service is not available.");

afterEach(() => {
  vi.resetAllMocks();
});

it("retries Apple timestamps over IPv4 without dropping per-file signing settings", async () => {
  lookup.mockResolvedValue({ address: "192.0.2.1" });
  signApplication
    .mockRejectedValueOnce(unavailable)
    .mockImplementationOnce((retry: SignOptions) => {
      expect(retry.optionsForFile?.(app, { platform: "darwin" })).toEqual({
        entitlements: "app.plist",
        timestamp: "http://192.0.2.1/ts01",
      });
      expect(retry.optionsForFile?.("helper", { platform: "darwin" })).toEqual({
        timestamp: "https://example.invalid/tsa",
      });
      throw unavailable;
    });
  const result = sign({
    app,
    optionsForFile: (file) =>
      file === app ? { entitlements: "app.plist" } : { timestamp: "https://example.invalid/tsa" },
  });
  await expect(result).rejects.toBe(unavailable);
  expect(lookup).toHaveBeenCalledWith("timestamp.apple.com", { family: 4 });
  expect(signApplication).toHaveBeenCalledTimes(2);
});

it("propagates unrelated signing failures without retrying", async () => {
  const denied = new Error("codesign: Permission denied");
  signApplication.mockRejectedValueOnce(denied);
  await expect(sign({ app })).rejects.toBe(denied);
  expect(lookup).not.toHaveBeenCalled();
});
