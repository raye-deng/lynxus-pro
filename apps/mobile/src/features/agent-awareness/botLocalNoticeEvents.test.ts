import type { SlackDotResult } from "@lynxus-pro/contracts";
import { expect, it } from "vite-plus/test";
import { createBotLocalNoticeTracker } from "./botLocalNoticeEvents";

const ready = (
  threads: SlackDotResult["threads"],
  extras?: Partial<SlackDotResult>,
): SlackDotResult => ({
  status: "ready",
  draftScope: "grant",
  supportsTopics: true,
  messages: [],
  threads,
  ...extras,
});
const topic = (id: string, at: number, unread = true) => ({
  id,
  title: "Not for the lock screen",
  latestReplyAt: at,
  unread,
  updatedAt: at,
});

it("seeds history and notifies independently even when another topic has a newer reply", () => {
  const observe = createBotLocalNoticeTracker();
  expect(observe("mac", ready([topic("topic-123456", 900), topic("topic-999999", 20)]))).toEqual(
    [],
  );
  expect(observe("mac", ready([topic("topic-123456", 900), topic("topic-999999", 25)]))).toEqual([
    { kind: "slack-dot-reply", environmentId: "mac", topicId: "topic-999999" },
  ]);
  expect(observe("mirrored", ready([topic("topic-999999", 25)]))).toEqual([]);
  expect(
    observe("mac", ready([topic("topic-123456", 950, false), topic("imported-topic", 500)])),
  ).toEqual([]);
  expect(observe("mac", ready([topic("topic-123456", 930)]))).toEqual([]);
  expect(observe("mac", ready([topic("topic-999999", 1200)], { draftScope: "new-grant" }))).toEqual(
    [],
  );
});
it("detects the first reply in a previously empty topic but does not guess across old multi-topic hosts", () => {
  const observe = createBotLocalNoticeTracker();
  const fixedThreadId = "fixed-topic-000";
  expect(observe("mac", ready([], { fixedThreadId }))).toEqual([]);
  expect(observe("mac", ready([topic(fixedThreadId, 12)], { fixedThreadId }))).toHaveLength(1);
  const snapshot = ready(
    [
      { id: fixedThreadId, title: "Fixed", updatedAt: 10 },
      { id: "imported-topic", title: "Imported", updatedAt: 30 },
    ],
    { latestReplyAt: 10000, fixedThreadId },
  );
  expect(observe("mac", snapshot)).toEqual([]);
  expect(observe("mac", { ...snapshot, latestReplyAt: 11000 })).toEqual([]);
});
it("supports a fixed-thread legacy host without treating reconnect as a new message", () => {
  const observe = createBotLocalNoticeTracker();
  const snapshot = (latestReplyAt: number): SlackDotResult => ({
    status: "ready",
    draftScope: "grant",
    messages: [],
    threads: [],
    fixedThreadId: "fixed-topic-000",
    latestReplyAt,
  });
  expect(observe("mac", snapshot(30))).toEqual([]);
  expect(observe("mac", { ...snapshot(30), status: "disconnected" })).toEqual([]);
  expect(observe("mac", snapshot(30))).toEqual([]);
  expect(observe("mac", snapshot(40))).toEqual([
    { kind: "slack-dot-reply", environmentId: "mac", topicId: "fixed-topic-000" },
  ]);
});
