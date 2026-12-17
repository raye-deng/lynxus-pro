import { memo, useMemo } from "react";
import { Pressable, View } from "react-native";
import { AppText } from "../../components/ui/AppText";
import {
  parseSlackMessageBlocks,
  type SlackMessagePart,
} from "@lynxus-pro/client-runtime/state/slack-dot-workspace";
import { tryOpenWebLink } from "../../lib/openExternalUrl";
import {
  SelectableMarkdownText,
  type NativeMarkdownTextStyle,
} from "../../native/SelectableMarkdownText";

function escapeMarkdownText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/[\\`*_~\[\]<>!#|+\-.()$]/g, "\\$&");
}

function backtickFence(value: string, minimum: number): string {
  const longest = [...value.matchAll(/`+/g)].reduce(
    (max, match) => Math.max(max, match[0].length),
    0,
  );
  return "`".repeat(Math.max(minimum, longest + 1));
}

export function slackToMobileMarkdown(text: string) {
  const links = new Map<string, { href: string; label: string }>();
  function collect(parts: readonly SlackMessagePart[]) {
    for (const { text: label, href } of parts) {
      if (href && !links.has(href)) links.set(href, { href, label });
    }
  }
  function inline(parts: readonly SlackMessagePart[]) {
    collect(parts);
    return parts
      .map(({ text: label, style, href }) => {
        if (style === "code") {
          const fence = backtickFence(label, 1);
          return label.trim() ? `${fence} ${label} ${fence}` : `${fence}${label}${fence}`;
        }
        const value = escapeMarkdownText(label);
        // Keep inline labels as text. Android must never drop them when its
        // Markdown link drawing fails; links have a separate real press target.
        if (href) return value;
        const marker =
          style === "bold" ? "**" : style === "italic" ? "*" : style === "strike" ? "~~" : "";
        return marker ? `${marker}${value}${marker}` : value;
      })
      .join("");
  }

  const markdown = parseSlackMessageBlocks(text)
    .map((block) => {
      switch (block.kind) {
        case "code": {
          const fence = backtickFence(block.text, 3);
          return `${fence}\n${block.text}\n${fence}`;
        }
        case "heading":
          return `${"#".repeat(block.level)} ${inline(block.parts)}`;
        case "list":
          return block.items
            .map((item) => `${block.ordered ? `${item.number ?? 1}.` : "-"} ${inline(item.parts)}`)
            .join("\n");
        case "quote":
          return block.lines.map((line) => `> ${inline(line)}`).join("\n");
        case "paragraph":
          return block.lines
            .map((line) => {
              if (
                line.some((part) => part.href) &&
                line.every((part) => part.href || !part.text.trim())
              ) {
                collect(line);
                return "";
              }
              return inline(line);
            })
            .filter(Boolean)
            .join("\n");
      }
    })
    .filter(Boolean)
    .join("\n\n");
  return { markdown, links: [...links.values()] };
}

export const MobileSlackMessageText = memo(function MobileSlackMessageText({
  text,
  typography,
}: {
  text: string;
  own?: boolean;
  typography: NativeMarkdownTextStyle;
}) {
  const { markdown, links } = useMemo(() => slackToMobileMarkdown(text), [text]);
  return (
    <View style={{ flexShrink: 1, minWidth: 0 }}>
      {markdown ? (
        <SelectableMarkdownText markdown={markdown} textStyle={typography} preserveSoftBreaks />
      ) : null}
      {links.length ? (
        <View style={{ gap: 2, marginTop: markdown ? 6 : 0 }}>
          {links.map(({ href, label }) => (
            <Pressable
              key={href}
              accessibilityRole="link"
              accessibilityLabel={label}
              onPress={() => void tryOpenWebLink(href, "markdown-link")}
              style={{
                alignSelf: "flex-start",
                maxWidth: "100%",
                minHeight: 32,
                justifyContent: "center",
              }}
            >
              <AppText
                style={{
                  color: typography.linkColor,
                  fontSize: typography.fontSize,
                  lineHeight: typography.lineHeight,
                  textDecorationLine: "underline",
                }}
              >
                {label}
              </AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
});
