import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@lynxus-pro/contracts";
import { CHATGPT_USAGE_URL } from "@lynxus-pro/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { UsageLimitsPooled } from "./UsageLimitsPooled";

const checkedAt = "2026-10-25T16:00:00.000Z";

function managedChatGpt(instanceId: string, displayName: string): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(instanceId),
    driver: ProviderDriverKind.make("codex"),
    displayName,
    enabled: true,
    installed: true,
    version: "0.164.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt,
      windows: [],
      unavailable: { reason: "unsupported", message: "Track usage in ChatGPT." },
      externalUsage: { label: "ChatGPT usage", url: CHATGPT_USAGE_URL },
    },
  };
}

describe("UsageLimitsPooled ChatGPT usage card", () => {
  it("names the managed connections it covers", async () => {
    const presentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [
              managedChatGpt("chatgpt_work", "ChatGPT Work"),
              managedChatGpt("chatgpt_personal", "ChatGPT Personal"),
            ],
          },
        },
      ],
    ]);
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={Date.parse(checkedAt)} />,
    );

    await expect
      .element(screen.getByText("ChatGPT Work on Desk, ChatGPT Personal on Desk"))
      .toBeVisible();
    await expect
      .element(screen.getByText("View usage in ChatGPT with your connected account."))
      .toBeVisible();
  });
});

describe("UsageLimitsPooled quota countdown", () => {
  it("skips elapsed resets while waiting for refreshed account data", async () => {
    function account(instanceId: string, usedPercent: number, resetsAt: string): ServerProvider {
      return {
        ...managedChatGpt(instanceId, instanceId),
        usageLimits: {
          checkedAt,
          windows: [{ id: "weekly", label: "Weekly", kind: "weekly", usedPercent, resetsAt }],
        },
      };
    }
    const presentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [
              account("Work", 20, "2026-10-25T17:00:00.000Z"),
              account("Personal", 60, "2026-10-25T18:00:00.000Z"),
            ],
          },
        },
      ],
    ]);
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={Date.parse("2026-10-25T17:30:00Z")} />,
    );
    await expect.element(screen.getByText("Awaiting refreshed limits", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("resets in 30m", { exact: true })).toBeVisible();

    await screen.rerender(
      <UsageLimitsPooled presentations={presentations} now={Date.parse("2026-10-25T18:00:00Z")} />,
    );
    await expect.element(screen.getByText("resets in 30m", { exact: true })).not.toBeInTheDocument();
  });
});

describe("UsageLimitsPooled subscription layout", () => {
  it.each([
    [960, false],
    [360, false],
    [960, true],
    [360, true],
  ] as const)("stacks quota rows without overlapping the labels at %dpx, dark=%s", async (width, dark) => {
    const window = { id: "weekly", label: "Weekly", kind: "weekly", usedPercent: 78 } as const;
    const monthly = { id: "monthly", label: "Spending limit", kind: "monthly", usedPercent: 17 } as const;
    const account = (
      name: string,
      windows: NonNullable<ServerProvider["usageLimits"]>["windows"],
    ): ServerProvider => ({
      ...managedChatGpt(name, name),
      usageLimits: { checkedAt, windows },
    });
    const presentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [
              account("Personal", [window]),
              account("Team", [monthly, window]),
            ],
          },
        },
      ],
    ]);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.classList.toggle("dark", dark);
    document.body.append(container);
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={Date.parse(checkedAt)} />,
      { container },
    );
    await expect.element(screen.getByText("Team", { exact: true })).toBeVisible();
    const cards = [...screen.container.querySelectorAll("article")];
    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain("Personal");
    expect(cards[1]?.textContent).toContain("Team");
    expect(cards[1]!.getBoundingClientRect().top).toBeGreaterThan(cards[0]!.getBoundingClientRect().bottom);
    expect(cards.map((card) => card.querySelectorAll("button").length)).toEqual([1, 2]);
    for (const button of cards.flatMap((card) => [...card.querySelectorAll("button")])) {
      const track = [...button.children].find((child) => child.getAttribute("aria-hidden") === "true")!;
      const before = track.previousElementSibling!.getBoundingClientRect();
      const after = track.nextElementSibling!.getBoundingClientRect();
      const bounds = track.getBoundingClientRect();
      expect(bounds.height).toBeGreaterThan(0);
      expect(bounds.width).toBeGreaterThan(0);
      expect(track.textContent).toBe("");
      expect(before.bottom).toBeLessThanOrEqual(bounds.top);
      expect(after.top).toBeGreaterThanOrEqual(bounds.bottom);
    }
    expect(screen.container.scrollWidth).toBeLessThanOrEqual(width);
  });
});
