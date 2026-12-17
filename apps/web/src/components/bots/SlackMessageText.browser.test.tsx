import "~/index.css";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { SlackMessageText } from "./SlackMessageText";

it("renders Slack soft breaks, real list rows and selectable fenced code instead of inline code", async () => {
  await page.viewport(690, 440);
  await using _screen = await render(
    <div className="m-6 w-[540px] rounded-xl border border-border/65 bg-card p-4 text-lg">
      <SlackMessageText
        text={
          "Slack 授权：\n请按下列格式填写。\n• Slack app Client ID：`123.456`\n• Workspace ID：`TTEST`\n• <https://example.com/a?x=1&amp;y=2|打开帮助>\n\n```Name:   123\nID:     TTEST\n<https://example.com|不是链接>```"
        }
      />
    </div>,
  );
  const root = document.querySelector<HTMLElement>("[data-slack-message]")!;
  expect(root.querySelectorAll("p br")).toHaveLength(1);
  expect(root.querySelectorAll("ul > li")).toHaveLength(3);
  expect(root.querySelector("pre")?.textContent).toBe(
    "Name:   123\nID:     TTEST\n<https://example.com|不是链接>",
  );
  expect(root.querySelector("pre a")).toBeNull();
  expect(root.querySelectorAll("a")).toHaveLength(1);
  expect(root.querySelector("a")?.getAttribute("href")).toBe("https://example.com/a?x=1&y=2");
  expect(getComputedStyle(root).fontSize).toBe("14px");
  expect(parseFloat(getComputedStyle(root.querySelector("pre")!).fontSize)).toBeLessThan(14);
  expect(getComputedStyle(root.querySelector("pre")!).whiteSpace).toBe("pre");
  await page.screenshot({ path: "bot-review/03-slack-markdown.png" });
});

it("restores the flattened legacy list and code forms seen after the avatar release", async () => {
  await page.viewport(670, 470);
  await using _screen = await render(
    <div className="m-6 grid w-[540px] gap-3">
      <div className="rounded-xl border border-border/65 bg-card p-4">
        <SlackMessageText
          text={
            "授权字段： • Client ID: `123.456` • Workspace ID: `WORKSPACE` • Direct message ID: `ROOM` • Bot user ID: `BOT` 用同一个账号授权。"
          }
        />
      </div>
      <div className="rounded-xl border border-border/65 bg-card p-4">
        <SlackMessageText
          text={
            "各字段一行：  ``` Client ID: 123.456 Workspace ID:    WORKSPACE Direct message ID:  ROOM Bot user ID:     BOT ```"
          }
        />
      </div>
    </div>,
  );
  const messages = document.querySelectorAll<HTMLElement>("[data-slack-message]");
  expect(messages[0]!.querySelectorAll("li")).toHaveLength(4);
  expect(messages[0]!.lastElementChild?.textContent).toBe("用同一个账号授权。");
  const code = messages[1]!.querySelector("pre")!;
  expect(code.textContent?.split("\n")).toHaveLength(4);
  expect(code.scrollWidth).toBeLessThanOrEqual(code.clientWidth);
  await page.screenshot({ path: "bot-review/04-slack-bridge-legacy-format.png" });
});
