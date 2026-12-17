import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { markdownForNativeRendering } from "../../lib/markdownDocument";
import { act, type ReactNode, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { BotThreadStatus } from "./BotThreadStatus";
import { MobileSlackMessageText, slackToMobileMarkdown } from "./MobileSlackMessageText";
import type { SelectableMarkdownTextProps } from "../../native/SelectableMarkdownText.types";

const captured = vi.hoisted(() => ({
  onLinkPress: undefined as SelectableMarkdownTextProps["onLinkPress"],
}));
vi.mock("../../native/SelectableMarkdownText", () => ({
  SelectableMarkdownText: (props: SelectableMarkdownTextProps) => {
    captured.onLinkPress = props.onLinkPress;
    return (
      <div data-soft-breaks={props.preserveSoftBreaks} data-font-size={props.textStyle.fontSize}>
        {props.markdown}
      </div>
    );
  },
}));

vi.mock("react-native", () => ({
  View: ({ style, children }: { style: CSSProperties; children: ReactNode }) => (
    <div style={style}>{children}</div>
  ),
  ScrollView: ({ children }: { children: ReactNode }) => <pre>{children}</pre>,
  Pressable: ({
    onPress,
    children,
    accessibilityRole,
  }: {
    onPress: () => void;
    children: ReactNode;
    accessibilityRole?: "link";
  }) => (
    <button onClick={onPress} role={accessibilityRole}>
      {children}
    </button>
  ),
  ActivityIndicator: () => <div role="progressbar" />,
  Text: ({
    children,
    accessibilityRole,
    onPress,
  }: {
    children: ReactNode;
    accessibilityRole?: "link";
    onPress?: () => void;
  }) =>
    accessibilityRole === "link" ? (
      <a role="link" onClick={onPress}>
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
}));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({
    children,
    style,
  }: {
    children: ReactNode;
    style?: CSSProperties | CSSProperties[];
  }) => <span style={Array.isArray(style) ? Object.assign({}, ...style) : style}>{children}</span>,
}));
vi.mock("../../lib/openExternalUrl", () => ({
  tryOpenWebLink: vi.fn(async () => true),
}));

it("uses a full-height centered loading view and replaces it with a working retry", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  using _globals = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  const retry = vi.fn();
  await act(() => root.render(<BotThreadStatus status="loading" onRetry={retry} />));
  expect(host.firstElementChild?.getAttribute("style")).toContain("justify-content: center");
  expect((host.firstElementChild as HTMLElement).style.flexGrow).toBe("1");
  expect(host.querySelector('[role="progressbar"]')).not.toBeNull();
  await act(() => root.render(<BotThreadStatus status="unavailable" onRetry={retry} />));
  expect(host.querySelector('[role="progressbar"]')).toBeNull();
  host.querySelector("button")?.click();
  expect(retry).toHaveBeenCalledOnce();
});

const typography = {
  color: "#171719",
  strongColor: "#171719",
  mutedColor: "#555",
  linkColor: "#0057bd",
  inlineCodeColor: "#333",
  codeColor: "#333",
  codeBackgroundColor: "#eee",
  codeBlockBackgroundColor: "#eee",
  fileTextColor: "#333",
  quoteMarkerColor: "#999",
  dividerColor: "#999",
  contextChipBorderColor: "#eee",
  fontFamily: "sans-serif",
  headingFontFamily: "sans-serif",
  boldFontFamily: "sans-serif",
  fontSize: 17,
  lineHeight: 26,
};

it("renders real Slack release links as tappable controls independent of native Markdown", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  using _globals = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
  const { tryOpenWebLink } = await import("../../lib/openExternalUrl");
  const host = document.createElement("div");
  const root = createRoot(host);
  using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
  await act(() =>
    root.render(
      <MobileSlackMessageText
        text={
          "灵枢 Pro 26.4.310222 已发布。  " +
          "<https://git.example.test/api/v4/projects/123/packages/generic/lynxus-pro-android/26.4.310222/Lynxus-Pro-26.4.310222.apk|Android APK>  " +
          "<https://git.example.test/pkg/intel.dmg|macOS Intel>  " +
          "<https://git.example.test/pkg/arm64.dmg|macOS Apple 芯片>  " +
          "<https://git.example.test/team/project/-/jobs/123/artifacts/download|iOS 签名归档>（已保留，未上 TestFlight）"
        }
        typography={typography}
      />,
    ),
  );
  expect(host.querySelector("[data-soft-breaks]")?.getAttribute("data-soft-breaks")).toBe("true");
  const renderedLinks = Array.from(host.querySelectorAll('[role="link"]'));
  expect(renderedLinks.map((link) => link.textContent)).toEqual([
    "Android APK",
    "macOS Intel",
    "macOS Apple 芯片",
    "iOS 签名归档",
  ]);
  expect(host.querySelector("[data-soft-breaks]")?.textContent).not.toContain("https://");
  (renderedLinks[1] as HTMLButtonElement).click();
  expect(tryOpenWebLink).toHaveBeenCalledExactlyOnceWith(
    "https://git.example.test/pkg/intel.dmg",
    "markdown-link",
  );
});

it("normalizes Slack lists and code without activating unrelated markup", () => {
  const { markdown, links } = slackToMobileMarkdown(
    "第一行\n第二行\n• 一\n• 二\n```Name:   a\nID:     b```\n\n" +
      "<img src=x> [unsafe](javascript:alert) <https://example.com/?a=1&b=2|正常链接>",
  );
  expect(markdown).toContain("第一行\n第二行\n\n- 一\n- 二");
  expect(markdown).toContain("```\nName:   a\nID:     b\n```");
  expect(markdown).toContain("\\<img");
  expect(markdown).not.toContain("[unsafe](javascript:");
  expect(links).toEqual([{ href: "https://example.com/?a=1&b=2", label: "正常链接" }]);
});

it("keeps inline labels visible as text while preserving formatting and exact link destinations", () => {
  const { markdown, links } = slackToMobileMarkdown(
    "灵枢 **重要**：*<https://example.com/app?a=1&amp;b=2|APK 下载>*\n\n" +
      "**[Intel 下载](https://example.com/intel.dmg)**\n\n" +
      "`[不点击](https://example.com/example)`\n\n<img src=x>",
  );
  const native = markdownForNativeRendering(markdown, /$^/);
  const ast = unified().use(remarkParse).use(remarkGfm).parse(native);
  const json = JSON.stringify(ast);
  expect(json).toContain('"type":"strong"');
  expect(json).toContain("APK 下载");
  expect(json).not.toContain('"type":"link"');
  expect(links).toEqual([
    { href: "https://example.com/app?a=1&b=2", label: "APK 下载" },
    { href: "https://example.com/intel.dmg", label: "Intel 下载" },
  ]);
  expect(json).not.toContain('"type":"html"');
});

it("keeps list layout and a recovered fallback link from the host", () => {
  const { markdown, links } = slackToMobileMarkdown(
    "- 下载\n- 安装\n\n[APK](https://example.com/app.apk)",
  );
  expect(markdown).toBe("- 下载\n- 安装");
  expect(links).toEqual([{ href: "https://example.com/app.apk", label: "APK" }]);
});

it("produces all four native link targets with no named RegExp groups", () => {
  const exec = RegExp.prototype.exec;
  const spy = vi.spyOn(RegExp.prototype, "exec").mockImplementation(function (
    this: RegExp,
    input: string,
  ) {
    const match = exec.call(this, input);
    if (match) delete match.groups;
    return match;
  });
  let parsed: ReturnType<typeof slackToMobileMarkdown>;
  try {
    parsed = slackToMobileMarkdown(
      "灵枢 Pro 已发布。\n\n" +
        "<https://example.com/download/app.apk|Android APK>\n\n" +
        "<https://example.com/download/intel.dmg|macOS Intel>\n\n" +
        "<https://example.com/download/arm64.dmg|macOS Apple 芯片>\n\n" +
        "<https://example.com/download/ios.zip|iOS 签名归档>（已保留，未上 TestFlight）",
    );
  } finally {
    spy.mockRestore();
  }
  expect(parsed.links.map(({ label }) => label)).toEqual([
    "Android APK",
    "macOS Intel",
    "macOS Apple 芯片",
    "iOS 签名归档",
  ]);
  expect(parsed.markdown).toContain("iOS 签名归档（已保留，未上 TestFlight）");
});
