import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { magpieUsage, readMagpieUsage } from "./magpieUsage.ts";

describe("magpieUsage", () => {
  const quota = {
    provider: "codex",
    user: "enterprise@example.test",
    plan: "ent26",
    readAt: "2026-12-04T13:57:52+08:00",
    windows: [{ name: "Spending limit", used: 7.984, resetsAt: "2027-01-01T08:00:01+08:00" }],
  };
  const requests = { rows: [{ provider: "codex", providerAccount: "enterprise@example.test" }] };

  it("shows the actual routed Enterprise account's monthly limit", () => {
    expect(magpieUsage({ data: [quota] }, requests, "codex")).toMatchObject([
      {
        email: "enterprise@example.test",
        plan: "ChatGPT Enterprise Subscription",
        usageLimits: {
          checkedAt: "2026-12-04T05:57:52.000Z",
          windows: [{ kind: "monthly", usedPercent: 7.984, resetsAt: "2027-01-01T00:00:01.000Z" }],
        },
      },
    ]);
  });

  it("does not substitute a login when routing or quota identity is unknown", () => {
    expect(magpieUsage({ data: [quota] }, { rows: [] }, "codex")).toEqual([]);
    expect(
      magpieUsage(
        { data: [quota] },
        { rows: [{ provider: "claude", providerAccount: quota.user }] },
        "codex",
      ),
    ).toEqual([]);
    expect(magpieUsage({ data: [quota, quota] }, requests, "codex")).toEqual([]);
    expect(
      magpieUsage(
        { data: [{ ...quota, windows: [{ name: "Unknown", used: 0, text: true }] }] },
        requests,
        "codex",
      ),
    ).toEqual([]);
  });

  it("matches Claude quotas by provider and account even when a login also has Codex", () => {
    const claude = {
      ...quota,
      provider: "claude",
      plan: "pro",
      windows: [
        { name: "5 hours", used: 23 },
        { name: "7 days", used: 100 },
        { name: "7 days · Opus", used: 15 },
      ],
    };
    expect(
      magpieUsage(
        { data: [quota, claude] },
        { rows: [{ provider: "xiaomi" }, { provider: "claude", providerAccount: quota.user }] },
        "codex",
      ),
    ).toMatchObject([
      {
        driver: "claudeAgent",
        plan: "pro",
        usageLimits: {
          windows: [
            { id: "five_hour", usedPercent: 23 },
            { id: "seven_day", usedPercent: 100 },
            { id: "seven_day_opus", usedPercent: 15 },
          ],
        },
      },
    ]);
  });

  it("keeps readable Claude subscriptions when the CLI routed to Codex or history is missing", () => {
    const claude = {
      ...quota,
      provider: "claude",
      plan: "pro",
      windows: [
        { name: "5 hours", used: 0 },
        { name: "7 days", used: 18 },
      ],
    };
    const quotas = { data: [quota, claude, { ...claude, user: "unreadable", windows: [] }] };
    const accounts = magpieUsage(quotas, requests, "claude");
    expect(accounts.map(({ driver }) => driver)).toEqual(["codex", "claudeAgent"]);
    expect(magpieUsage(quotas, undefined, "claude")).toEqual([accounts[1]]);
    expect(accounts[1]?.usageLimits.windows.map(({ usedPercent }) => usedPercent)).toEqual([0, 18]);
  });

  it.effect("only contacts a confirmed local Magpie and maps the routed account", () =>
    Effect.gen(function* () {
      const urls: string[] = [];
      const client = HttpClient.make((request) =>
        Effect.sync(() => {
          const url = new URL(request.url);
          urls.push(request.url);
          if (url.pathname === "/api/hello") return Response.json({ name: "magpie" });
          if (url.pathname === "/v1/magpie/quotas") return Response.json({ data: [quota] });
          expect(url.searchParams.get("agent")).toBe("claude");
          expect(url.searchParams.get("via")).toBe("through");
          return Response.json(requests);
        }).pipe(Effect.map((response) => HttpClientResponse.fromWeb(request, response))),
      );
      expect(
        yield* readMagpieUsage("https://remote.example.test", "claude").pipe(
          Effect.provideService(HttpClient.HttpClient, client),
        ),
      ).toBeUndefined();
      expect(urls).toEqual([]);
      expect(
        yield* readMagpieUsage("http://127.0.0.1:3425", "claude").pipe(
          Effect.provideService(HttpClient.HttpClient, client),
        ),
      ).toMatchObject([{ email: quota.user }]);
    }),
  );

  it.effect("keeps a confirmed gateway refreshable before an account is identified", () =>
    Effect.gen(function* () {
      const client = HttpClient.make((request) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            Response.json(
              new URL(request.url).pathname === "/api/hello"
                ? { name: "magpie" }
                : new URL(request.url).pathname === "/v1/magpie/quotas"
                  ? { data: [quota] }
                  : { rows: [] },
            ),
          ),
        ),
      );
      expect(
        yield* readMagpieUsage("http://127.0.0.1:3425", "claude").pipe(
          Effect.provideService(HttpClient.HttpClient, client),
        ),
      ).toEqual([]);
    }),
  );
});
