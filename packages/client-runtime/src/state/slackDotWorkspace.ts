// @effect-diagnostics globalTimers:off - A focused React surface owns and clears this polling interval.
import type { SlackDotInput, SlackDotOutgoingFile, SlackDotResult } from "@lynxus-pro/contracts";

export type SlackDotRequest = (input: SlackDotInput) => Promise<SlackDotResult>;
const empty: SlackDotResult = { status: "unconfigured", threads: [], messages: [] };
export interface SlackDotDraftStorage {
  read(key: string): string | undefined;
  write(key: string, value: string): void;
}
export function createSlackDotWorkspace(
  newKey: () => string,
  storage?: SlackDotDraftStorage,
  previewReplies = false,
  options?: { readonly retainHistoryOnRefreshFailure?: boolean },
) {
  let scope: string | undefined;
  let current: string | null = null;
  let result: SlackDotResult | null = null;
  let notice: SlackDotResult["status"] | null = null;
  let busy = false;
  let pending:
    | {
        threadId: string;
        message: {
          id: string;
          role: "user";
          text: string;
          at: number;
          status: "sending";
          images?: never;
          outgoingFile?: { id: string; name: string };
        };
      }
    | undefined;
  let activeRead: symbol | undefined;
  let loadedThread: string | null = null;
  let failedReads = 0;
  let refreshFailure: "disconnected" | "unavailable" | null = null;
  let ticket = 0;
  let request: SlackDotRequest | undefined;
  const drafts = new Map<string, string>();
  const seenReplies = new Map<string, number>();
  const topicCreations = new Map<string, Promise<SlackDotResult>>();
  const ambiguous = new Map<string, { requestId: string; keepDraft?: boolean }>();
  const listeners = new Set<() => void>();
  function draftKey(id: string) {
    return scope ? `external-bot-${scope}-${id}` : null;
  }
  function writeDraft(id: string, value: string) {
    drafts.set(id, value);
    const key = draftKey(id);
    if (key) storage?.write(key, value);
  }
  function applyScope(next: SlackDotResult) {
    if (next.status !== "ready" || !next.draftScope || next.draftScope === scope) return;
    scope = next.draftScope;
    drafts.clear();
    seenReplies.clear();
    topicCreations.clear();
    ambiguous.clear();
  }
  const state = () => {
    const key = current ? draftKey(current) : null;
    const draft = current
      ? (drafts.get(current) ?? (key ? storage?.read(key) : undefined) ?? "")
      : "";
    const status =
      current &&
      (ambiguous.has(current) || result?.messages.some((message) => message.status === "uncertain"))
        ? "uncertain"
        : (notice ?? refreshFailure ?? result?.status ?? "unconfigured");
    const canSubmit = Boolean(
      current &&
      result?.status === "ready" &&
      status !== "uncertain" &&
      refreshFailure === null &&
      !result.messages.some((item) => item.status === "uncertain") &&
      !busy,
    );
    return {
      current,
      result: result ?? empty,
      draft,
      status,
      busy,
      pendingMessage: pending?.threadId === current ? pending?.message : undefined,
      refreshFailure,
      historyLoaded: current !== null && loadedThread === current,
      initialLoading: result === null && notice === null,
      loadingMessages:
        current !== null &&
        loadedThread !== current &&
        notice === null &&
        result?.status === "ready",
      canSend: canSubmit && !!draft.trim(),
      canSendFile: canSubmit && result?.canUploadFile === true,
    };
  };
  let snapshot = state();
  const publish = () => {
    snapshot = state();
    for (const notify of listeners) notify();
  };
  function resetReadFailures() {
    failedReads = 0;
    refreshFailure = null;
  }
  function keepHistoryAfterReadFailure(id: string | null, status: "disconnected" | "unavailable") {
    if (
      !options?.retainHistoryOnRefreshFailure ||
      id === null ||
      loadedThread !== id ||
      result?.status !== "ready"
    )
      return false;
    // One failed background refresh is not enough to interrupt a loaded conversation.
    if (++failedReads >= 2 && refreshFailure !== status) {
      refreshFailure = status;
      publish();
    }
    return true;
  }
  async function refresh() {
    const read = request;
    if (!read || busy || activeRead) return;
    const operation = Symbol();
    activeRead = operation;
    const version = ++ticket;
    const id = current;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const next = await Promise.race([
        read(
          id
            ? {
                action: "read",
                threadId: id,
                ...(result?.supportsTopics === true && seenReplies.has(id)
                  ? { seenReplyAt: seenReplies.get(id)! }
                  : {}),
              }
            : previewReplies
              ? { action: "list", previewReplies: true }
              : { action: "list" },
        ),
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error("bot_read_timed_out")), 18_000);
        }),
      ]);
      if (version === ticket && current === id) {
        if (
          (next.status === "disconnected" || next.status === "unavailable") &&
          keepHistoryAfterReadFailure(id, next.status)
        )
          return;
        resetReadFailures();
        const oldScope = scope;
        applyScope(next);
        if (id && oldScope && scope !== oldScope && next.supportsTopics) {
          // A newer authorization can have an unrelated thread with the same label.
          result = { ...next, messages: [] };
          choose(null);
          return;
        }
        result = next;
        loadedThread = next.status === "ready" ? id : null;
        reconcile(id, next);
        if (
          id === null &&
          !previewReplies &&
          next.supportsTopics &&
          next.status === "ready" &&
          scope
        ) {
          const lastTopic = storage?.read(`external-bot-topic-${scope}`);
          if (
            lastTopic &&
            (lastTopic === next.fixedThreadId ||
              next.threads.some((thread) => thread.id === lastTopic))
          ) {
            choose(lastTopic);
            return;
          }
        }
        // Once the server answers, its status supersedes a prior transport failure.
        if (notice === "disconnected") notice = null;
        publish();
      }
    } catch {
      if (version === ticket && current === id) {
        if (keepHistoryAfterReadFailure(id, "disconnected")) return;
        notice = "disconnected";
        publish();
      }
    } finally {
      clearTimeout(timeout);
      if (activeRead === operation) {
        activeRead = undefined;
        if (current !== id || version !== ticket) void refresh();
      }
    }
  }
  function reconcile(id: string | null, next: SlackDotResult) {
    const pendingReceipt = id ? ambiguous.get(id) : undefined;
    if (!id || !pendingReceipt) return;
    const confirmed = next.messages.find(
      (message) => message.id === pendingReceipt.requestId && message.status === "accepted",
    );
    if (!confirmed) return;
    ambiguous.delete(id);
    if (!pendingReceipt.keepDraft) writeDraft(id, "");
  }
  function choose(id: string | null) {
    if (id === current) return;
    current = id;
    if (id && scope && result?.supportsTopics) storage?.write(`external-bot-topic-${scope}`, id);
    loadedThread = null;
    resetReadFailures();
    ticket++;
    if (result) result = { ...result, messages: [] };
    notice = null;
    publish();
    void refresh();
  }
  function keepUncertainDraft(id: string, requestId: string, text: string) {
    drafts.set(id, text);
    const key = draftKey(id);
    if (key) storage?.write(key, "");
    ambiguous.set(id, { requestId });
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(next: SlackDotRequest) {
      activeRead = undefined;
      request = next;
      ticket++;
      void refresh();
      const timer = setInterval(
        () => {
          void refresh();
        },
        previewReplies ? 12_000 : 5500,
      );
      return () => {
        clearInterval(timer);
        if (request === next) {
          request = undefined;
          activeRead = undefined;
          ticket++;
        }
      };
    },
    choose,
    refresh,
    async authorize(input: Extract<SlackDotInput, { action: "authorize" }>) {
      if (!request || busy) throw new Error("bot_unavailable");
      const response = await request(input);
      if (!response.authorizationUrl) throw new Error("authorization_unavailable");
      const { authorizationUrl, ...view } = response;
      result = view;
      publish();
      return authorizationUrl;
    },
    markTopicSeen() {
      if (
        !current ||
        loadedThread !== current ||
        result?.status !== "ready" ||
        !result.supportsTopics
      )
        return;
      const id = current;
      const prior = seenReplies.get(id) ?? 0;
      const latest = result.messages.reduce(
        (at, message) => (message.role === "bot" ? Math.max(message.at, at) : at),
        prior,
      );
      if (latest <= prior) return;
      seenReplies.set(id, latest);
      if (result.threads.some((topic) => topic.id === id && topic.unread)) {
        result = {
          ...result,
          threads: result.threads.map((topic) =>
            topic.id === id ? { ...topic, unread: false } : topic,
          ),
        };
        publish();
      }
    },
    async discoverTopics(cursor?: string): Promise<SlackDotResult> {
      const submit = request;
      const oldScope = scope;
      if (!submit || !oldScope || result?.supportsTopicDiscovery !== true)
        return { ...empty, status: "unavailable" };
      const next = await submit({ action: "discover-topics", ...(cursor ? { cursor } : {}) });
      if (
        request !== submit ||
        scope !== oldScope ||
        (next.status === "ready" && next.draftScope !== oldScope)
      )
        return { ...empty, status: "unavailable" };
      return next;
    },
    async createTopic(rawTitle: string, rawText: string): Promise<SlackDotResult> {
      const submit = request;
      const oldScope = scope;
      if (!submit || !oldScope || result?.supportsTopicCreation !== true)
        return { ...empty, status: "unavailable" };
      const title = rawTitle.trim();
      const text = rawText.trim();
      if (!title || !text) return { ...empty, status: "invalid" };
      const key = JSON.stringify([oldScope, title, text]);
      const pending = topicCreations.get(key);
      if (pending) return pending;
      if (topicCreations.size >= 64) return { ...empty, status: "unavailable" };
      const requestId = newKey();
      // Retain in-flight and ambiguous attempts for this workspace; they cannot
      // silently become a second top-level Slack message on repeated clicks.
      const operation = Promise.resolve().then(async () => {
        try {
          const next = await submit({
            action: "create-topic",
            requestId,
            title,
            text,
            draftScope: oldScope,
          });
          if (
            request !== submit ||
            scope !== oldScope ||
            ((next.status === "ready" || next.status === "uncertain") &&
              next.draftScope !== oldScope)
          )
            return { ...empty, status: "uncertain" } as const;
          if (
            result &&
            next.createdThreadId &&
            (next.status === "ready" || next.status === "uncertain")
          ) {
            ticket++;
            result = { ...result, threads: next.threads };
            publish();
          } else if (
            next.status === "invalid" ||
            next.status === "unavailable" ||
            next.status === "denied"
          ) {
            topicCreations.delete(key);
          }
          return next;
        } catch {
          return { ...empty, status: "uncertain" } as const;
        }
      });
      topicCreations.set(key, operation);
      return operation;
    },
    async previewTopic(link: string): Promise<SlackDotResult> {
      const submit = request;
      const oldScope = scope;
      if (!submit || !oldScope || result?.supportsTopics !== true)
        return { ...empty, status: "unavailable" };
      const next = await submit({ action: "preview-topic", link });
      if (
        request !== submit ||
        scope !== oldScope ||
        (next.status === "ready" && next.draftScope !== oldScope)
      )
        return { ...empty, status: "unavailable" };
      return next;
    },
    async importTopic(link: string): Promise<SlackDotResult> {
      const submit = request;
      const oldScope = scope;
      if (!submit || !oldScope || result?.supportsTopics !== true)
        return { ...empty, status: "unavailable" };
      const next = await submit({ action: "import-topic", link });
      if (
        request !== submit ||
        scope !== oldScope ||
        (next.status === "ready" && next.draftScope !== oldScope)
      )
        return { ...empty, status: "unavailable" };
      if (result && next.status === "ready" && next.importedThreadId) {
        result = { ...result, threads: next.threads };
        publish();
      }
      return next;
    },
    async loadImage(threadId: string, fileId: string, size?: "thumbnail" | "large") {
      if (!request) return undefined;
      const response = await request({
        action: "attachment",
        threadId,
        fileId,
        ...(size ? { size } : {}),
      });
      return response.imageData;
    },
    async cancelAuthorization() {
      if (!request) return;
      result = await request({ action: "cancel-authorization" });
      publish();
      void refresh();
    },
    async disconnect() {
      if (!request || busy) return;
      const response = await request({ action: "disconnect" });
      result = response;
      current = null;
      loadedThread = null;
      resetReadFailures();
      drafts.clear();
      seenReplies.clear();
      topicCreations.clear();
      ambiguous.clear();
      notice = null;
      publish();
    },
    newThread: () => choose(newKey()),
    setDraft(value: string) {
      if (current && !busy) {
        const pendingReceipt = ambiguous.get(current);
        if (pendingReceipt) ambiguous.set(current, { ...pendingReceipt, keepDraft: true });
        writeDraft(current, value);
        publish();
      }
    },
    async send(file?: SlackDotOutgoingFile, expectedFileBinding?: string) {
      if (!request || !(file ? snapshot.canSendFile : snapshot.canSend) || !current || busy)
        return false;
      if (file && expectedFileBinding !== `${scope ?? ""}:${current}`) return false;
      const id = current;
      const text = snapshot.draft;
      const requestId = newKey();
      ticket++;
      busy = true;
      notice = null;
      pending = {
        threadId: id,
        message: {
          id: requestId,
          role: "user",
          text: text.trim(),
          // @effect-diagnostics-next-line globalDate:off - Optimistic UI row uses the wall clock outside Effect.
          at: Date.now(),
          status: "sending",
          ...(file ? { outgoingFile: { id: requestId, name: file.name } } : {}),
        },
      };
      // Keep the persisted draft until Slack responds, but give immediate local feedback.
      drafts.set(id, "");
      publish();
      try {
        const next = await request({
          action: "send",
          threadId: id,
          requestId,
          text,
          ...(scope ? { draftScope: scope } : {}),
          ...(file ? { file } : {}),
        });
        const ownPending =
          next.status === "uncertain" &&
          next.messages.some(
            (message) => message.id === requestId && message.status === "uncertain",
          );
        if (current === id) {
          notice = next.status === "ready" || next.status === "uncertain" ? null : next.status;
          if (next.status === "uncertain" && result?.status === "ready" && result.supportsTopics) {
            // An ambiguous receipt belongs to one topic, not to the connection.
            result = { ...result, threads: next.threads, messages: next.messages };
          } else if (next.status !== "unavailable" && next.status !== "invalid") {
            result = next;
          }
        }
        if (ownPending) keepUncertainDraft(id, requestId, text);
        else writeDraft(id, next.status === "ready" ? "" : text);
        return next.status === "ready" || ownPending;
      } catch {
        // Keep the visible draft locked for reconciliation, not as a resendable draft after restart.
        keepUncertainDraft(id, requestId, text);
        return true;
      } finally {
        pending = undefined;
        busy = false;
        publish();
        void refresh();
      }
    },
  };
}

/** Slack's fixed DM thread has no native Session citation IDs; send a short plain-text quote instead. */
export function quoteSlackDotReply(message: string, draft: string): string {
  const text = message.trim();
  if (!text) return draft;
  const preview = Array.from(text).slice(0, 260).join("");
  const quote = preview
    .split(/\r?\n/)
    .map((line) => "> " + line)
    .join("\n");
  return quote + (preview.length < text.length ? "…" : "") + "\n\n" + draft;
}

type SlackMessageStyle = "bold" | "italic" | "strike" | "code";
export type SlackMessagePart = {
  readonly text: string;
  readonly href?: string;
  readonly style?: SlackMessageStyle;
};

function decodeSlackEntities(value: string): string {
  return value.replace(/&(amp|lt|gt);/g, (entity) =>
    entity === "&amp;" ? "&" : entity === "&lt;" ? "<" : ">",
  );
}

function slackLink(target: string): string | undefined {
  const href = decodeSlackEntities(target);
  if (/[\s\u0000-\u001f\u007f\\]/.test(href)) return undefined;
  if (/^mailto:[^/?#]+@[^/?#]+(?:\?.*)?$/i.test(href)) return href;
  if (!/^https?:\/\//i.test(href)) return undefined;
  try {
    const url = new URL(href);
    return url.hostname && !url.username && !url.password ? href : undefined;
  } catch {
    return undefined;
  }
}

/** Slack's returned mrkdwn is not HTML or CommonMark. Only emit explicitly safe link targets. */
export function parseSlackMessage(text: string): SlackMessagePart[] {
  const parts: SlackMessagePart[] = [];
  function scan(value: string, marks: boolean, style?: SlackMessageStyle) {
    // Use positional captures and exec: a runtime that does not populate named
    // groups must never turn a matched link (or styled span) into empty text.
    const tokens = marks
      ? /(\x60{3}[\s\S]*?\x60{3})|\x60([^\x60\n]+)\x60|<([^<>\n]+)>|(?<!!)\[([^\]\n]+)\]\(([^\s)]+)\)|(?<![\p{L}\p{N}])(\*\*|__)([^\s\n](?:[^\n]*?[^\s\n])?)\6(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])([*_~])([^\s\n](?:[^\n]*?[^\s\n])?)\8(?![\p{L}\p{N}])/gu
      : /(\x60{3}[\s\S]*?\x60{3})|\x60([^\x60\n]+)\x60|<([^<>\n]+)>|(?<!!)\[([^\]\n]+)\]\(([^\s)]+)\)/gu;
    const append = (raw: string, currentStyle = style, href?: string) => {
      if (!raw) return;
      parts.push({
        text: decodeSlackEntities(raw),
        ...(currentStyle ? { style: currentStyle } : {}),
        ...(href ? { href } : {}),
      });
    };
    let start = 0;
    for (let token = tokens.exec(value); token; token = tokens.exec(value)) {
      append(value.slice(start, token.index));
      const [
        whole,
        fence,
        inline,
        angle,
        markdownLabel,
        markdownTarget,
        _strongMarker,
        strong,
        marker,
        body,
      ] = token;
      if (fence !== undefined || inline !== undefined) {
        append(fence === undefined ? inline! : fence.slice(3, -3), "code");
      } else if (angle !== undefined) {
        const pipe = angle.indexOf("|");
        const target = pipe < 0 ? angle : angle.slice(0, pipe);
        const label = pipe < 0 ? undefined : angle.slice(pipe + 1);
        const href = slackLink(target);
        if (href) {
          append(label || target.replace(/^mailto:/i, ""), style, href);
        } else if (/^(?:[@#][A-Z0-9]+|!(?:here|channel|everyone|subteam\^.+))$/.test(target)) {
          const prefix = target[0] === "#" ? "#" : "@";
          append(prefix + (label?.replace(/^[@#]/, "") || target.slice(1)));
        } else {
          append(whole!);
        }
      } else if (strong !== undefined) {
        scan(strong, false, "bold");
      } else if (body !== undefined) {
        scan(body, false, marker === "*" ? "bold" : marker === "_" ? "italic" : "strike");
      } else if (markdownLabel !== undefined && markdownTarget !== undefined) {
        const href = slackLink(markdownTarget);
        if (href) append(markdownLabel, style, href);
        else append(whole!);
      } else {
        append(whole!);
      }
      start = tokens.lastIndex;
    }
    append(value.slice(start));
  }
  scan(text, true);
  return parts;
}

export type SlackTextBlock =
  | { readonly kind: "paragraph" | "quote"; readonly lines: ReadonlyArray<SlackMessagePart[]> }
  | { readonly kind: "heading"; readonly level: number; readonly parts: SlackMessagePart[] }
  | { readonly kind: "code"; readonly text: string }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly items: ReadonlyArray<{
        readonly number?: number;
        readonly parts: SlackMessagePart[];
      }>;
    };

const fenceLanguage =
  /^(?:bash|sh|shell|zsh|fish|text|plaintext|js|jsx|ts|tsx|javascript|typescript|json|yaml|yml|xml|html|css|diff|python|py|ruby|go|rust|sql|java|kotlin|swift|toml|ini|md|markdown|powershell)$/i;

/** Some earlier bridge senders persisted single-line text alongside richer Slack
 * blocks. Recover only explicit bullet separators, not ordinary prose punctuation. */
function restoreCollapsedSlackBulletLine(line: string): readonly string[] {
  const bulletAt: number[] = [];
  let code = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\x60") code = !code;
    if (
      !code &&
      line[i] === "•" &&
      (i === 0 || /\s/.test(line[i - 1]!)) &&
      /[ \t]/.test(line[i + 1] ?? "")
    )
      bulletAt.push(i);
  }
  if (bulletAt.length < 2) return [line];
  const intro = line.slice(0, bulletAt[0]).trimEnd();
  const items = bulletAt.map((p, i) => line.slice(p, bulletAt[i + 1]).trimEnd());
  const identifierField =
    /^(•[ \t]+[^\x60:：]{1,50}[:：][ \t]*\x60[^\x60\s]+\x60)(?:[ \t]+(.+))?$/u;
  const matched = items.map((line) => identifierField.exec(line));
  const last = matched.at(-1);
  if (last?.[2] && matched.slice(0, -1).every((match) => match && !match[2])) {
    items[items.length - 1] = last[1]!;
    return [...(intro ? [intro] : []), ...items, "", last[2]];
  }
  return [...(intro ? [intro] : []), ...items];
}

function restorePaddedIdentifierRows(code: string): string {
  if (code.includes("\n")) return code;
  // Old authorization examples are unmistakably aligned key/value tables:
  // several single-token IDs, at least two labels padded with extra spaces.
  // Never try to reconstruct arbitrary one-line code or prose.
  const value = code.trim();
  const pattern =
    /([\p{L}][\p{L}\p{N} ._/-]{0,39}[:：])([ \t]+)([a-z0-9][a-z0-9._-]{1,160})(?:[ \t]+|$)/giuy;
  const rows: string[] = [];
  let padded = 0;
  let end = 0;
  while (end < value.length) {
    const row = pattern.exec(value);
    if (!row) return code;
    const [, label, gap, id] = row;
    if (gap!.length > 1) padded++;
    rows.push(label + gap! + id);
    end = pattern.lastIndex;
  }
  return rows.length >= 3 && padded >= 2 ? rows.join("\n") : code;
}

/** Do not let a typography rule collapse line boundaries or parse code as clickable prose.
 * Slack permits code text immediately after the opening fence, unlike CommonMark.
 */
export function parseSlackMessageBlocks(text: string): SlackTextBlock[] {
  const value = text.replace(/\r\n?/g, "\n");
  const blocks: SlackTextBlock[] = [];
  const listMarker = /^\s*(?:([•*+-])\s+|(\d{1,9})[.)]\s+)(\S.*)$/;
  const quoteMarker = /^\s*(?:>|&gt;)[ \t]?(.*)$/;
  const heading = /^(#{1,6})[ \t]+(\S.*)$/;
  function prose(raw: string) {
    const lines = raw.split("\n").flatMap(restoreCollapsedSlackBulletLine);
    for (let i = 0; i < lines.length;) {
      const line = lines[i++]!;
      if (!line.trim()) continue;
      const item = listMarker.exec(line);
      const quote = quoteMarker.exec(line);
      const title = heading.exec(line);
      if (item) {
        const ordered = item[2] !== undefined;
        const items: Array<{ number?: number; parts: SlackMessagePart[] }> = [];
        const append = (match: RegExpExecArray) =>
          items.push({
            ...(ordered ? { number: Number(match[2]) } : {}),
            parts: parseSlackMessage(match[3]!),
          });
        append(item);
        while (i < lines.length) {
          const next = listMarker.exec(lines[i]!);
          if (!next || (next[2] !== undefined) !== ordered) break;
          append(next);
          i++;
        }
        blocks.push({ kind: "list", ordered, items });
      } else if (quote) {
        const body = [parseSlackMessage(quote[1]!)];
        while (i < lines.length) {
          const next = quoteMarker.exec(lines[i]!);
          if (!next) break;
          body.push(parseSlackMessage(next[1]!));
          i++;
        }
        blocks.push({ kind: "quote", lines: body });
      } else if (title) {
        blocks.push({
          kind: "heading",
          level: title[1]!.length,
          parts: parseSlackMessage(title[2]!),
        });
      } else {
        const body = [parseSlackMessage(line)];
        while (i < lines.length) {
          const next = lines[i]!;
          if (!next.trim() || listMarker.test(next) || quoteMarker.test(next) || heading.test(next))
            break;
          body.push(parseSlackMessage(next));
          i++;
        }
        blocks.push({ kind: "paragraph", lines: body });
      }
    }
  }
  let offset = 0;
  // Scan inline code as an opaque token so a shorter opening fence in prose does not
  // trigger recovery within inline code.
  for (const token of value.matchAll(/(?<!`)(`{3,})(?!`)([\s\S]*?)(?<!`)\1(?!`)|`[^`\n]+`/g)) {
    const contents = token[2];
    if (contents === undefined) continue;
    prose(value.slice(offset, token.index));
    let code = contents.startsWith("\n") ? contents.slice(1) : contents;
    const firstBreak = code.indexOf("\n");
    if (
      !contents.startsWith("\n") &&
      firstBreak >= 0 &&
      fenceLanguage.test(code.slice(0, firstBreak).trim())
    )
      code = code.slice(firstBreak + 1);
    if (code.endsWith("\n")) code = code.slice(0, -1);
    blocks.push({ kind: "code", text: decodeSlackEntities(restorePaddedIdentifierRows(code)) });
    offset = token.index + token[0].length;
  }
  prose(value.slice(offset));
  return blocks;
}

type SlackDotSeenState = { readonly scope: string; readonly latest: number; readonly seen: number };
type SlackDotPresenceSnapshot = ReadonlyMap<string, SlackDotSeenState>;

/** Remembers only the last verified Bot slot and cursors, never credentials or messages.
 * A transport error or disconnected RPC cannot turn a confirmed row into an absent row.
 */
export function createSlackDotPresence(load: () => string | null, save: (data: string) => void) {
  let records: SlackDotPresenceSnapshot = new Map();
  try {
    const data: unknown = JSON.parse(load() ?? "[]");
    if (Array.isArray(data)) {
      records = new Map(
        data.filter((entry): entry is [string, SlackDotSeenState] => {
          if (!Array.isArray(entry) || typeof entry[0] !== "string") return false;
          const state: unknown = entry[1];
          if (!state || typeof state !== "object") return false;
          const r = state as Partial<SlackDotSeenState>;
          return (
            typeof r.scope === "string" && Number.isFinite(r.latest) && Number.isFinite(r.seen)
          );
        }),
      );
    }
  } catch {
    // A broken local cache cannot prevent opening the workbench.
  }
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => records,
    observe(environmentId: string, result: SlackDotResult, viewIsVisible = false) {
      const prev = records.get(environmentId);
      let next: SlackDotSeenState | undefined;
      if (result.status === "ready" || result.authorization === "ready") {
        const scope = result.draftScope ?? prev?.scope ?? "";
        const same = prev?.scope === scope;
        const replyAt = Number.isFinite(result.latestReplyAt) ? result.latestReplyAt! : 0;
        const latest = Math.max(same ? prev.latest : 0, replyAt);
        // Do not mark unread history as seen from a known-latest cursor alone. Only
        // replies actually loaded into a visible detail pane advance the read marker.
        const visibleAt = viewIsVisible
          ? result.messages.reduce((at, msg) => (msg.role === "bot" ? Math.max(at, msg.at) : at), 0)
          : 0;
        const priorSeen = same ? prev.seen : 0;
        next = { scope, latest: Math.max(latest, visibleAt), seen: Math.max(priorSeen, visibleAt) };
        if (same && prev.latest === next.latest && prev.seen === next.seen) return;
      } else if (
        result.status !== "denied" &&
        (result.status !== "unconfigured" || result.authorization)
      ) {
        return;
      }
      if (!prev && !next) return;
      const updated = new Map(records);
      if (next) updated.set(environmentId, next);
      else updated.delete(environmentId);
      records = updated;
      try {
        save(JSON.stringify([...records]));
      } catch {
        /* cache is optional */
      }
      for (const notify of listeners) notify();
    },
  };
}
