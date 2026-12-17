import { ProviderDriverKind } from "@lynxus-pro/contracts";
import { describe, expect, it } from "vite-plus/test";
import { collectLimitPools, subscriptionLimitCards, subscriptionLimitReading, type LimitAccount } from "./usageLimits.ts";

const checkedAt = "2026-12-08T04:00:00Z";
const now = Date.parse(checkedAt);
const driver = ProviderDriverKind.make("codex");
const account = (
  key: string,
  windows: LimitAccount["limits"]["windows"],
  displayName = key,
): LimitAccount => ({
  key, driver, displayName, email: undefined, plan: undefined, accentColor: undefined,
  environments: [], sourceLabel: "Magpie", redeem: null,
  limits: { checkedAt, windows },
});
const weekly = { id: "7d", kind: "weekly", label: "7 days", usedPercent: 78 } as const;
const monthly = { id: "spending", kind: "monthly", label: "Spending limit", usedPercent: 17 } as const;

describe("subscription limit cards", () => {
  it("has no phantom allowance columns when different subscriptions report different windows", () => {
    const pool = collectLimitPools([account("A", [weekly]), account("B", [monthly]), account("C", [monthly, weekly]), account("D", [])], now)[0]!;
    const result = subscriptionLimitCards(pool);
    expect(result.map(({ account, rows }) => [account.key, rows.map((row) => row.member.window.id)]))
      .toEqual([["A", ["7d"]], ["B", ["spending"]], ["C", ["7d", "spending"]]]);
    expect(result[0]!.rows[0]!.member.window.resetsAt).toBeUndefined();
  });

  it("shows no usable session quota when a weekly cap is exhausted and clocks are missing", () => {
    const session = { id: "5h", kind: "session", label: "5 hours", usedPercent: 40 } as const;
    const capped = { ...weekly, usedPercent: 100 };
    const pool = collectLimitPools([account("A", [session, capped])], now)[0]!;
    const card = subscriptionLimitCards(pool)[0]!;
    expect(card.rows.map(({ member }) => subscriptionLimitReading(member.window))).toEqual([
      { remaining: 0, state: "depleted" }, { remaining: 0, state: "depleted" },
    ]);
    expect(card.rows[0]!.member.window.resetsAt).toBeUndefined();
  });

  it("keeps the card order stable if resets reorder the pooled columns", () => {
    const earlier = { ...weekly, resetsAt: "2026-12-08T05:00:00Z" };
    const later = { ...weekly, resetsAt: "2026-12-09T05:00:00Z" };
    const pool = collectLimitPools([account("Z", [earlier]), account("A", [later])], now)[0]!;
    expect(pool.accounts.map((value) => value.key)).toEqual(["Z", "A"]);
    expect(subscriptionLimitCards(pool).map(({ account }) => account.key)).toEqual(["A", "Z"]);
  });

  it("keeps reset metadata and the existing per-window lookup identity", () => {
    const timed = { ...monthly, resetsAt: "2026-12-18T00:00:00Z" };
    const pool = collectLimitPools([account("A", [timed])], now)[0]!;
    const row = subscriptionLimitCards(pool)[0]!.rows[0]!;
    expect(row.poolWindowId).toBe(pool.windows[0]!.id);
    expect(row.reset?.member.account.key).toBe("A");
    expect(row.member.window.id).toBe(timed.id);
  });

  it("does not hide a Cursor account's only total because another account has Auto and API", () => {
    const cursor = ProviderDriverKind.make("cursor");
    const total = { ...monthly, id: "totalPercentUsed" };
    const auto = { ...monthly, id: "autoPercentUsed" };
    const api = { ...monthly, id: "apiPercentUsed" };
    const pool = collectLimitPools([
      { ...account("A", [total]), driver: cursor },
      { ...account("B", [total, auto, api]), driver: cursor },
    ], now)[0]!;
    expect(subscriptionLimitCards(pool).map(({ rows }) => rows.map((row) => row.member.window.id)))
      .toEqual([["totalPercentUsed"], ["autoPercentUsed", "apiPercentUsed"]]);
  });

  it.each([
    [17, 83, "available"], [78, 22, "low"], [100, 0, "depleted"],
    [105, 0, "depleted"], [NaN, null, "unknown"], [-1, null, "unknown"],
  ] as const)("classifies utilization %s and reports the remaining value", (usedPercent, remaining, state) => {
    expect(subscriptionLimitReading({ usedPercent })).toEqual({ remaining, state });
  });
});
