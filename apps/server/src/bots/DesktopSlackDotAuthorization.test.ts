// @effect-diagnostics nodeBuiltinImport:off globalFetch:off - Tests exercise a real loopback callback without contacting Slack.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";
import {
  makeDesktopSlackDotAuthorization,
  type StoredSlackDotGrant,
} from "./DesktopSlackDotAuthorization.ts";

const input = {
  action: "authorize",
  clientId: "1234567.1234568",
  team: "T1234567",
  channel: "D1234567",
  dot: "UDOT1234",
  allowPairedDevices: true,
} as const;
const owner = "UOWNER12";
function setup(wrongDot = false, fileScope = true) {
  let current: StoredSlackDotGrant | null = null;
  let issued: URL | null = null;
  const exchanged: string[] = [];
  const requests: typeof fetch = async (u, request) => {
    const url = new URL(String(u));
    expect(url.origin).toBe("https://slack.com");
    if (url.pathname.endsWith(".access")) {
      const fields = new URLSearchParams(String(request?.body));
      const verifier = fields.get("code_verifier");
      expect(
        createHash("sha256")
          .update(verifier ?? "")
          .digest("base64url"),
      ).toBe(issued?.searchParams.get("code_challenge"));
      exchanged.push(fields.get("code") ?? "");
      return Response.json({
        ok: true,
        team: { id: input.team },
        authed_user: {
          id: owner,
          scope: "chat:write,im:read,im:history" + (fileScope ? ",files:write" : ""),
          access_token: "xoxp-test-fixture",
        },
      });
    }
    if (url.pathname.endsWith("auth.test"))
      return Response.json({ ok: true, user_id: owner, team_id: input.team });
    if (url.pathname.endsWith("conversations.info")) {
      return Response.json({
        ok: true,
        channel: { id: input.channel, user: wrongDot ? "UOTHER12" : input.dot, is_im: true },
      });
    }
    throw Error("unexpected call");
  };
  const auth = makeDesktopSlackDotAuthorization(
    {
      get: async () => current,
      set: async (value) => {
        current = value;
      },
      remove: async () => {
        current = null;
      },
    },
    { request: requests, port: 0 },
  );
  const start = async () => {
    issued = new URL(await auth.start(input));
    const callback = new URL(issued.searchParams.get("redirect_uri") ?? "");
    callback.searchParams.set("code", "mock-code");
    callback.searchParams.set("state", issued.searchParams.get("state") ?? "");
    return { issued, callback };
  };
  return { auth, start, exchanged };
}

describe("Desktop Bot authorization", () => {
  it("does not exchange wrong state, approves the original DM and returns no token to the browser", async () => {
    const { auth, start, exchanged } = setup();
    try {
      const { issued, callback } = await start();
      expect(issued.href).toContain("https://slack.com/oauth/v2/authorize");
      expect(issued.searchParams.get("user_scope")).toBe(
        "chat:write,im:read,im:history,files:write",
      );
      expect(issued.searchParams.get("scope")).toBe("");
      const invalid = new URL(callback);
      invalid.searchParams.set("state", "a".repeat(43));
      expect((await fetch(invalid)).status).toBe(403);
      expect(exchanged).toEqual([]);
      const valid = await fetch(callback);
      expect(valid.status).toBe(200);
      expect(await valid.text()).not.toContain("xoxp");
      expect((await auth.getGrant())?.channel).toBe(input.channel);
      expect((await auth.getGrant())?.canUploadFile).toBe(true);
      expect(auth.phase()).toBe("ready");
      expect(exchanged).toEqual(["mock-code"]);
    } finally {
      await auth.disconnect();
    }
  });

  it("requests files by default but does not grant upload when Slack omits the scope", async () => {
    const { auth, start } = setup(false, false);
    try {
      const { issued, callback } = await start();
      expect(issued.searchParams.get("user_scope")?.split(",")).toContain("files:write");
      expect((await fetch(callback)).status).toBe(200);
      expect((await auth.getGrant())?.canUploadFile).not.toBe(true);
    } finally {
      await auth.disconnect();
    }
  });

  it("never persists a token when the direct-message recipient does not match", async () => {
    const { auth, start } = setup(true);
    try {
      const { callback } = await start();
      expect((await fetch(callback)).status).toBe(400);
      expect(await auth.getGrant()).toBeNull();
      expect(auth.phase()).toBe("failed");
    } finally {
      await auth.disconnect();
    }
  });
});
