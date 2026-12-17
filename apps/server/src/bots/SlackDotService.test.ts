// @effect-diagnostics nodeBuiltinImport:off - Use real temporary files to test the journal across service restart.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SLACK_DOT_MAX_FILE_BYTES } from "@lynxus-pro/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { makeSlackDotService } from "./SlackDotService.ts";
import { createSlackMcpSender, readSlackMcpReceipt, slackMcpSend } from "./slackMcp.ts";

const own = {
  token: "xoxp-fake",
  subject: "owner",
  team: "TTEST",
  channel: "DTEST",
  owner: "UOWNER",
  dot: "UDOT",
};
const root = "1796740084.000001";
const threadId = "thread-123456789";
const formattedReply = "第一行\n• <https://example.com/|构建>\n• 第二项\n\n```Name: a\nID:   b```";
const say = (requestId: string, text = "hello") =>
  ({ action: "send", threadId, requestId, text }) as const;
const mockSlack = (seen: string[] = [], identity = own.owner) =>
  (async (url, init) => {
    const method = String(url).split("/").pop()!;
    seen.push(method);
    if (method === "auth.test")
      return Response.json({ ok: true, team_id: own.team, user_id: identity });
    if (method === "conversations.info") {
      expect(String(init?.body)).toBe("channel=DTEST");
      return Response.json({ ok: true, channel: { id: own.channel, is_im: true, user: own.dot } });
    }
    expect(method).toBe("conversations.replies");
    const fields = new URLSearchParams(String(init?.body));
    expect(fields.get("channel")).toBe(own.channel);
    expect(fields.get("ts")).toBe(root);
    return Response.json({
      ok: true,
      messages: [
        { ts: root, user: own.owner, text: "original" },
        { ts: "1796740085.000001", thread_ts: root, user: "UOTHER", text: "never show" },
        {
          ts: "1796740086.000001",
          thread_ts: "1796740084.000000",
          user: own.dot,
          text: "other thread",
        },
        { ts: "1796740087.000001", thread_ts: root, user: own.dot, text: "first reply" },
        { ts: "1796740088.000001", thread_ts: root, user: own.dot, text: formattedReply },
        {
          ts: "1796740089.000001",
          thread_ts: root,
          user: own.dot,
          text: "flattened • a • b",
          blocks: [
            {
              type: "rich_text",
              elements: [
                {
                  type: "rich_text_list",
                  style: "bullet",
                  elements: [
                    { type: "rich_text_section", elements: [{ type: "text", text: "a" }] },
                    { type: "rich_text_section", elements: [{ type: "text", text: "b" }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  }) satisfies typeof fetch;

describe("Bot workspace", () => {
  it("keeps multiple Dot replies in the exact Slack thread and deduplicates user requests across restart", async () => {
    const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-dot-"));
    const calls: Array<string | undefined> = [];
    const request = mockSlack();
    const send: typeof slackMcpSend = async (input) => {
      calls.push(input.root);
      await input.beforeWrite();
      return input.root ? "1796740090.000001" : root;
    };
    try {
      let svc = makeSlackDotService({ config: own, stateDir, request, send });
      expect((await svc.dispatch("other", { action: "list" })).status).toBe("denied");
      expect((await svc.dispatch(own.subject, say("request-first-123"))).status).toBe("ready");
      const history = await svc.dispatch(own.subject, { action: "read", threadId });
      expect(history.messages.filter((x) => x.role === "bot").map((x) => x.text)).toEqual([
        "first reply",
        formattedReply,
        "- a\n- b",
      ]);
      expect((await svc.dispatch(own.subject, say("request-follow-123", "continue"))).status).toBe(
        "ready",
      );
      expect(calls).toEqual([undefined, root]);
      svc = makeSlackDotService({ config: own, stateDir, request, send });
      expect((await svc.dispatch(own.subject, say("request-follow-123", "continue"))).status).toBe(
        "ready",
      );
      expect(calls).toEqual([undefined, root]);
    } finally {
      await rm(stateDir, { recursive: true, force: true });
    }
  });

  it("loads only an image shared by the verified Dot in its own thread", async () => {
    const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-img-"));
    const image = { id: "FTEST123", name: "cloud.png", mimetype: "image/png" };
    let hostile = false;
    const downloads: string[] = [];
    const request: typeof fetch = async (url, init) => {
      const path = String(url);
      if (path.endsWith("/users.info"))
        return Response.json({
          ok: true,
          user: { id: own.dot, profile: { image_48: "https://avatars.slack-edge.com/avatar.png" } },
        });
      if (path.endsWith("/files.info"))
        return Response.json({
          ok: true,
          file: {
            ...image,
            ...(hostile ? {} : { thumb_160: "https://files.slack.com/cloud-small.png" }),
            url_private: hostile
              ? "https://files.slack.com.example.test/cloud.png"
              : "https://files.slack.com/cloud.png",
          },
        });
      if (path.endsWith("/conversations.replies"))
        return Response.json({
          ok: true,
          messages: [
            {
              ts: "1796740085.000001",
              thread_ts: root,
              user: own.dot,
              subtype: "file_share",
              files: [image],
            },
            {
              ts: "1796740086.000001",
              thread_ts: root,
              user: "UOTHER",
              subtype: "file_share",
              files: [{ ...image, id: "FOTHER123" }],
            },
          ],
        });
      if (
        path === "https://files.slack.com/cloud.png" ||
        path === "https://files.slack.com/cloud-small.png"
      ) {
        downloads.push(path);
        expect(init?.redirect).toBe("error");
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + own.token);
        return new Response(Buffer.from("89504e470d0a1a0a", "hex"), {
          headers: { "content-type": "image/png" },
        });
      }
      return mockSlack()(url, init);
    };
    try {
      const svc = makeSlackDotService({
        config: own,
        stateDir,
        request,
        send: async ({ beforeWrite }) => {
          await beforeWrite();
          return root;
        },
      });
      const list = await svc.dispatch(own.subject, { action: "list" });
      expect(list.fixedThreadId).toBe("lynxus-slack-dot-session");
      expect(list.avatarUrl).toBe("https://avatars.slack-edge.com/avatar.png");
      await svc.dispatch(own.subject, say("request-first-123"));
      const loaded = await svc.dispatch(own.subject, { action: "read", threadId });
      expect(loaded.fixedThreadId).toBe(threadId);
      expect(loaded.messages.filter(({ role }) => role === "bot")).toEqual([
        expect.objectContaining({ text: "", images: [{ id: image.id, name: "cloud.png" }] }),
      ]);
      const load = (fileId: string, target = threadId, size: "thumbnail" | "large" = "thumbnail") =>
        svc.dispatch(own.subject, { action: "attachment", threadId: target, fileId, size });
      expect((await load(image.id)).imageData).toBe("data:image/png;base64,iVBORw0KGgo=");
      expect((await load(image.id, threadId, "large")).imageData).toBe(
        "data:image/png;base64,iVBORw0KGgo=",
      );
      expect((await load("FOTHER123")).status).toBe("denied");
      expect((await load(image.id, "an-unrelated-thread")).status).toBe("denied");
      hostile = true;
      expect((await load(image.id)).status).toBe("unavailable");
      expect(downloads).toEqual([
        "https://files.slack.com/cloud-small.png",
        "https://files.slack.com/cloud.png",
      ]);
    } finally {
      await rm(stateDir, { recursive: true, force: true });
    }
  });

  it("does not retry after an indeterminate Slack write", async () => {
    const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-dot-"));
    let calls = 0;
    const send: typeof slackMcpSend = async (input) => {
      calls++;
      await input.beforeWrite();
      throw Error("lost response");
    };
    try {
      const svc = makeSlackDotService({ config: own, stateDir, request: mockSlack(), send });
      const first = await svc.dispatch(own.subject, say("request-first-123"));
      expect(first.status).toBe("uncertain");
      expect(first.messages.map(({ status }) => status)).toEqual(["uncertain"]);
      const restarted = makeSlackDotService({ config: own, stateDir, request: mockSlack(), send });
      const later = await restarted.dispatch(own.subject, say("request-other-123"));
      expect(later.status).toBe("uncertain");
      expect(calls).toBe(1);
    } finally {
      await rm(stateDir, { recursive: true, force: true });
    }
  });

  it("does not touch any Slack thread when subject or Slack identity is wrong", async () => {
    const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-dot-"));
    const seen: string[] = [];
    try {
      const svc = makeSlackDotService({
        config: own,
        stateDir,
        request: mockSlack(seen, "UWRONG"),
      });
      expect((await svc.dispatch("other", say("request-first-123"))).status).toBe("denied");
      expect(seen).toEqual([]);
      expect((await svc.dispatch(own.subject, say("request-first-123"))).status).toBe(
        "disconnected",
      );
      expect(seen).toEqual(["auth.test"]);
    } finally {
      await rm(stateDir, { recursive: true, force: true });
    }
  });
});

describe("official Slack MCP path", () => {
  it("discovers only the designated send tool, sends thread_ts unchanged, and journals before network write", async () => {
    let began = false;
    let emitted = false;
    const request: typeof fetch = async (url, init) => {
      expect(url).toBe("https://mcp.slack.com/mcp");
      const rpc = JSON.parse(String(init?.body));
      const { id, method } = rpc;
      if (method === "initialize")
        return Response.json({ id, result: { protocolVersion: "2025-06-18" } });
      if (method === "notifications/initialized") return new Response(null, { status: 202 });
      if (method === "tools/list") {
        return Response.json({
          id,
          result: {
            tools: [
              {
                name: "slack_send_message",
                inputSchema: {
                  properties: { channel_id: {}, message: {}, thread_ts: {} },
                  required: ["channel_id", "message"],
                },
              },
            ],
          },
        });
      }
      expect(began).toBe(true);
      expect(emitted).toBe(false);
      emitted = true;
      expect(method).toBe("tools/call");
      expect(rpc.params).toEqual({
        name: "slack_send_message",
        arguments: { channel_id: "DTEST", message: "&lt;@UOTHER&gt;", thread_ts: root },
      });
      return Response.json({
        id,
        result: {
          structuredContent: {
            message_context: { channel_id: "DTEST", message_ts: "1796740090.000001" },
          },
        },
      });
    };
    await expect(
      slackMcpSend({
        token: own.token,
        channel: own.channel,
        text: "<@UOTHER>",
        root,
        request,
        beforeWrite: async () => {
          began = true;
        },
      }),
    ).resolves.toBe("1796740090.000001");
    expect(emitted).toBe(true);
    expect(
      readSlackMcpReceipt({ structuredContent: { channel: "DOTHER", ts: root } }, "DTEST"),
    ).toBeNull();
  });
});

it.each(["complete receipt", "lost receipt", "message lookup"] as const)(
  "confirms an attachment only in the authorized DM and deduplicates it (%s)",
  async (proof) => {
    const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-dot-"));
    const uploadId = "FUPLOAD123";
    let completeCalls = 0;
    let reveal = false;
    let shareOwner = "UOTHER";
    let shareChannel = "DOTHER";
    const photoBytes = Buffer.alloc(SLACK_DOT_MAX_FILE_BYTES, 0xfe);
    const request: typeof fetch = async (url, init) => {
      const path = String(url);
      const fields = new URLSearchParams(String(init?.body));
      if (path.endsWith("/files.getUploadURLExternal")) {
        expect(fields.get("length")).toBe(String(photoBytes.length));
        expect(fields.get("filename")).toBe("screenshot.png");
        return Response.json({
          ok: true,
          file_id: uploadId,
          upload_url: "https://files.slack.com/upload/v1/test",
        });
      }
      if (path === "https://files.slack.com/upload/v1/test") {
        expect(new Headers(init?.headers).has("Authorization")).toBe(false);
        const uploaded = Buffer.from(init?.body as Uint8Array);
        expect(uploaded.length).toBe(photoBytes.length);
        expect(uploaded.equals(photoBytes)).toBe(true);
        expect(init?.redirect).toBe("error");
        return new Response(null, { status: 200 });
      }
      if (path.endsWith("/files.completeUploadExternal")) {
        completeCalls++;
        expect(fields.get("channel_id")).toBe(own.channel);
        expect(fields.get("thread_ts")).toBe(root);
        expect(fields.get("initial_comment")).toBe("caption");
        if (proof === "complete receipt")
          return Response.json({ ok: true, files: [{ id: uploadId }] });
        if (proof === "lost receipt") throw new Error("connection reset after Slack committed");
        return Response.json({ ok: true });
      }
      if (path.endsWith("/files.info")) {
        expect(fields.get("file")).toBe(uploadId);
        // @effect-diagnostics-next-line globalDate:off - Fixture receipt shares the real journal clock.
        const receiptSeconds = Math.floor(Date.now() / 1000);
        return Response.json(
          proof === "lost receipt"
            ? {
                ok: true,
                file: {
                  id: uploadId,
                  user: shareOwner,
                  shares: {
                    private: {
                      [shareChannel]: [{ ts: `${receiptSeconds}.000001`, thread_ts: root }],
                    },
                  },
                },
              }
            : { ok: false, error: "missing_scope" },
        );
      }
      if (path.endsWith("/conversations.replies")) {
        if (proof !== "message lookup")
          return Response.json({ ok: false, error: "ratelimited" }, { status: 429 });
        return Response.json({
          ok: true,
          messages: reveal
            ? [
                {
                  user: own.owner,
                  ts: "1796740085.000001",
                  thread_ts: root,
                  files: [{ id: uploadId }],
                },
              ]
            : [],
        });
      }
      return mockSlack()(url, init);
    };
    try {
      const make = (canUploadFile: boolean) =>
        makeSlackDotService({
          config: { ...own, canUploadFile },
          stateDir,
          request,
          send: async (input) => {
            await input.beforeWrite();
            return root;
          },
        });
      const fileSend = {
        ...say("file-request-123", "caption"),
        file: { name: "screenshot.png", base64: photoBytes.toString("base64") },
      };
      expect((await make(false).dispatch(own.subject, fileSend)).status).toBe("unavailable");
      const service = make(true);
      expect((await service.dispatch(own.subject, say("establish-root-123"))).status).toBe("ready");
      expect(
        (
          await service.dispatch(own.subject, {
            ...fileSend,
            requestId: "file-too-large-123",
            file: {
              name: "screenshot.png",
              base64: Buffer.alloc(SLACK_DOT_MAX_FILE_BYTES + 1).toString("base64"),
            },
          })
        ).status,
      ).toBe("invalid");
      expect(completeCalls).toBe(0);
      const sent = await service.dispatch(own.subject, fileSend);
      if (proof === "complete receipt") expect(sent.status).toBe("ready");
      else expect(sent.status).toBe("uncertain");
      if (proof === "lost receipt") {
        const read = () => make(true).dispatch(own.subject, { action: "read", threadId });
        expect((await read()).messages.at(-1)?.status).toBe("uncertain");
        shareOwner = own.owner;
        expect((await read()).messages.at(-1)?.status).toBe("uncertain");
        shareChannel = own.channel;
      }
      reveal = true;
      const observed =
        proof === "complete receipt"
          ? sent
          : await make(true).dispatch(own.subject, { action: "read", threadId });
      expect(observed.messages.at(-1)).toMatchObject({
        status: "accepted",
        outgoingFile: { id: uploadId, name: "screenshot.png" },
      });
      await service.dispatch(own.subject, fileSend);
      expect(completeCalls).toBe(1);
    } finally {
      await rm(stateDir, { recursive: true, force: true });
    }
  },
);

it("previews the newest Bot reply without holding up list, returns only its timestamp and excludes other senders", async () => {
  const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-preview-"));
  const wait = Promise.withResolvers<Response>();
  let probes = 0;
  const request: typeof fetch = async (url, init) => {
    if (String(url).endsWith("/conversations.replies")) {
      probes++;
      expect(new URLSearchParams(String(init?.body)).get("ts")).toBe(root);
      return wait.promise;
    }
    return mockSlack()(url, init);
  };
  const send: typeof slackMcpSend = async ({ beforeWrite }) => {
    await beforeWrite();
    return root;
  };
  try {
    const svc = makeSlackDotService({ config: own, stateDir, request, send });
    await svc.dispatch(own.subject, say("request-preview-123"));
    const preview = { action: "list", previewReplies: true } as const;
    expect(await svc.dispatch(own.subject, preview)).toMatchObject({
      latestReplyAt: 0,
      messages: [],
    });
    const botReply = "1796740085.000001";
    wait.resolve(
      Response.json({
        ok: true,
        messages: [
          { ts: botReply, thread_ts: root, user: own.dot, text: "reply" },
          { ts: "1796740086.000001", thread_ts: root, user: own.owner, text: "own" },
          { ts: "1796740087.000001", thread_ts: root, user: own.dot, hidden: true, text: "hidden" },
          { ts: "1796740088.000001", thread_ts: "1796740099.000001", user: own.dot, text: "other" },
        ],
      }),
    );
    await vi.waitFor(async () =>
      expect(await svc.dispatch(own.subject, preview)).toMatchObject({
        latestReplyAt: Number(botReply) * 1000,
        threads: [
          expect.objectContaining({ id: threadId, latestReplyAt: Number(botReply) * 1000 }),
        ],
        messages: [],
      }),
    );
    expect(probes).toBe(1);
  } finally {
    await rm(stateDir, { recursive: true, force: true });
  }
});

it("reuses the negotiated MCP session and never retries a write that lacks a receipt", async () => {
  const calls: string[] = [];
  let fail = false;
  const request: typeof fetch = async (_url, init) => {
    const { method, id } = JSON.parse(String(init?.body));
    calls.push(method);
    if (method === "initialize")
      return Response.json(
        { id, result: { protocolVersion: "2025-06-18" } },
        { headers: { "mcp-session-id": "fixture" } },
      );
    expect(new Headers(init?.headers).get("mcp-session-id")).toBe("fixture");
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    if (method === "tools/list")
      return Response.json({
        id,
        result: {
          tools: [
            { name: "send_message", inputSchema: { properties: { channel_id: {}, message: {} } } },
          ],
        },
      });
    if (fail) return new Response(null, { status: 404 });
    return Response.json({
      id,
      result: { structuredContent: { channel_id: "DTEST", message_ts: root } },
    });
  };
  const send = createSlackMcpSender(() => 0);
  const beforeWrite = vi.fn(async () => {});
  const input = { token: own.token, channel: own.channel, text: "test", request, beforeWrite };
  await expect(send(input)).resolves.toBe(root);
  await expect(send(input)).resolves.toBe(root);
  fail = true;
  await expect(send(input)).rejects.toThrow("mcp_http_404");
  expect(calls).toEqual([
    "initialize",
    "notifications/initialized",
    "tools/list",
    "tools/call",
    "tools/call",
    "tools/call",
  ]);
  expect(beforeWrite).toHaveBeenCalledTimes(3);
});

it("discovers the Slack root after a first-message attachment and uses it for the next send", async () => {
  const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-first-file-"));
  const id = "FFIRST123";
  // @effect-diagnostics-next-line globalDate:off - Share receipt follows the journal wall clock.
  const sharedRoot = `${Math.floor(Date.now() / 1000)}.000001`;
  let reveal = false;
  let uploads = 0;
  let completions = 0;
  const request: typeof fetch = async (url, init) => {
    const path = String(url);
    const fields = new URLSearchParams(String(init?.body));
    if (path.endsWith("/files.getUploadURLExternal")) {
      return Response.json({
        ok: true,
        file_id: id,
        upload_url: "https://files.slack.com/upload/v1/first",
      });
    }
    if (path === "https://files.slack.com/upload/v1/first") {
      uploads++;
      return new Response(null, { status: 200 });
    }
    if (path.endsWith("/files.completeUploadExternal")) {
      completions++;
      expect(fields.get("channel_id")).toBe(own.channel);
      expect(fields.has("thread_ts")).toBe(false);
      return Response.json({ ok: true, files: [{ id }] });
    }
    if (path.endsWith("/files.info")) {
      const shares = reveal ? { private: { [own.channel]: [{ ts: sharedRoot }] } } : {};
      return Response.json({ ok: true, file: { id, user: own.owner, shares } });
    }
    if (path.endsWith("/conversations.history")) return Response.json({ ok: true, messages: [] });
    if (path.endsWith("/conversations.replies")) {
      expect(fields.get("ts")).toBe(sharedRoot);
      return Response.json({ ok: true, messages: [] });
    }
    if (path.endsWith("/users.info")) return Response.json({ ok: false });
    return mockSlack()(url, init);
  };
  const send = vi.fn<typeof slackMcpSend>(async ({ root, beforeWrite }) => {
    expect(root).toBe(sharedRoot);
    await beforeWrite();
    return sharedRoot;
  });
  try {
    const service = makeSlackDotService({
      config: { ...own, canUploadFile: true },
      stateDir,
      request,
      send,
    });
    const first = { ...say("first-file-request", ""), file: { name: "first.png", base64: "AQ==" } };
    expect((await service.dispatch(own.subject, first)).status).toBe("uncertain");
    expect((await service.dispatch(own.subject, first)).status).toBe("uncertain");
    expect(send).not.toHaveBeenCalled();
    reveal = true;
    const observed = await service.dispatch(own.subject, { action: "read", threadId });
    expect(observed.messages).toEqual([
      expect.objectContaining({
        id: first.requestId,
        status: "accepted",
        outgoingFile: { id, name: "first.png" },
      }),
    ]);
    expect((await service.dispatch(own.subject, say("after-file-request"))).status).toBe("ready");
    expect(send).toHaveBeenCalledOnce();
    expect(uploads).toBe(1);
    expect(completions).toBe(1);
  } finally {
    await rm(stateDir, { recursive: true, force: true });
  }
});

it("previews only the accepted owned outbound image, after a host restart", async () => {
  const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-own-image-"));
  const uploadId = "FNEWIMAGE123";
  const bytes = Buffer.from("89504e470d0a1a0a", "hex");
  const fullBytes = Buffer.alloc(SLACK_DOT_MAX_FILE_BYTES);
  bytes.copy(fullBytes);
  let owner = own.owner;
  let confirmed = false;
  const downloads: string[] = [];
  const request: typeof fetch = async (url, init) => {
    const path = String(url);
    if (path.endsWith("/files.getUploadURLExternal"))
      return Response.json({
        ok: true,
        file_id: uploadId,
        upload_url: "https://files.slack.com/new-upload",
      });
    if (path === "https://files.slack.com/new-upload") return new Response(null, { status: 200 });
    if (path.endsWith("/files.completeUploadExternal")) {
      if (!confirmed) throw new Error("unknown delivery");
      return Response.json({ ok: true, files: [{ id: uploadId }] });
    }
    if (path.endsWith("/files.info")) {
      // @effect-diagnostics-next-line globalDate:off - Test receipt uses the journal clock.
      const receiptSeconds = Math.floor(Date.now() / 1000);
      return Response.json({
        ok: true,
        file: {
          id: uploadId,
          user: owner,
          mimetype: "image/png",
          size: fullBytes.length,
          thumb_160: "https://files.slack.com/new-small.png",
          url_private: "https://files.slack.com/new-full.png",
          ...(confirmed
            ? {
                shares: {
                  private: {
                    [own.channel]: [{ ts: `${receiptSeconds}.000001`, thread_ts: root }],
                  },
                },
              }
            : {}),
        },
      });
    }
    if (
      path === "https://files.slack.com/new-small.png" ||
      path === "https://files.slack.com/new-full.png"
    ) {
      downloads.push(path);
      return new Response(path.endsWith("full.png") ? fullBytes : bytes, {
        headers: { "content-type": "image/png" },
      });
    }
    return mockSlack()(url, init);
  };
  const make = () =>
    makeSlackDotService({
      config: { ...own, canUploadFile: true },
      stateDir,
      request,
      send: async ({ beforeWrite }) => {
        await beforeWrite();
        return root;
      },
    });
  try {
    const service = make();
    await service.dispatch(own.subject, say("outbound-image-root"));
    const issued = await service.dispatch(own.subject, {
      ...say("outbound-image-send", ""),
      file: { name: "pasted.png", base64: bytes.toString("base64") },
    });
    expect(issued.status).toBe("uncertain");
    expect(issued.messages.at(-1)?.images).toBeUndefined();
    const open = (
      fileId = uploadId,
      size: "thumbnail" | "large" = "thumbnail",
      target = threadId,
    ) => make().dispatch(own.subject, { action: "attachment", fileId, size, threadId: target });
    expect((await open()).status).toBe("denied");
    confirmed = true;
    const reopened = await make().dispatch(own.subject, { action: "read", threadId });
    expect(reopened.messages.at(-1)).toMatchObject({
      status: "accepted",
      images: [{ id: uploadId, name: "pasted.png" }],
    });
    expect((await open("FNOTOWNED123")).status).toBe("denied");
    expect((await open(uploadId, "thumbnail", "different-thread")).status).toBe("denied");
    owner = "UOTHER";
    expect((await open()).status).toBe("unavailable");
    expect(downloads).toEqual([]);
    owner = own.owner;
    expect((await open()).imageData).toBe("data:image/png;base64,iVBORw0KGgo=");
    const large = (await open(uploadId, "large")).imageData;
    expect(Buffer.from(large?.split(",")[1] ?? "", "base64")).toEqual(fullBytes);
    expect(downloads).toEqual([
      "https://files.slack.com/new-small.png",
      "https://files.slack.com/new-full.png",
    ]);
  } finally {
    await rm(stateDir, { recursive: true, force: true });
  }
});

describe("imported Slack topics", () => {
  it("verifies reply permalinks and isolates both sides, uploads, and receipts by root", async () => {
    const stateDir = await mkdtemp(join(tmpdir(), "lynx-slack-topics-"));
    const other = "1796740084.000002";
    const rootReply = "1796740087.000001";
    const userOnSlack = "1796740088.000001";
    const sent = "1796740100.000001";
    const reads: string[] = [];
    const sentRoots: (string | undefined)[] = [];
    let remoteSend = false;
    const url = (clicked: string, parent = root) =>
      `https://app.slack.com/archives/${own.channel}/p${clicked.replace(".", "")}?thread_ts=${parent}&cid=${own.channel}`;
    const request: typeof fetch = async (resource, init) => {
      expect(String(resource)).toMatch(/^https:\/\/slack\.com\/api\//);
      const method = String(resource).split("/").at(-1);
      if (method === "auth.test")
        return Response.json({ ok: true, team_id: own.team, user_id: own.owner });
      if (method === "conversations.info")
        return Response.json({
          ok: true,
          channel: { id: own.channel, is_im: true, user: own.dot },
        });
      if (method === "users.info") return Response.json({ ok: false });
      expect(method).toBe("conversations.replies");
      const fields = new URLSearchParams(String(init?.body));
      expect(fields.get("channel")).toBe(own.channel);
      const ts = fields.get("ts")!;
      reads.push(ts);
      return Response.json({
        ok: true,
        messages: [
          { user: own.owner, ts, text: ts === root ? "First topic" : "Second topic" },
          ...(ts === root
            ? [
                { user: own.dot, ts: rootReply, thread_ts: root, text: "reply A" },
                {
                  user: own.owner,
                  ts: userOnSlack,
                  thread_ts: root,
                  text: "Slack-native owner message",
                },
                { user: own.dot, ts: "1796740089.000001", thread_ts: other, text: "wrong root" },
                {
                  user: "UOTHER",
                  ts: "1796740092.000001",
                  thread_ts: root,
                  text: "wrong identity",
                },
              ]
            : [{ user: own.dot, ts: "1796740093.000001", thread_ts: other, text: "reply B" }]),
          ...(remoteSend && ts === root
            ? [{ user: own.owner, ts: sent, thread_ts: root, text: "sent A" }]
            : []),
        ],
      });
    };
    const send: typeof slackMcpSend = async (opts) => {
      sentRoots.push(opts.root);
      await opts.beforeWrite();
      remoteSend = true;
      return sent;
    };
    try {
      const svc = makeSlackDotService({ config: own, stateDir, request, send });
      const dispatch = (input: Parameters<typeof svc.dispatch>[1]) =>
        svc.dispatch(own.subject, input);
      expect(
        (
          await dispatch({
            action: "preview-topic",
            link: url(rootReply).replace("DTEST", "DOTHER"),
          })
        ).status,
      ).toBe("invalid");
      expect(
        (await dispatch({ action: "preview-topic", link: url(rootReply, other) })).status,
      ).toBe("invalid");
      const preview = await dispatch({ action: "preview-topic", link: url(rootReply) });
      expect(preview.messages.map((m) => [m.role, m.text])).toEqual([
        ["user", "First topic"],
        ["bot", "reply A"],
        ["user", "Slack-native owner message"],
      ]);
      expect((await dispatch({ action: "list" })).threads).toEqual([]);
      const first = (await dispatch({ action: "import-topic", link: url(rootReply) }))
        .importedThreadId!;
      const same = await dispatch({ action: "import-topic", link: url(userOnSlack) });
      expect(same.importedThreadId).toBe(first);
      expect(same.threads).toHaveLength(1);
      const second = (await dispatch({ action: "import-topic", link: url(other, other) }))
        .importedThreadId!;
      expect(first).not.toBe(second);
      const write = await dispatch({
        action: "send",
        threadId: first,
        text: "sent A",
        requestId: "test-request-A-9000",
      });
      expect(write.status).toBe("ready");
      expect(sentRoots).toEqual([root]);
      const a = await dispatch({
        action: "read",
        threadId: first,
        seenReplyAt: Number(rootReply) * 1000,
      });
      expect(a.messages.filter((m) => m.text === "sent A")).toHaveLength(1);
      expect(a.threads.find((t) => t.id === first)?.unread).not.toBe(true);
      const b = await dispatch({ action: "read", threadId: second });
      expect(b.messages.map((m) => m.text)).toEqual(["Second topic", "reply B"]);
      expect(b.threads.find((t) => t.id === second)?.unread).toBe(true);
      expect(reads).toContain(root);
      expect(reads).toContain(other);
    } finally {
      await rm(stateDir, { recursive: true, force: true });
    }
  });
});

it("does not report the owner's root as a new reply when a background probe is empty", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lynx-slack-no-bot-reply-"));
  try {
    let probeCount = 0;
    const request: typeof fetch = async (url, init) => {
      if (String(url).endsWith("/conversations.replies")) {
        probeCount++;
        return Response.json({
          ok: true,
          messages: [{ user: own.owner, ts: root, text: "my message" }],
        });
      }
      return mockSlack()(url, init);
    };
    const send: typeof slackMcpSend = async ({ beforeWrite }) => {
      await beforeWrite();
      return root;
    };
    const service = makeSlackDotService({ config: own, stateDir: dir, request, send });
    await service.dispatch(own.subject, say("notify-root-only-1"));
    const input = { action: "list", previewReplies: true } as const;
    await service.dispatch(own.subject, input);
    await vi.waitFor(() => expect(probeCount).toBe(1));
    const snapshot = await service.dispatch(own.subject, input);
    expect(snapshot.latestReplyAt).toBe(0);
    expect(snapshot.threads[0]).toMatchObject({ latestReplyAt: 0 });
    expect(snapshot.threads[0]?.unread).not.toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("Slack topic discovery and creation", () => {
  it("discovers only unimported root threads in the configured DM and verifies them on import", async () => {
    const dir = await mkdtemp(join(tmpdir(), "lynx-slack-discovery-"));
    const older = "1796740083.000001";
    const messages = [
      { user: own.owner, ts: root, reply_count: 2, text: "Release review" },
      {
        user: own.owner,
        ts: "1796740084.000004",
        thread_ts: root,
        reply_count: 1,
        text: "not a root",
      },
      { user: "UOTHER", ts: "1796740084.000005", reply_count: 1, text: "wrong author" },
      { user: own.dot, ts: "1796740084.000006", reply_count: 0, text: "not a thread" },
    ];
    const request: typeof fetch = async (url, init) => {
      const method = String(url).split("/").at(-1);
      if (method === "conversations.history") {
        const fields = new URLSearchParams(String(init?.body));
        expect(fields.get("channel")).toBe(own.channel);
        if (fields.has("cursor")) {
          expect(fields.get("cursor")).toBe("next-page==");
          return Response.json({
            ok: true,
            messages: [{ user: own.dot, ts: older, reply_count: 1, text: "Older topic" }],
          });
        }
        return Response.json({
          ok: true,
          messages,
          response_metadata: { next_cursor: "next-page==" },
        });
      }
      return mockSlack()(url, init);
    };
    try {
      const svc = makeSlackDotService({ config: own, stateDir: dir, request });
      const command = (input: Parameters<typeof svc.dispatch>[1]) =>
        svc.dispatch(own.subject, input);
      const first = await command({ action: "discover-topics" });
      expect(first.importCandidates?.map((c) => c.title)).toEqual(["Release review"]);
      expect(first.importNextCursor).toBe("next-page==");
      const more = await command({ action: "discover-topics", cursor: first.importNextCursor! });
      expect(more.importCandidates?.map((c) => c.title)).toEqual(["Older topic"]);
      expect(
        (await command({ action: "discover-topics", cursor: "https://wrong.invalid" })).status,
      ).toBe("invalid");
      const link = first.importCandidates![0]!.link;
      expect(
        (await command({ action: "preview-topic", link })).messages.map((m) => m.role),
      ).toContain("bot");
      const imported = await command({ action: "import-topic", link });
      expect(imported.importedThreadId).toBe(first.importCandidates![0]!.id);
      expect((await command({ action: "discover-topics" })).importCandidates).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("creates one new root, preserves the distinct title, routes later replies, and never reissues an uncertain root", async () => {
    const dir = await mkdtemp(join(tmpdir(), "lynx-slack-create-topic-"));
    let fail = false;
    const sends: (string | undefined)[] = [];
    const send: typeof slackMcpSend = async ({ root: target, beforeWrite }) => {
      await beforeWrite();
      sends.push(target);
      if (fail) throw new Error("lost receipt");
      return target ? "1796740100.000001" : root;
    };
    try {
      const start = () =>
        makeSlackDotService({ config: own, stateDir: dir, request: mockSlack(), send });
      let svc = start();
      const command = (input: Parameters<typeof svc.dispatch>[1]) =>
        svc.dispatch(own.subject, input);
      const draftScope = (await command({ action: "list" })).draftScope!;
      const create = {
        action: "create-topic",
        draftScope,
        requestId: "create-topic-id-1234",
        title: "Topic title",
        text: "First message to Dot",
      } as const;
      expect((await command({ ...create, draftScope: "another-grant" })).status).toBe("invalid");
      const opened = await command(create);
      expect(opened.status).toBe("ready");
      expect(opened.createdThreadId).toBeTruthy();
      expect(opened.threads.find((t) => t.id === opened.createdThreadId)?.title).toBe(create.title);
      expect(opened.messages[0]?.text).toBe(create.text);
      expect(
        (await command({ action: "read", threadId: opened.createdThreadId! })).messages.map(
          (m) => m.text,
        ),
      ).toContain("first reply");
      svc = start();
      expect((await command(create)).createdThreadId).toBe(opened.createdThreadId);
      expect(
        (await command({ ...say("follow-topic-id-123"), threadId: opened.createdThreadId! }))
          .status,
      ).toBe("ready");
      expect(sends).toEqual([undefined, root]);
      fail = true;
      const lost = { ...create, requestId: "lost-create-id-5678" };
      expect((await command(lost)).status).toBe("uncertain");
      svc = start();
      expect((await command(lost)).status).toBe("uncertain");
      expect((await command({ ...lost, requestId: "another-local-request-1" })).status).toBe(
        "uncertain",
      );
      expect(sends).toEqual([undefined, root, undefined]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

it("recovers a root with a lost receipt through discovery without showing a phantom topic or resending", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lynx-slack-lost-topic-receipt-"));
  let rootWrites = 0;
  let dotReplied = false;
  const firstMessage = "Question posted before the receipt was lost";
  const request: typeof fetch = async (url, init) => {
    const method = String(url).split("/").at(-1);
    if (method === "conversations.history") {
      expect(new URLSearchParams(String(init?.body)).get("channel")).toBe(own.channel);
      return Response.json({
        ok: true,
        messages: rootWrites
          ? [
              {
                user: own.owner,
                ts: root,
                text: firstMessage,
                reply_count: dotReplied ? 1 : 0,
              },
            ]
          : [],
      });
    }
    if (method === "conversations.replies") {
      expect(new URLSearchParams(String(init?.body)).get("ts")).toBe(root);
      return Response.json({
        ok: true,
        messages: [
          { user: own.owner, ts: root, text: firstMessage },
          ...(dotReplied
            ? [
                {
                  user: own.dot,
                  ts: "1796740087.000001",
                  thread_ts: root,
                  text: "Here is your reply",
                },
              ]
            : []),
        ],
      });
    }
    return mockSlack()(url, init);
  };
  const send: typeof slackMcpSend = async ({ root: target, beforeWrite }) => {
    expect(target).toBeUndefined();
    await beforeWrite();
    rootWrites++;
    throw new Error("The Slack root exists but the receipt did not reach the host");
  };
  try {
    const open = () => makeSlackDotService({ config: own, stateDir: dir, request, send });
    let svc = open();
    const command = (input: Parameters<typeof svc.dispatch>[1]) => svc.dispatch(own.subject, input);
    const draftScope = (await command({ action: "list" })).draftScope!;
    const create = {
      action: "create-topic",
      draftScope,
      requestId: "topic-restart-id-01",
      title: "My local topic name",
      text: firstMessage,
    } as const;
    const lost = await command(create);
    expect(lost.status).toBe("uncertain");
    expect(lost.threads).toHaveLength(0);
    expect(lost.createdThreadId).toBeUndefined();
    svc = open();
    expect((await command({ action: "list" })).threads).toHaveLength(0);
    expect((await command({ action: "discover-topics" })).importCandidates).toEqual([]);
    dotReplied = true;
    const discovered = await command({ action: "discover-topics" });
    expect(discovered.importCandidates?.[0]?.title).toBe(firstMessage);
    const link = discovered.importCandidates![0]!.link;
    expect((await command({ action: "preview-topic", link })).messages.map((m) => m.text)).toEqual([
      firstMessage,
      "Here is your reply",
    ]);
    const imported = await command({ action: "import-topic", link });
    expect(imported.threads.map((t) => t.id)).toEqual([imported.importedThreadId]);
    expect((await command({ ...create, requestId: "topic-restart-id-02" })).status).toBe(
      "uncertain",
    );
    expect(rootWrites).toBe(1);
    expect((await command({ action: "list" })).threads.map((t) => t.id)).toEqual([
      imported.importedThreadId,
    ]);
    expect((await command({ action: "discover-topics" })).importCandidates).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
