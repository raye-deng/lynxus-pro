import { expect, it, vi } from "vite-plus/test";
import type { SlackDotInput, SlackDotResult } from "@lynxus-pro/contracts";
import { createSlackDotWorkspace } from "./slackDotWorkspace.ts";

const ready = (): SlackDotResult => ({
  status: "ready",
  fixedThreadId: "fixed",
  threads: [],
  messages: [],
  canUploadFile: true,
});

it.each([false, true])(
  "keeps a loaded Bot thread on brief refresh failure (messages: %s)",
  async (hasMessages) => {
    const original: SlackDotResult = {
      ...ready(),
      messages: hasMessages
        ? [{ id: "existing", text: "hello", role: "bot", status: "reply", at: 1 }]
        : [],
    };
    let response: SlackDotResult | Error = original;
    const bot = createSlackDotWorkspace(() => "key", undefined, false, {
      retainHistoryOnRefreshFailure: true,
    });
    const stop = bot.start(async (input: SlackDotInput) => {
      if (input.action === "list") return ready();
      if (response instanceof Error) throw response;
      return response;
    });
    using _stop = { [Symbol.dispose]: stop };
    await vi.waitFor(() => expect(bot.getSnapshot().status).toBe("ready"));
    bot.choose("fixed");
    await vi.waitFor(() => expect(bot.getSnapshot().historyLoaded).toBe(true));
    bot.setDraft("keep this draft");
    const loaded = bot.getSnapshot();

    response = new Error("offline");
    await bot.refresh();
    expect(bot.getSnapshot()).toBe(loaded);

    response = { status: "unavailable", threads: [], messages: [] };
    await bot.refresh();
    expect(bot.getSnapshot()).toMatchObject({
      status: "unavailable",
      historyLoaded: true,
      result: original,
      draft: "keep this draft",
      canSend: false,
      canSendFile: false,
    });

    response = original;
    await bot.refresh();
    expect(bot.getSnapshot()).toMatchObject({ status: "ready", canSend: true, canSendFile: true });
    response = { status: "denied", threads: [], messages: [] };
    await bot.refresh();
    expect(bot.getSnapshot()).toMatchObject({
      status: "denied",
      historyLoaded: false,
      result: response,
      canSend: false,
    });
  },
);

it("unlocks a confirmed upload by request ID and keeps a draft written while waiting", async () => {
  let accepted = false;
  let writes = 0;
  let sent: SlackDotResult["messages"][number] | undefined;
  const bot = createSlackDotWorkspace(() => "attachment-request");
  const stop = bot.start(async (input) => {
    if (input.action === "send") {
      writes++;
      sent = { id: input.requestId, text: input.text, role: "user", at: 1, status: "uncertain" };
      return { ...ready(), status: "uncertain", messages: [sent] };
    }
    return {
      ...ready(),
      messages:
        input.action === "read" && sent
          ? [{ ...sent, status: accepted ? "accepted" : "uncertain" }]
          : [],
    };
  });
  using _stop = { [Symbol.dispose]: stop };
  await vi.waitFor(() => expect(bot.getSnapshot().status).toBe("ready"));
  bot.choose("fixed");
  await vi.waitFor(() => expect(bot.getSnapshot().historyLoaded).toBe(true));
  bot.setDraft("first attachment");
  expect(await bot.send({ name: "sample.jpg", base64: "AQ==" }, ":fixed")).toBe(true);
  expect(bot.getSnapshot()).toMatchObject({ status: "uncertain", canSendFile: false });
  bot.setDraft("a different draft");
  await vi.waitFor(() => expect(bot.getSnapshot().result.messages[0]?.status).toBe("uncertain"));
  accepted = true;
  await vi.waitFor(async () => {
    await bot.refresh();
    expect(bot.getSnapshot()).toMatchObject({
      status: "ready",
      canSendFile: true,
      draft: "a different draft",
    });
  });
  expect(writes).toBe(1);
});

it("keeps a new attachment and draft if the server only reports another pending request", async () => {
  const bot = createSlackDotWorkspace(() => "this-request");
  const other = {
    id: "other",
    text: "unrelated",
    role: "user",
    at: 1,
    status: "uncertain",
  } as const;
  const stop = bot.start(async (input) =>
    input.action === "send" ? { ...ready(), status: "uncertain", messages: [other] } : ready(),
  );
  using _stop = { [Symbol.dispose]: stop };
  await vi.waitFor(() => expect(bot.getSnapshot().status).toBe("ready"));
  bot.choose("fixed");
  await vi.waitFor(() => expect(bot.getSnapshot().historyLoaded).toBe(true));
  bot.setDraft("new caption");
  expect(await bot.send({ name: "sample.jpg", base64: "AQ==" }, ":fixed")).toBe(false);
  expect(bot.getSnapshot().draft).toBe("new caption");
});
