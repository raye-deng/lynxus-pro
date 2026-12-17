import "~/index.css";
import { EnvironmentId } from "@lynxus-pro/contracts";
import { expect, it, vi } from "vite-plus/test";
import { render, stubGlobal } from "../../../test/render";
import { page, userEvent } from "vite-plus/test/browser";
import { PinnedBotSession } from "./PinnedBotSession";
import { DesktopBotSettingsSection } from "./DesktopBotSettingsSection";
import { BotWorkspace } from "./BotPage";
import { SidebarInset, SidebarProvider } from "../ui/sidebar";

const example = vi.hoisted(() => {
  const send = vi.fn(async (_file?: { name: string; base64: string }, _binding?: string) => true);
  return {
    send,
    extraHistory: false,
    sentMedia: false,
    draft: "继续验收",
    richTextEnabled: false,
    loadImage: vi.fn(
      async (_threadId: string, _fileId: string, _size?: "thumbnail" | "large") =>
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZYAAAAASUVORK5CYII=",
    ),
    setDraft: vi.fn(),
    newThread: vi.fn(),
    topicMode: false,
    topicDiscovery: false,
    topicCreation: false,
    discoverTopics: vi.fn(async (cursor?: string) => ({
      status: "ready",
      messages: [],
      threads: [],
      importCandidates: [
        {
          id: "one",
          title: "历史话题一",
          updatedAt: 1,
          link: "https://app.slack.com/archives/D123/p123",
        },
        ...(cursor
          ? [
              {
                id: "two",
                title: "历史话题二",
                updatedAt: 2,
                link: "https://app.slack.com/archives/D123/p456",
              },
            ]
          : []),
      ],
      ...(cursor ? {} : { importNextCursor: "page-two" }),
    })),
    createTopic: vi.fn(async (_title: string, _text: string) => ({
      status: "ready",
      messages: [],
      threads: [],
      createdThreadId: "demo-thread-created",
    })),
    markTopicSeen: vi.fn(),
    previewTopic: vi.fn(async (_link: string) => ({
      status: "ready",
      messages: [
        { id: "preview-root", role: "user", text: "原话题开头", at: 1, status: "accepted" },
        { id: "preview-response", role: "bot", text: "我在原话题回复", at: 2, status: "reply" },
      ],
      threads: [],
    })),
    importTopic: vi.fn(async (_link: string) => ({
      status: "ready",
      importedThreadId: "demo-thread-imported",
      messages: [],
      threads: [],
    })),
    choose: vi.fn(),
    authorization: undefined as "ready" | undefined,
    connectionStatus: "ready" as "ready" | "unconfigured",
    authorize: vi.fn(),
    disconnect: vi.fn(),
    cancelAuthorization: vi.fn(),
  };
});
vi.mock("./useSlackDotWorkspace", async () => {
  const { useState } = await import("react");
  return {
    useSlackDotWorkspace: () => {
      const [draft, setDraft] = useState(example.draft);
      const [current, select] = useState("demo-thread-123");
      return {
        current,
        result: {
          status: example.connectionStatus,
          canUploadFile: true,
          authorization: example.authorization,
          supportsTopics: example.topicMode,
          supportsTopicDiscovery: example.topicDiscovery,
          supportsTopicCreation: example.topicCreation,
          fixedThreadId: example.topicMode ? "demo-thread-123" : undefined,
          threads: [
            { id: "demo-thread-123", title: "Fold6 验收", updatedAt: 1 },
            ...(current === "demo-thread-created"
              ? [{ id: "demo-thread-created", title: "新建的讨论", updatedAt: 3 }]
              : []),
            ...(example.topicMode
              ? [{ id: "demo-thread-456", title: "Android 发布", updatedAt: 2, unread: true }]
              : []),
          ],
          messages: [
            ...(example.extraHistory
              ? [
                  {
                    id: "earlier-user",
                    role: "user",
                    status: "accepted",
                    text: "<https://example.com/issue|用户链接>",
                    at: -10,
                  },
                  {
                    id: "earlier-bot",
                    role: "bot",
                    status: "reply",
                    text: "*已完成* <https://example.com/release?a=1&amp;b=2|打开构建>",
                    at: -9,
                  },
                  {
                    id: "earlier-followup",
                    role: "bot",
                    status: "reply",
                    text: "无需点开工作记录",
                    at: -8,
                  },
                ]
              : []),
            ...(example.sentMedia
              ? [
                  {
                    id: "outgoing-image",
                    role: "user",
                    status: "accepted",
                    text: "",
                    at: -3,
                    outgoingFile: { id: "FSENTIMAGE", name: "已发送的照片.png" },
                    images: [{ id: "FSENTIMAGE", name: "已发送的照片.png" }],
                  },
                  {
                    id: "pending-image",
                    role: "user",
                    status: "uncertain",
                    text: "",
                    at: -2,
                    outgoingFile: { id: "FPENDINGIMAGE", name: "等待确认的照片.png" },
                    images: [{ id: "FPENDINGIMAGE", name: "等待确认的照片.png" }],
                  },
                  {
                    id: "outgoing-document",
                    role: "user",
                    status: "accepted",
                    text: "",
                    at: -1,
                    outgoingFile: { id: "FSENTDOCUMENT", name: "报告.pdf" },
                  },
                ]
              : []),
            { id: "user-0", role: "user", status: "accepted", text: "先看侧栏", at: 0 },
            { id: "user-1", role: "user", status: "accepted", text: "请核对折叠态", at: 1 },
            {
              id: "bot-1",
              role: "bot",
              status: "reply",
              text: "分别核对内屏和外屏。",
              at: 2,
              images: [{ id: "FTESTIMAGE", name: "测试图片" }],
            },
          ],
        },
        initialLoading: false,
        historyLoaded: example.topicMode,
        draft,
        canSend: true,
        canSendFile: true,
        busy: false,
        status: "ready",
        action: {
          ...example,
          choose: (id: string) => {
            example.choose(id);
            select(id);
          },
          setDraft: (next: string) => {
            if (example.richTextEnabled) setDraft(next);
            example.setDraft(next);
          },
        },
      };
    },
  };
});
vi.mock("~/hooks/useSettings", async (original) => ({
  ...(await original<typeof import("~/hooks/useSettings")>()),
  useEnvironmentIdentificationMode: () => "none",
  useClientSettings: (select: (settings: { composerRichTextEnabled: boolean }) => unknown) =>
    select?.({ composerRichTextEnabled: example.richTextEnabled }) ?? false,
}));
vi.mock("../SidebarStageBackdrop", () => ({
  StageBackdropButtonArt: () => null,
  useSidebarStageBackdropVariant: () => null,
}));

it("uses the normal session composer, icon-only send, and message styles without any Slack jump links", async () => {
  await using screen = await render(
    <SidebarProvider style={{ "--workspace-topbar-height": "54px" } as React.CSSProperties}>
      <SidebarInset className="flex h-dvh flex-col">
        <BotWorkspace environmentId={EnvironmentId.make("bot-test")} />
      </SidebarInset>
    </SidebarProvider>,
  );
  await expect.element(screen.getByText("请核对折叠态")).toBeVisible();
  expect(screen.container.querySelectorAll("[data-user-message-gradient]").length).toBeGreaterThan(
    0,
  );
  expect(screen.container.querySelector('[data-testid="timeline-minimap"]')).not.toBeNull();
  await expect.element(screen.getByText("分别核对内屏和外屏。")).toBeVisible();
  expect(screen.container.querySelector("[data-bot-message-author]")?.textContent).toBe("小D");
  expect(screen.container.textContent?.match(/小D分别核对内屏和外屏。/)).toBeTruthy();
  const reply = screen.getByRole("button", { name: "Reply to this response" });
  await reply.click();
  expect(example.setDraft).toHaveBeenCalledWith("> 分别核对内屏和外屏。\n\n继续验收");
  expect(screen.container.querySelector('[data-slot="composer-shell"]')).not.toBeNull();
  await expect.element(screen.getByRole("img", { name: "测试图片" })).toBeVisible();
  expect(example.loadImage).toHaveBeenCalledWith("demo-thread-123", "FTESTIMAGE", "thumbnail");
  const thumb = screen.getByRole("button", { name: "Preview 测试图片" });
  const media = screen.container.querySelector("[data-bot-media-strip]")!;
  expect(media.previousElementSibling?.textContent).toBe("分别核对内屏和外屏。");
  expect(media.previousElementSibling?.querySelector("img")).toBeNull();
  expect(thumb.element().getBoundingClientRect().height).toBeLessThanOrEqual(100);
  const title = screen.container.querySelector("[data-bot-centered-title]")!;
  const bar = title.closest("header")!.getBoundingClientRect();
  const centered = title.getBoundingClientRect();
  expect(Math.abs(bar.left + bar.width / 2 - (centered.left + centered.width / 2))).toBeLessThan(2);
  await thumb.click();
  const viewer = page.getByRole("dialog", { name: "Expanded image preview" });
  await expect.element(viewer).toBeVisible();
  expect(example.loadImage).toHaveBeenCalledWith("demo-thread-123", "FTESTIMAGE", "large");
  await viewer.getByRole("button", { name: "Close image preview" }).click();
  await expect.element(viewer).not.toBeInTheDocument();
  expect(screen.container.textContent).not.toContain("Recent conversations");
  const send = screen.getByRole("button", { name: "Submit message" });
  await expect.element(send).toBeVisible();
  expect(send.element().textContent?.trim()).toBe("");
  expect(screen.container.querySelector('a[href*="slack.com"]')).toBeNull();
  await send.click();
  expect(example.send).toHaveBeenCalledOnce();
  await screen.getByRole("textbox", { name: "Message" }).click();
  await userEvent.keyboard("{Enter}");
  expect(example.send).toHaveBeenCalledTimes(2);
});

it("renders each Bot reply and its Slack links without synthetic work folds", async () => {
  example.extraHistory = true;
  try {
    await using screen = await render(
      <SidebarProvider>
        <SidebarInset className="flex h-dvh flex-col">
          <BotWorkspace environmentId={EnvironmentId.make("bot-test")} />
        </SidebarInset>
      </SidebarProvider>,
    );
    const replyLink = screen.getByRole("link", { name: "打开构建" });
    await expect.element(replyLink).toBeVisible();
    expect(replyLink.element().getAttribute("href")).toBe("https://example.com/release?a=1&b=2");
    await expect.element(screen.getByRole("link", { name: "用户链接" })).toBeVisible();
    await expect.element(screen.getByText("无需点开工作记录")).toBeVisible();
    expect(screen.container.querySelector("[data-timeline-row-kind='turn-fold']")).toBeNull();
  } finally {
    example.extraHistory = false;
  }
});

it("uses the Session attachment picker and sends the file only when submitted", async () => {
  example.send.mockClear();
  await using screen = await render(
    <SidebarProvider>
      <SidebarInset className="flex h-dvh flex-col">
        <BotWorkspace environmentId={EnvironmentId.make("bot-test")} />
      </SidebarInset>
    </SidebarProvider>,
  );
  await expect.element(screen.getByRole("button", { name: "Attach files" })).toBeVisible();
  await userEvent.upload(
    screen.getByLabelText("Files to attach"),
    new File(["hello"], "notes.txt", { type: "text/plain" }),
  );
  await expect.element(screen.getByRole("button", { name: "notes.txt" })).toBeVisible();
  expect(example.send).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "Submit message" }).click();
  await vi.waitFor(() =>
    expect(example.send).toHaveBeenCalledWith(
      { name: "notes.txt", base64: "aGVsbG8=" },
      ":demo-thread-123",
    ),
  );
  await expect.element(screen.getByRole("button", { name: "notes.txt" })).not.toBeInTheDocument();
});

it("previews Markdown list shortcuts in the Bot composer without changing the outgoing Markdown", async () => {
  example.draft = "";
  example.richTextEnabled = true;
  example.setDraft.mockClear();
  try {
    await using screen = await render(
      <SidebarProvider>
        <SidebarInset className="flex h-dvh flex-col">
          <BotWorkspace environmentId={EnvironmentId.make("bot-test")} />
        </SidebarInset>
      </SidebarProvider>,
    );
    const composer = screen.getByRole("textbox", { name: "Message" });
    await composer.click();
    await userEvent.keyboard("- first item");
    expect(
      composer.element().querySelector("ul > li")?.textContent,
      composer.element().innerHTML,
    ).toBe("first item");
    expect(example.setDraft.mock.calls.at(-1)?.[0]).toBe("- first item");
  } finally {
    example.draft = "继续验收";
    example.richTextEnabled = false;
  }
});

it("stages a pasted screenshot above the previous 1 MiB cap and only sends on submit", async () => {
  example.send.mockClear();
  await using screen = await render(
    <SidebarProvider>
      <SidebarInset className="flex h-dvh flex-col">
        <BotWorkspace environmentId={EnvironmentId.make("bot-test")} />
      </SidebarInset>
    </SidebarProvider>,
  );
  const clipboard = new DataTransfer();
  const image = new File([new Uint8Array(2 * 1024 * 1024)], "Screenshot.png", {
    type: "image/png",
  });
  clipboard.items.add(image);
  const composer = screen.getByRole("textbox", { name: "Message" });
  await composer.click();
  composer
    .element()
    .dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: clipboard }),
    );
  await expect.element(screen.getByRole("button", { name: "Screenshot.png" })).toBeVisible();
  expect(example.send).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "Submit message" }).click();
  await vi.waitFor(() => {
    expect(example.send).toHaveBeenCalledOnce();
    const [attachment, binding] = example.send.mock.calls[0] ?? [];
    expect(attachment?.name).toBe(image.name);
    expect(attachment?.base64.length).toBe(Math.ceil(image.size / 3) * 4);
    expect(binding).toBe(":demo-thread-123");
  });
});

vi.mock("~/env", async (original) => ({
  ...(await original<typeof import("~/env")>()),
  isElectron: true,
}));
vi.mock("~/state/environments", async (original) => ({
  ...(await original<typeof import("~/state/environments")>()),
  usePrimaryEnvironmentId: () => EnvironmentId.make("bot-test"),
}));

it("shows a paired Bot with ready capability without owner authorization data", async () => {
  example.authorization = undefined;
  example.connectionStatus = "unconfigured";
  await using screen = await render(
    <PinnedBotSession environmentId={EnvironmentId.make("bot-test")} />,
  );
  expect(screen.container.querySelector("[data-pinned-bot-session]")).toBeNull();
  example.connectionStatus = "ready";
  try {
    await screen.rerender(<PinnedBotSession environmentId={EnvironmentId.make("bot-test")} />);
    await expect
      .element(screen.getByRole("button", { name: "小D Pinned conversation" }))
      .toBeVisible();
    expect(screen.container.querySelectorAll("[data-pinned-bot-session]")).toHaveLength(1);
  } finally {
    example.authorization = undefined;
    example.connectionStatus = "ready";
  }
});

it("opens the standard settings dialog from the Bot connection card", async () => {
  using _bridge = stubGlobal("desktopBridge", {});
  await using screen = await render(<DesktopBotSettingsSection />);
  await screen.getByRole("button", { name: "Connection details" }).click();
  const dialog = page.getByRole("dialog", { name: "Bot connection · 小D" });
  await expect.element(dialog).toBeVisible();
  await expect.element(dialog.getByLabelText("Workspace ID")).toBeVisible();
  await expect
    .element(dialog.getByLabelText("Also show images and the Slack avatar"))
    .toBeChecked();
});

it("shows a sent photo as a right-aligned thumbnail and opens a decoded full-size image", async () => {
  function png(width: number, height: number) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#473aa2";
    ctx.fillRect(0, 0, width, height);
    return canvas.toDataURL("image/png");
  }
  const thumbnail = png(96, 64);
  const fullSize = png(960, 640);
  const normal = example.loadImage.getMockImplementation()!;
  example.sentMedia = true;
  example.loadImage.mockImplementation(async (threadId, fileId, size) =>
    fileId === "FSENTIMAGE"
      ? size === "large"
        ? fullSize
        : thumbnail
      : normal(threadId, fileId, size),
  );
  try {
    await using screen = await render(
      <SidebarProvider>
        <SidebarInset className="flex h-dvh flex-col">
          <BotWorkspace environmentId={EnvironmentId.make("bot-test")} />
        </SidebarInset>
      </SidebarProvider>,
    );
    const button = screen.getByRole("button", { name: "Preview 已发送的照片.png" });
    await expect.element(button).toBeVisible();
    await expect.element(screen.getByText("等待确认的照片.png")).toBeVisible();
    await expect.element(screen.getByText("报告.pdf")).toBeVisible();
    expect(example.loadImage).not.toHaveBeenCalledWith(
      "demo-thread-123",
      "FPENDINGIMAGE",
      "thumbnail",
    );
    expect(example.loadImage).not.toHaveBeenCalledWith(
      "demo-thread-123",
      "FSENTDOCUMENT",
      "thumbnail",
    );
    const strip = button.element().closest("[data-bot-media-strip]")!;
    expect(getComputedStyle(strip).justifyContent).toBe("flex-end");
    await vi.waitFor(() => expect(button.element().querySelector("img")?.naturalWidth).toBe(96));
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Expanded image preview" });
    await expect.element(dialog).toBeVisible();
    expect(example.loadImage).toHaveBeenCalledWith("demo-thread-123", "FSENTIMAGE", "large");
    await vi.waitFor(() => expect(dialog.element().querySelector("img")?.naturalWidth).toBe(960));
    await dialog.getByRole("button", { name: "Close image preview" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
  } finally {
    example.sentMedia = false;
    example.loadImage.mockImplementation(normal);
  }
});

it("keeps older hosts on the fixed conversation without a topic trigger", async () => {
  await using screen = await render(
    <SidebarProvider>
      <BotWorkspace environmentId={EnvironmentId.make("bot-topics-legacy")} />
    </SidebarProvider>,
  );
  expect(screen.getByRole("button", { name: /Switch topic/ }).elements()).toHaveLength(0);
  await expect.element(screen.getByRole("heading", { name: "小D" })).toBeVisible();
});

it("switches topics from the detail header, with selection and unread marks", async () => {
  example.topicMode = true;
  example.choose.mockClear();
  try {
    await using screen = await render(
      <SidebarProvider>
        <BotWorkspace environmentId={EnvironmentId.make("bot-topics-switch")} />
      </SidebarProvider>,
    );
    await screen.getByRole("button", { name: "Switch topic: Fold6 验收" }).click();
    await expect.element(page.getByRole("button", { name: "New topic" })).toBeDisabled();
    const selected = page.getByRole("button", { name: "Fold6 验收", exact: true });
    await expect.element(selected).toHaveAttribute("aria-current", "true");
    await expect.element(page.getByRole("img", { name: "Unread" })).toBeVisible();
    await page.getByRole("button", { name: /^Android 发布/ }).click();
    await expect
      .element(screen.getByRole("button", { name: "Switch topic: Android 发布" }))
      .toBeVisible();
    expect(example.choose.mock.calls).toEqual([["demo-thread-456"]]);
  } finally {
    example.topicMode = false;
  }
});

it("previews both Slack participants before importing and selecting the verified topic", async () => {
  example.topicMode = true;
  example.previewTopic.mockClear();
  example.importTopic.mockClear();
  example.choose.mockClear();
  try {
    await using screen = await render(
      <SidebarProvider>
        <BotWorkspace environmentId={EnvironmentId.make("bot-topics-import")} />
      </SidebarProvider>,
    );
    await screen.getByRole("button", { name: "Switch topic: Fold6 验收" }).click();
    await page.getByRole("button", { name: "Import existing topic" }).click();
    const link = "https://app.slack.com/archives/D123/p1234567890123456";
    await page.getByLabelText("Slack message link").fill(link);
    await page.getByRole("button", { name: "Preview topic" }).click();
    await expect.element(page.getByText("原话题开头")).toBeVisible();
    await expect.element(page.getByText("我在原话题回复")).toBeVisible();
    expect(example.previewTopic).toHaveBeenCalledWith(link);
    expect(example.importTopic).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Confirm import" }).click();
    await expect.poll(() => example.choose.mock.calls).toEqual([["demo-thread-imported"]]);
    expect(example.importTopic).toHaveBeenCalledWith(link);
  } finally {
    example.topicMode = false;
  }
});

it("does not mark an open topic seen until the document is visible", async () => {
  example.topicMode = true;
  example.markTopicSeen.mockClear();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  try {
    await using screen = await render(
      <SidebarProvider>
        <BotWorkspace environmentId={EnvironmentId.make("bot-topics-background")} />
      </SidebarProvider>,
    );
    await expect.element(screen.getByText("请核对折叠态")).toBeVisible();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(example.markTopicSeen).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await expect.poll(() => example.markTopicSeen.mock.calls.length).toBeGreaterThan(0);
  } finally {
    visibility.mockRestore();
    example.topicMode = false;
  }
});

it("keeps staged files per topic and clears only the sending topic on a late receipt", async () => {
  example.topicMode = true;
  example.send.mockClear();
  let finish!: (value: boolean) => void;
  example.send.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  try {
    await using screen = await render(
      <SidebarProvider>
        <SidebarInset className="flex h-dvh flex-col">
          <BotWorkspace environmentId={EnvironmentId.make("bot-topics-attachments")} />
        </SidebarInset>
      </SidebarProvider>,
    );
    const stage = (name: string) => {
      const clipboard = new DataTransfer();
      clipboard.items.add(new File(["image"], name, { type: "image/png" }));
      screen
        .getByRole("textbox", { name: "Message" })
        .element()
        .dispatchEvent(
          new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData: clipboard,
          }),
        );
    };
    const switchTopic = async (from: string, to: string) => {
      await screen.getByRole("button", { name: `Switch topic: ${from}` }).click();
      await page.getByRole("button", { name: new RegExp(`^${to}`) }).click();
    };
    stage("Topic-A.png");
    await expect.element(screen.getByRole("button", { name: "Topic-A.png" })).toBeVisible();
    await switchTopic("Fold6 验收", "Android 发布");
    expect(screen.getByRole("button", { name: "Topic-A.png" }).elements()).toHaveLength(0);
    stage("Topic-B.png");
    await expect.element(screen.getByRole("button", { name: "Topic-B.png" })).toBeVisible();
    await switchTopic("Android 发布", "Fold6 验收");
    await expect.element(screen.getByRole("button", { name: "Topic-A.png" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Topic-B.png" }).elements()).toHaveLength(0);
    await screen.getByRole("button", { name: "Submit message" }).click();
    await vi.waitFor(() => expect(example.send).toHaveBeenCalledOnce());
    expect(example.send.mock.calls[0]?.[1]).toBe(":demo-thread-123");
    await switchTopic("Fold6 验收", "Android 发布");
    finish(true);
    await expect.element(screen.getByRole("button", { name: "Topic-B.png" })).toBeVisible();
    await switchTopic("Android 发布", "Fold6 验收");
    expect(screen.getByRole("button", { name: "Topic-A.png" }).elements()).toHaveLength(0);
  } finally {
    finish?.(false);
    example.send.mockReset();
    example.send.mockResolvedValue(true);
    example.topicMode = false;
  }
});

it("lists and pages discovered Slack topics without requiring a link, then previews before import", async () => {
  example.topicMode = true;
  example.topicDiscovery = true;
  example.discoverTopics.mockClear();
  example.previewTopic.mockClear();
  example.importTopic.mockClear();
  try {
    await using screen = await render(
      <SidebarProvider>
        <BotWorkspace environmentId={EnvironmentId.make("bot-topics-discovery")} />
      </SidebarProvider>,
    );
    await screen.getByRole("button", { name: "Switch topic: Fold6 验收" }).click();
    await page.getByRole("button", { name: "Import existing topic" }).click();
    await expect.element(page.getByRole("button", { name: /^历史话题一/ })).toBeVisible();
    expect(page.getByLabelText("Slack message link").elements()).toHaveLength(0);
    await page.getByRole("button", { name: "Load more" }).click();
    const second = page.getByRole("button", { name: /^历史话题二/ });
    await expect.element(second).toBeVisible();
    expect(page.getByRole("button", { name: /^历史话题一/ }).elements()).toHaveLength(1);
    expect(example.discoverTopics.mock.calls).toEqual([[undefined], ["page-two"]]);
    await second.click();
    await expect.element(page.getByText("原话题开头")).toBeVisible();
    expect(example.previewTopic).toHaveBeenCalledWith("https://app.slack.com/archives/D123/p456");
    expect(example.importTopic).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Confirm import" }).click();
    await expect
      .poll(() => example.importTopic.mock.calls)
      .toEqual([["https://app.slack.com/archives/D123/p456"]]);
  } finally {
    example.topicMode = false;
    example.topicDiscovery = false;
  }
});

it("creates a topic with a title and one first message, then selects the confirmed topic", async () => {
  example.topicMode = true;
  example.topicCreation = true;
  example.createTopic.mockClear();
  try {
    await using screen = await render(
      <SidebarProvider>
        <BotWorkspace environmentId={EnvironmentId.make("bot-topics-create")} />
      </SidebarProvider>,
    );
    await screen.getByRole("button", { name: "Switch topic: Fold6 验收" }).click();
    await page.getByRole("button", { name: "New topic" }).click();
    const send = page.getByRole("button", { name: "Create and send" });
    await expect.element(send).toBeDisabled();
    await page.getByLabelText("Topic title").fill("新建的讨论");
    await page.getByLabelText("First message").fill(" 第一条消息 ");
    await send.click();
    await expect
      .element(screen.getByRole("button", { name: "Switch topic: 新建的讨论" }))
      .toBeVisible();
    expect(example.createTopic.mock.calls).toEqual([["新建的讨论", "第一条消息"]]);
  } finally {
    example.topicMode = false;
    example.topicCreation = false;
  }
});

it("does not resend an uncertain new topic after closing and reopening the form", async () => {
  example.topicMode = true;
  example.topicCreation = true;
  example.createTopic.mockClear();
  example.createTopic.mockResolvedValueOnce({
    status: "uncertain",
    messages: [],
    threads: [],
    createdThreadId: "unconfirmed-topic",
  });
  try {
    await using screen = await render(
      <SidebarProvider>
        <BotWorkspace environmentId={EnvironmentId.make("bot-topics-create-uncertain")} />
      </SidebarProvider>,
    );
    const openForm = async () => {
      await screen.getByRole("button", { name: "Switch topic: Fold6 验收" }).click();
      await page.getByRole("button", { name: "New topic" }).click();
      await page.getByLabelText("Topic title").fill("不重复的话题");
      await page.getByLabelText("First message").fill("不重复的首条消息");
      await page.getByRole("button", { name: "Create and send" }).click();
      await expect
        .element(
          page.getByText(
            "We could not confirm topic creation. Check your topics before sending again.",
          ),
        )
        .toBeVisible();
    };
    await openForm();
    await userEvent.keyboard("{Escape}");
    await openForm();
    expect(example.createTopic).toHaveBeenCalledOnce();
  } finally {
    example.topicMode = false;
    example.topicCreation = false;
  }
});
