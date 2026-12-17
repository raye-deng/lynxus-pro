import { expect, it, vi } from "vite-plus/test";
import type { SlackDotInput, SlackDotResult } from "@lynxus-pro/contracts";
import {
  createSlackDotPresence,
  createSlackDotWorkspace,
  parseSlackMessage,
  parseSlackMessageBlocks,
} from "./slackDotWorkspace.ts";

const ready = (): SlackDotResult => ({ status: "ready", threads: [], messages: [] });

it("locks one send before the first await and keeps the selected thread", async () => {
  let seq = 0;
  const studio = createSlackDotWorkspace(() => "key-" + ++seq);
  const command = vi.fn(async (_input: SlackDotInput) => ready());
  const close = studio.start(command);
  await vi.waitFor(() => expect(studio.getSnapshot().status).toBe("ready"));
  studio.newThread();
  studio.setDraft("hello");
  const first = studio.send();
  const second = studio.send();
  await Promise.all([first, second]);
  const sends = command.mock.calls.filter(([input]) => input.action === "send");
  expect(sends).toHaveLength(1);
  expect(studio.getSnapshot().current).toBe("key-1");
  expect(studio.getSnapshot().draft).toBe("");
  close();
});

it("retains a draft and blocks repeat sends when the transport response is lost", async () => {
  let seq = 0;
  const studio = createSlackDotWorkspace(() => "key-" + ++seq);
  const close = studio.start(async (input) => {
    if (input.action === "send") throw Error("offline");
    return ready();
  });
  await vi.waitFor(() => expect(studio.getSnapshot().status).toBe("ready"));
  studio.newThread();
  studio.setDraft("keep my draft");
  await studio.send();
  expect(studio.getSnapshot().draft).toBe("keep my draft");
  expect(studio.getSnapshot().canSend).toBe(false);
  expect(studio.getSnapshot().status).toBe("uncertain");
  close();
});

it("reconciles an accepted send after its RPC response was lost without resending", async () => {
  let seq = 0;
  let accepted: SlackDotResult["messages"][number] | undefined;
  const bot = createSlackDotWorkspace(() => "key-" + ++seq);
  let sends = 0;
  const close = bot.start(async (input) => {
    if (input.action === "send") {
      sends++;
      accepted = { id: input.requestId, role: "user", text: input.text, status: "accepted", at: 1 };
      throw Error("connection changed while returning");
    }
    return { ...ready(), messages: input.action === "read" && accepted ? [accepted] : [] };
  });
  await vi.waitFor(() => expect(bot.getSnapshot().status).toBe("ready"));
  bot.newThread();
  bot.setDraft("one request");
  await bot.send();
  await vi.waitFor(() => expect(bot.getSnapshot().result.messages[0]?.status).toBe("accepted"));
  expect(bot.getSnapshot().status).toBe("ready");
  expect(bot.getSnapshot().draft).toBe("");
  expect(sends).toBe(1);
  close();
});

it("restores drafts after remount and isolates a different authorized destination", async () => {
  const persisted = new Map<string, string>();
  const storage = {
    read: (key: string) => persisted.get(key),
    write: (key: string, value: string) => {
      persisted.set(key, value);
    },
  };
  function open(scope: string) {
    const bot = createSlackDotWorkspace(() => "send-id", storage);
    const close = bot.start(async () => ({ ...ready(), draftScope: scope }));
    bot.choose("fixed");
    return { bot, close };
  }
  const first = open("old-dm");
  await vi.waitFor(() => expect(first.bot.getSnapshot().status).toBe("ready"));
  first.bot.setDraft("写到一半");
  first.close();
  const other = open("new-dm");
  await vi.waitFor(() => expect(other.bot.getSnapshot().status).toBe("ready"));
  expect(other.bot.getSnapshot().draft).toBe("");
  other.close();
  const reopened = open("old-dm");
  await vi.waitFor(() => expect(reopened.bot.getSnapshot().draft).toBe("写到一半"));
  await reopened.bot.send();
  expect(reopened.bot.getSnapshot().draft).toBe("");
  reopened.close();
});

it("renders Slack link labels, entities, simple emphasis and inert code", () => {
  expect(
    parseSlackMessage(
      "*资料* <https://example.com/?a=1&amp;b=2|打开 &amp; 查看>\n" +
        "_下一行_ ~删除~ " +
        "\x60<https://example.com/|不要打开>\x60" +
        " <mailto:test@example.com|邮件> <#C123|release> &lt;ok&gt;",
    ),
  ).toEqual([
    { text: "资料", style: "bold" },
    { text: " " },
    { text: "打开 & 查看", href: "https://example.com/?a=1&b=2" },
    { text: "\n" },
    { text: "下一行", style: "italic" },
    { text: " " },
    { text: "删除", style: "strike" },
    { text: " " },
    { text: "<https://example.com/|不要打开>", style: "code" },
    { text: " " },
    { text: "邮件", href: "mailto:test@example.com" },
    { text: " " },
    { text: "#release" },
    { text: " <ok>" },
  ]);
  for (const value of [
    "<javascript:alert(1)|click>",
    "<file:///tmp/notes|path>",
    "<https://u:p@example.com|label>",
    "&lt;https://example.com|escaped&gt;",
  ]) {
    expect(parseSlackMessage(value).some((part) => part.href)).toBe(false);
  }
});

it("reports first history as loading until the fixed-thread read returns, including empty history", async () => {
  const bot = createSlackDotWorkspace(() => "request");
  const history = Promise.withResolvers<SlackDotResult>();
  const close = bot.start(async (input) =>
    input.action === "list" ? { ...ready(), fixedThreadId: "fixed" } : history.promise,
  );
  try {
    await vi.waitFor(() => expect(bot.getSnapshot().result.fixedThreadId).toBe("fixed"));
    bot.choose("fixed");
    expect(bot.getSnapshot().loadingMessages).toBe(true);
    history.resolve(ready());
    await vi.waitFor(() => expect(bot.getSnapshot().loadingMessages).toBe(false));
    expect(bot.getSnapshot().result.messages).toEqual([]);
  } finally {
    close();
  }
});

it("ends a stalled read and permits retry without painting its late result", async () => {
  vi.useFakeTimers();
  const bot = createSlackDotWorkspace(() => "request");
  const blocked = Promise.withResolvers<SlackDotResult>();
  const bad = bot.start(() => blocked.promise);
  let good: (() => void) | undefined;
  try {
    expect(bot.getSnapshot().initialLoading).toBe(true);
    await vi.advanceTimersByTimeAsync(18_000);
    expect(bot.getSnapshot().status).toBe("disconnected");
    expect(bot.getSnapshot().initialLoading).toBe(false);
    bad();
    good = bot.start(async () => ({ ...ready(), fixedThreadId: "current" }));
    await vi.advanceTimersByTimeAsync(0);
    blocked.resolve({ ...ready(), fixedThreadId: "stale" });
    await vi.advanceTimersByTimeAsync(0);
    expect(bot.getSnapshot().result.fixedThreadId).toBe("current");
  } finally {
    (good ?? bad)();
    vi.useRealTimers();
  }
});

it("keeps safe Markdown links within emphasis and code links inert", () => {
  expect(parseSlackMessage("**[下载 APK](https://example.com/app.apk)**")).toEqual([
    { text: "下载 APK", style: "bold", href: "https://example.com/app.apk" },
  ]);
  expect(parseSlackMessage("_[说明](https://example.com/docs)_")).toEqual([
    { text: "说明", style: "italic", href: "https://example.com/docs" },
  ]);
  expect(
    parseSlackMessage("**`[literal](https://example.com/docs)` [bad](file:///private)**").some(
      (part) => part.href,
    ),
  ).toBe(false);
});

it("preserves literal line boundaries, list rows and a Slack same-line fenced block", () => {
  expect(
    parseSlackMessageBlocks(
      "关于配置：\r\n下一行\r\n• 字段 A\r\n• <https://example.com/a|查看详情>\r\n\r\n```Name:   foo\r\nID:     <https://example.com>|literal```\r\n\r\n7. 保持编号\r\n9. 原编号\r\n&gt; 注释",
    ),
  ).toEqual([
    { kind: "paragraph", lines: [[{ text: "关于配置：" }], [{ text: "下一行" }]] },
    {
      kind: "list",
      ordered: false,
      items: [
        { parts: [{ text: "字段 A" }] },
        { parts: [{ text: "查看详情", href: "https://example.com/a" }] },
      ],
    },
    { kind: "code", text: "Name:   foo\nID:     <https://example.com>|literal" },
    {
      kind: "list",
      ordered: true,
      items: [
        { number: 7, parts: [{ text: "保持编号" }] },
        { number: 9, parts: [{ text: "原编号" }] },
      ],
    },
    { kind: "quote", lines: [[{ text: "注释" }]] },
  ]);
  expect(parseSlackMessageBlocks("```json\n  {}\n```")).toEqual([{ kind: "code", text: "  {}" }]);
  expect(parseSlackMessageBlocks("```\njson\n  {}\n```")).toEqual([
    { kind: "code", text: "json\n  {}" },
  ]);
});

it("shows one local pending message immediately, replaces it on confirmation and restores rejected drafts", async () => {
  let seq = 0;
  let receipt = Promise.withResolvers<SlackDotResult>();
  const accepted = { id: "key-1", role: "user", text: "hello", status: "accepted", at: 2 } as const;
  let confirmed = false;
  const command = vi.fn(async (input: SlackDotInput) =>
    input.action === "send"
      ? receipt.promise
      : {
          ...ready(),
          messages: confirmed && input.action === "read" ? [accepted] : [],
        },
  );
  const studio = createSlackDotWorkspace(() => "key-" + ++seq);
  const close = studio.start(command);
  try {
    await vi.waitFor(() => expect(studio.getSnapshot().status).toBe("ready"));
    studio.choose("thread");
    studio.setDraft("hello");
    const first = studio.send();
    expect(studio.getSnapshot().pendingMessage).toMatchObject({
      id: "key-1",
      status: "sending",
      text: "hello",
    });
    expect(studio.getSnapshot().draft).toBe("");
    await expect(studio.send()).resolves.toBe(false);
    confirmed = true;
    receipt.resolve({ ...ready(), messages: [accepted] });
    await expect(first).resolves.toBe(true);
    expect(studio.getSnapshot().pendingMessage).toBeUndefined();
    expect(studio.getSnapshot().result.messages).toEqual([accepted]);
    receipt = Promise.withResolvers<SlackDotResult>();
    studio.setDraft("keep me");
    const second = studio.send();
    receipt.resolve({ ...ready(), status: "unavailable" });
    await expect(second).resolves.toBe(false);
    expect(studio.getSnapshot().draft).toBe("keep me");
    expect(studio.getSnapshot().pendingMessage).toBeUndefined();
  } finally {
    close();
  }
});

it("keeps a verified row during timeouts and a cold restart; unread clears only after viewing replies", () => {
  let persisted: string | null = null;
  const open = () =>
    createSlackDotPresence(
      () => persisted,
      (data) => {
        persisted = data;
      },
    );
  let presence = open();
  presence.observe("a", { ...ready(), draftScope: "first", latestReplyAt: 12 });
  expect(presence.snapshot().get("a")).toEqual({ scope: "first", latest: 12, seen: 0 });
  presence = open();
  const original = presence.snapshot();
  presence.observe("a", { ...ready(), status: "disconnected" });
  presence.observe("a", { ...ready(), status: "unavailable" });
  expect(presence.snapshot()).toBe(original);
  presence.observe("a", { ...ready(), draftScope: "first", latestReplyAt: 12 }, true);
  expect(presence.snapshot().get("a")?.seen).toBe(0);
  presence.observe(
    "a",
    {
      ...ready(),
      draftScope: "first",
      messages: [
        { id: "b", text: "visible Bot reply", at: 12, role: "bot", status: "reply" },
        { id: "c", text: "own message", at: 13, role: "user", status: "accepted" },
      ],
    },
    true,
  );
  expect(presence.snapshot().get("a")?.seen).toBe(12);
  presence.observe("a", { ...ready(), draftScope: "first", latestReplyAt: 11 });
  expect(presence.snapshot().get("a")?.latest).toBe(12);
  presence.observe("a", { ...ready(), draftScope: "replacement" });
  expect(presence.snapshot().get("a")).toEqual({ scope: "replacement", latest: 0, seen: 0 });
  presence.observe("a", { ...ready(), status: "denied" });
  expect(presence.snapshot().has("a")).toBe(false);
});

it("recovers flattened legacy bullets and padded identifier fields without splitting arbitrary code", () => {
  const raw =
    "Authorization: • Client ID: `111.222` • Workspace ID: `DEMO` • Bot ID: `BOT` Use the same account.";
  expect(parseSlackMessageBlocks(raw)).toEqual([
    { kind: "paragraph", lines: [[{ text: "Authorization:" }]] },
    {
      kind: "list",
      ordered: false,
      items: [
        { parts: [{ text: "Client ID: " }, { text: "111.222", style: "code" }] },
        { parts: [{ text: "Workspace ID: " }, { text: "DEMO", style: "code" }] },
        { parts: [{ text: "Bot ID: " }, { text: "BOT", style: "code" }] },
      ],
    },
    { kind: "paragraph", lines: [[{ text: "Use the same account." }]] },
  ]);
  expect(
    parseSlackMessageBlocks("``` Client ID: 111.222 Workspace ID:   DEMO Bot ID:   BOT ```"),
  ).toEqual([{ kind: "code", text: "Client ID: 111.222\nWorkspace ID:   DEMO\nBot ID:   BOT" }]);
  expect(parseSlackMessageBlocks("```print(token: val other: value)```")).toEqual([
    { kind: "code", text: "print(token: val other: value)" },
  ]);
  expect(parseSlackMessageBlocks("First `literal • a • b` only")).toHaveLength(1);
  expect(parseSlackMessageBlocks("````\nName: a\n```\n````")).toEqual([
    { kind: "code", text: "Name: a\n```" },
  ]);
  expect(parseSlackMessage("**bold** [a](https://example.com) [bad](file:///home/x)")).toEqual([
    { text: "bold", style: "bold" },
    { text: " " },
    { text: "a", href: "https://example.com" },
    { text: " " },
    { text: "[bad](file:///home/x)" },
  ]);
});

it("retains Slack spans even when the JS runtime does not provide named capture groups", () => {
  const exec = RegExp.prototype.exec;
  const spy = vi.spyOn(RegExp.prototype, "exec").mockImplementation(function (
    this: RegExp,
    input: string,
  ) {
    const result = exec.call(this, input);
    if (result) delete result.groups;
    return result;
  });
  let parts: ReturnType<typeof parseSlackMessage>;
  try {
    parts = parseSlackMessage(
      "已发布：<https://example.com/app.apk|Android APK>，" +
        "*重要* **[iOS 签名归档](https://example.com/ios.zip)**（已保留）",
    );
  } finally {
    spy.mockRestore();
  }
  expect(parts.filter((part) => part.href)).toEqual([
    { text: "Android APK", href: "https://example.com/app.apk" },
    { text: "iOS 签名归档", style: "bold", href: "https://example.com/ios.zip" },
  ]);
  expect(parts).toContainEqual({ text: "重要", style: "bold" });
});

it("imports without changing the active topic or mixing its draft and late receipt", async () => {
  const a = { id: "fixed-topic", title: "A", updatedAt: 1 };
  const b = { id: "imported-topic", title: "B", updatedAt: 2, unread: true };
  const bot = createSlackDotWorkspace(() => "topic-send-receipt");
  let finish: ((result: SlackDotResult) => void) | undefined;
  const read = vi.fn(async (input: SlackDotInput): Promise<SlackDotResult> => {
    const common = {
      ...ready(),
      supportsTopics: true,
      draftScope: "known-dm",
      canUploadFile: true,
    };
    if (input.action === "preview-topic") return common;
    if (input.action === "import-topic")
      return {
        ...common,
        importedThreadId: b.id,
        threads: [a, b],
      };
    if (input.action === "send")
      return new Promise((resolve) => {
        finish = resolve;
      });
    return { ...common, threads: [a, b] };
  });
  const close = bot.start(read);
  try {
    await vi.waitFor(() => expect(bot.getSnapshot().result.supportsTopics).toBe(true));
    bot.choose(a.id);
    await vi.waitFor(() => expect(bot.getSnapshot().historyLoaded).toBe(true));
    bot.setDraft("A draft");
    await bot.previewTopic("preview-link");
    await bot.importTopic("preview-link");
    expect(bot.getSnapshot().current).toBe(a.id);
    expect(bot.getSnapshot().draft).toBe("A draft");
    bot.choose(b.id);
    bot.setDraft("B draft");
    bot.choose(a.id);
    const sent = bot.send({ name: "a.png", base64: "AA==" }, "known-dm:fixed-topic");
    expect(bot.getSnapshot().pendingMessage?.outgoingFile?.name).toBe("a.png");
    bot.choose(b.id);
    expect(bot.getSnapshot().pendingMessage).toBeUndefined();
    expect(bot.getSnapshot().draft).toBe("B draft");
    finish!({
      ...ready(),
      supportsTopics: true,
      draftScope: "known-dm",
      messages: [
        { id: "topic-send-receipt", role: "user", text: "A draft", status: "accepted", at: 1 },
      ],
    });
    await sent;
    expect(bot.getSnapshot().current).toBe(b.id);
    expect(bot.getSnapshot().draft).toBe("B draft");
    expect(bot.getSnapshot().result.messages).toEqual([]);
    expect(read.mock.calls.find(([input]) => input.action === "send")?.[0]).toMatchObject({
      threadId: a.id,
      text: "A draft",
    });
  } finally {
    close();
  }
});

it("drops the selected Slack topic when the underlying grant changes", async () => {
  const bot = createSlackDotWorkspace(() => "topic-request-999");
  let scope = "grant-one";
  const close = bot.start(async () => ({
    ...ready(),
    draftScope: scope,
    supportsTopics: true,
    fixedThreadId: "fixed",
  }));
  try {
    await vi.waitFor(() => expect(bot.getSnapshot().result.draftScope).toBe("grant-one"));
    bot.choose("old-imported-topic");
    await vi.waitFor(() => expect(bot.getSnapshot().historyLoaded).toBe(true));
    bot.setDraft("private old draft");
    scope = "grant-two";
    await bot.refresh();
    await vi.waitFor(() => expect(bot.getSnapshot().result.draftScope).toBe("grant-two"));
    expect(bot.getSnapshot().current).toBeNull();
    expect(bot.getSnapshot().draft).toBe("");
  } finally {
    close();
  }
});

it("discovers a requested page and coalesces rapid or ambiguous new topic sends", async () => {
  const bot = createSlackDotWorkspace(() => "create-topic-test-id");
  const discovered = {
    id: "discovered-topic",
    title: "Release",
    updatedAt: 1,
    link: "https://app.slack.com/archives/DTEST/p1796740084000001",
  };
  const base = {
    ...ready(),
    draftScope: "test-grant",
    supportsTopicDiscovery: true,
    supportsTopicCreation: true,
  };
  const request = vi.fn(async (input: SlackDotInput): Promise<SlackDotResult> => {
    if (input.action === "create-topic") throw Error("receipt lost");
    if (input.action === "discover-topics") return { ...base, importCandidates: [discovered] };
    return base;
  });
  const close = bot.start(request);
  try {
    await vi.waitFor(() => expect(bot.getSnapshot().result.supportsTopicCreation).toBe(true));
    expect((await bot.discoverTopics("page-2")).importCandidates).toEqual([discovered]);
    expect(
      request.mock.calls.some(
        ([input]) => input.action === "discover-topics" && input.cursor === "page-2",
      ),
    ).toBe(true);
    const [first, second] = await Promise.all([
      bot.createTopic("Topic", "Question"),
      bot.createTopic("Topic", "Question"),
    ]);
    expect(first.status).toBe("uncertain");
    expect(second.status).toBe("uncertain");
    expect((await bot.createTopic("Topic", "Question")).status).toBe("uncertain");
    expect(request.mock.calls.filter(([input]) => input.action === "create-topic")).toHaveLength(1);
  } finally {
    close();
  }
});
