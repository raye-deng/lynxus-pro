import { expect, it } from "vite-plus/test";
import { slackReplyText } from "./slackReplyText.ts";

const text = (content: string) => ({ type: "text", text: content });
const section = (...elements: unknown[]) => ({ type: "rich_text_section", elements });

it("uses typed Slack list and code blocks over a flattened fallback", () => {
  expect(
    slackReplyText({
      text: "Details • First • Open build CODE first second",
      blocks: [
        {
          type: "rich_text",
          elements: [
            section(text("Details")),
            {
              type: "rich_text_list",
              style: "bullet",
              elements: [
                section(text("First")),
                section({ type: "link", url: "https://example.com/a?x=1&y=2", text: "Open build" }),
              ],
            },
            { type: "rich_text_preformatted", elements: [text("Name: a\nKey:  b\n```\n")] },
          ],
        },
      ],
    }),
  ).toBe(
    "Details\n\n- First\n- <https://example.com/a?x=1&amp;y=2|Open build>\n\n````\nName: a\nKey:  b\n```\n````",
  );
});

it("stacks Slack section fields and treats unknown blocks and links as inert text", () => {
  expect(
    slackReplyText({
      text: "flat",
      blocks: [
        {
          type: "section",
          text: { type: "mrkdwn", text: "*Details*" },
          fields: [
            { type: "plain_text", text: "Column A" },
            { type: "plain_text", text: "<script>" },
          ],
        },
      ],
    }),
  ).toBe("*Details*\nColumn A\n&lt;script&gt;");
  expect(
    slackReplyText({
      blocks: [
        {
          type: "rich_text",
          elements: [section({ type: "link", url: "javascript:alert(1)", text: "inert" })],
        },
      ],
    }),
  ).toBe("inert");
  expect(
    slackReplyText({ text: "real fallback", blocks: [{ type: "actions", elements: [] }] }),
  ).toBe("real fallback");
});

it("preserves canonical download links when a Slack block contains only their labels", () => {
  const intel = "<https://example.com/intel.dmg|macOS Intel>";
  const apple = "<https://example.com/arm64.dmg|macOS Apple 芯片>";
  expect(
    slackReplyText({
      text: "已发布  " + intel + "  " + apple + "  `<https://example.com/example|code>`",
      blocks: [
        {
          type: "rich_text",
          elements: [
            section(text("已发布")),
            section({ type: "link", url: "https://example.com/intel.dmg", text: "macOS Intel" }),
            section(text("macOS Apple 芯片")),
          ],
        },
      ],
    }),
  ).toBe("已发布\n\n" + intel + "\n\nmacOS Apple 芯片\n\n" + apple);
});

it("recovers Markdown links from notification text without losing list rows or activating code", () => {
  const code = "`[example](https://example.com/code)`";
  const apk = "[APK](https://example.com/app.apk)";
  const blocks = [
    {
      type: "rich_text",
      elements: [
        {
          type: "rich_text_list",
          style: "bullet",
          elements: [section(text("下载")), section(text("安装"))],
        },
      ],
    },
  ];
  expect(slackReplyText({ blocks, text: apk + " " + code })).toBe("- 下载\n- 安装\n\n" + apk);
});

it.each([
  ["[APK](https://example.com/a?x=1&y=2)", "<https://example.com/a?x=1&amp;y=2|APK>"],
  ["<https://example.com/a?x=1&amp;y=2|APK>", "[APK](https://example.com/a?x=1&y=2)"],
])("does not duplicate URLs across Slack and Markdown forms", (block, fallback) => {
  expect(slackReplyText({ text: fallback, blocks: [{ type: "markdown", text: block }] })).toBe(
    block,
  );
});
