import type { SlackDotResult } from "@lynxus-pro/contracts";

export interface BotLocalNotice {
  readonly kind: "slack-dot-reply";
  readonly environmentId: string;
  readonly topicId: string;
}

/** Baseline each known topic separately; two pairings for one grant aren't two replies. */
export function createBotLocalNoticeTracker() {
  // Bound this app-lifetime cache even if a user repeatedly pairs new environments.
  const cursors = new Map<string, number>();
  return (environmentId: string, result: SlackDotResult): BotLocalNotice[] => {
    if (result.status !== "ready" || !result.draftScope) return [];
    const scope = result.draftScope;
    const notices: BotLocalNotice[] = [];
    const topics = result.threads.map((topic) => ({
      id: topic.id,
      at: topic.latestReplyAt,
      unread: topic.unread === true,
    }));
    const fixed = result.fixedThreadId;
    if (fixed && result.supportsTopics !== true) {
      topics.push({ id: fixed, at: result.latestReplyAt ?? 0, unread: true });
    } else if (fixed && !topics.some((topic) => topic.id === fixed)) {
      // The default topic may not have been written yet on a newly authorized host.
      topics.push({ id: fixed, at: 0, unread: false });
    } else if (
      fixed &&
      topics.length === 1 &&
      topics[0]?.id === fixed &&
      topics[0].at === undefined &&
      result.latestReplyAt !== undefined
    ) {
      // Early multi-topic hosts expose only an aggregate cursor. It is safe for
      // the fixed topic only when there can be no other source.
      topics[0] = { id: fixed, at: result.latestReplyAt, unread: true };
    }
    for (const { id, at, unread } of topics) {
      // Old hosts without per-topic metadata must not seed a fake zero on every topic.
      if (typeof at !== "number" || !Number.isFinite(at) || at < 0) continue;
      const key = JSON.stringify([scope, id]);
      const last = cursors.get(key);
      if (last !== undefined && at <= last) continue;
      cursors.delete(key);
      cursors.set(key, at);
      if (cursors.size > 1_000) cursors.delete(cursors.keys().next().value!);
      if (last !== undefined && unread)
        notices.push({ kind: "slack-dot-reply", environmentId, topicId: id });
    }
    return notices;
  };
}
