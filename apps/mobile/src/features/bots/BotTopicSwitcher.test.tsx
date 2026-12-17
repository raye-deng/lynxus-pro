import type { SlackDotResult } from "@lynxus-pro/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { BotTopicSwitcher } from "./BotTopicSwitcher";

const native = vi.hoisted(() => ({
  back: undefined as (() => void) | undefined,
  dismiss: vi.fn(),
}));

vi.mock("react-native", () => ({
  ActivityIndicator: () => <div role="progressbar" />,
  Keyboard: { dismiss: native.dismiss },
  KeyboardAvoidingView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Modal: ({ children, onRequestClose }: { children: ReactNode; onRequestClose: () => void }) => {
    native.back = onRequestClose;
    return <div role="dialog">{children}</div>;
  },
  Platform: { OS: "android" },
  Pressable: ({
    accessibilityLabel,
    accessibilityState,
    children,
    disabled,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    accessibilityState?: { expanded?: boolean; selected?: boolean };
    children: ReactNode;
    disabled?: boolean;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button
      type="button"
      data-testid={testID}
      aria-label={accessibilityLabel}
      aria-expanded={accessibilityState?.expanded}
      aria-pressed={accessibilityState?.selected}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TextInput: ({
    onChangeText,
    testID,
    value,
  }: {
    onChangeText: (value: string) => void;
    testID: string;
    value: string;
  }) => (
    <input
      data-testid={testID}
      value={value}
      onInput={(e) => onChangeText(e.currentTarget.value)}
    />
  ),
  View: ({
    children,
    ref,
    testID,
    style,
  }: {
    children: ReactNode;
    ref?: { current: unknown };
    testID?: string;
    style?: React.CSSProperties;
  }) => (
    <div
      data-testid={testID}
      style={style}
      ref={
        ref
          ? (node) => {
              ref.current = node
                ? { measureInWindow: (cb: (...rect: number[]) => void) => cb(150, 76, 100, 36) }
                : null;
            }
          : undefined
      }
    >
      {children}
    </div>
  ),
  useWindowDimensions: () => ({ width: 390, height: 830 }),
}));

vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("../../components/ui/AppSymbol", () => ({
  SymbolView: ({ name }: { name: string }) => <span data-symbol={name} />,
}));
vi.mock("../../lib/useUniwindTheme", () => ({ useUniwindTheme: () => ({}) }));

const threads = [
  { id: "alpha", title: "Build", updatedAt: 0 },
  { id: "bravo", title: "Foldable", updatedAt: 1, unread: true },
];
const ready = {
  status: "ready",
  threads,
  messages: [
    { id: "m1", role: "user", text: "Current build?", status: "accepted", at: 0 },
    { id: "m2", role: "bot", text: "Passed", status: "reply", at: 1 },
  ],
} satisfies SlackDotResult;

function setup(
  options?: Pick<React.ComponentProps<typeof BotTopicSwitcher>, "onDiscover" | "onCreate">,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const onChoose = vi.fn();
  const onPreview = vi.fn(async (_link: string): Promise<SlackDotResult> => ready);
  const onImport = vi.fn(async (_link: string): Promise<SlackDotResult> => ({
    ...ready,
    importedThreadId: "bravo",
  }));
  act(() =>
    root.render(
      <BotTopicSwitcher
        current="alpha"
        threads={threads}
        {...{ onChoose, onPreview, onImport }}
        {...options}
      />,
    ),
  );
  const find = (id: string) => host.querySelector(`[data-testid="${id}"]`);
  const press = (id: string) => act(() => (find(id) as HTMLButtonElement).click());
  const paste = (link: string, id = "bot-topic-link") =>
    act(() => {
      const input = find(id) as HTMLInputElement;
      input.value = link;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  return {
    host,
    onChoose,
    onPreview,
    onImport,
    find,
    press,
    paste,
    [Symbol.dispose]: () => act(() => root.unmount()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  native.back = undefined;
  native.dismiss.mockClear();
});

it("anchors the popup below the title, marks selection and unread, closes on Back and switches only after a choice", () => {
  using t = setup();
  expect(t.find("bot-topic-popup")).toBeNull();
  t.press("bot-topic-trigger");
  const popup = t.find("bot-topic-popup") as HTMLElement;
  expect(popup.style.top).toBe("118px");
  expect(popup.style.left).toBe("33px");
  expect(t.find("bot-topic-alpha")?.getAttribute("aria-pressed")).toBe("true");
  expect(t.find("bot-topic-alpha")?.querySelector('[data-symbol="checkmark"]')).not.toBeNull();
  expect(t.find("bot-topic-unread-bravo")).not.toBeNull();
  act(() => native.back?.());
  expect(t.find("bot-topic-popup")).toBeNull();
  expect(t.onChoose).not.toHaveBeenCalled();
  t.press("bot-topic-trigger");
  t.press("bot-topic-bravo");
  expect(t.onChoose).toHaveBeenCalledWith("bravo");
  expect(t.find("bot-topic-popup")).toBeNull();
});

it("previews both participants before confirming import and then selects the returned topic", async () => {
  using t = setup();
  t.press("bot-topic-trigger");
  t.press("bot-topic-import-open");
  expect((t.find("bot-topic-submit") as HTMLButtonElement).disabled).toBe(true);
  const link = "https://app.slack.com/archives/DEMO/p123";
  t.paste(link);
  await act(async () => (t.find("bot-topic-submit") as HTMLButtonElement).click());
  expect(t.onPreview).toHaveBeenCalledWith(link);
  expect(t.onImport).not.toHaveBeenCalled();
  expect(t.host.textContent).toContain("Current build?");
  expect(t.host.textContent).toContain("Passed");
  await act(async () => (t.find("bot-topic-submit") as HTMLButtonElement).click());
  expect(t.onImport).toHaveBeenCalledWith(link);
  expect(t.onChoose).toHaveBeenCalledWith("bravo");
  expect(t.find("bot-topic-import")).toBeNull();
});

it("ignores a preview that returns after Back and reopening", async () => {
  using t = setup();
  let complete!: (result: SlackDotResult) => void;
  t.onPreview.mockImplementationOnce(() => new Promise((resolve) => (complete = resolve)));
  t.press("bot-topic-trigger");
  t.press("bot-topic-import-open");
  t.paste("https://app.slack.com/archives/DEMO/p123");
  t.press("bot-topic-submit");
  act(() => native.back?.());
  t.press("bot-topic-trigger");
  t.press("bot-topic-import-open");
  await act(async () => complete(ready));
  expect(t.find("bot-topic-link")).not.toBeNull();
  expect(t.host.textContent).not.toContain("Current build?");
  expect(t.onChoose).not.toHaveBeenCalled();
});

it("lists importable Slack topics automatically, paginates without duplicates, and previews without asking for a link", async () => {
  const link = "https://app.slack.com/archives/DEMO/p123";
  const first = { id: "cand", title: "Build result", updatedAt: 0, link };
  const onDiscover = vi.fn(async (cursor?: string): Promise<SlackDotResult> => ({
    ...ready,
    importCandidates: cursor
      ? [first, { id: "older", title: "Earlier", updatedAt: 0, link }]
      : [first],
    ...(cursor ? {} : { importNextCursor: "cursor" }),
  }));
  using t = setup({ onDiscover });
  t.press("bot-topic-trigger");
  await act(async () => (t.find("bot-topic-import-open") as HTMLButtonElement).click());
  expect(onDiscover).toHaveBeenCalledWith(undefined);
  expect(t.find("bot-topic-link")).toBeNull();
  expect(t.find("bot-topic-candidate-cand")?.textContent).toBe("Build result");
  await act(async () => (t.find("bot-topic-discover-more") as HTMLButtonElement).click());
  expect(onDiscover).toHaveBeenLastCalledWith("cursor");
  expect(t.host.querySelectorAll('[data-testid="bot-topic-candidate-cand"]')).toHaveLength(1);
  expect(t.find("bot-topic-candidate-older")).not.toBeNull();
  await act(async () => (t.find("bot-topic-candidate-cand") as HTMLButtonElement).click());
  expect(t.onPreview).toHaveBeenCalledWith(link);
  expect(t.onImport).not.toHaveBeenCalled();
  expect(t.host.textContent).toContain("Passed");
  await act(async () => (t.find("bot-topic-submit") as HTMLButtonElement).click());
  expect(t.onImport).toHaveBeenCalledWith(link);
  expect(t.onChoose).toHaveBeenCalledWith("bravo");
});

it("creates a topic only after validated title and first message, then selects the confirmed result", async () => {
  const onCreate = vi.fn(async (_title: string, _text: string): Promise<SlackDotResult> => ({
    ...ready,
    createdThreadId: "new-topic",
  }));
  using t = setup({ onCreate });
  t.press("bot-topic-trigger");
  t.press("bot-topic-create-open");
  expect((t.find("bot-topic-create-submit") as HTMLButtonElement).disabled).toBe(true);
  t.paste("新".repeat(81), "bot-topic-title");
  t.paste("First test message", "bot-topic-first-message");
  expect((t.find("bot-topic-create-submit") as HTMLButtonElement).disabled).toBe(true);
  t.paste(" New topic ", "bot-topic-title");
  await act(async () => (t.find("bot-topic-create-submit") as HTMLButtonElement).click());
  expect(onCreate).toHaveBeenCalledExactlyOnceWith("New topic", "First test message");
  expect(t.onChoose).toHaveBeenCalledWith("new-topic");
  expect(t.find("bot-topic-create")).toBeNull();
});

it("does not resend uncertain creation on close and reopen", async () => {
  const onCreate = vi.fn(async (_title: string, _text: string): Promise<SlackDotResult> => ({
    ...ready,
    status: "uncertain",
  }));
  using t = setup({ onCreate });
  t.press("bot-topic-trigger");
  t.press("bot-topic-create-open");
  t.paste("Pending", "bot-topic-title");
  t.paste("First message", "bot-topic-first-message");
  await act(async () => (t.find("bot-topic-create-submit") as HTMLButtonElement).click());
  expect(t.host.textContent).toContain("It will not be sent again");
  act(() => native.back?.());
  t.press("bot-topic-trigger");
  t.press("bot-topic-create-open");
  expect((t.find("bot-topic-create-submit") as HTMLButtonElement).disabled).toBe(true);
  t.press("bot-topic-create-submit");
  expect(onCreate).toHaveBeenCalledTimes(1);
});
