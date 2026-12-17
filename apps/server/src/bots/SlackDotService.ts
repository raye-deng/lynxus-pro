// @effect-diagnostics nodeBuiltinImport:off globalDate:off - The isolated promise transport owns a durable write journal before remote effects.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as Schema from "effect/Schema";
import {
  SLACK_DOT_MAX_FILE_BYTES,
  SlackDotMessage,
  SlackDotThread,
  type SlackDotInput,
  type SlackDotImage,
  type SlackDotResult,
} from "@lynxus-pro/contracts";
import { createSlackMcpSender, isSlackTimestamp, type slackMcpSend } from "./slackMcp.ts";
import { slackReplyText } from "./slackReplyText.ts";

const SLACK_API = "https://slack.com/api/";
const MAX_THREADS = 100;
const MAX_MESSAGES = 400;
const STALE_MS = 2500;
const FIXED_THREAD = "lynxus-slack-dot-session";
const NEW_TOPIC_PREFIX = "lynxus-topic-new-";
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_LARGE_IMAGE_BYTES = 4 * 1024 * 1024;
const FileId = /^F[A-Z0-9]{5,24}$/;
const imageKinds = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
function slackHttps(value: unknown, hosts: string[]): URL | undefined {
  if (typeof value !== "string" || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && hosts.includes(url.host) && !url.username && !url.password)
      return url;
  } catch {
    // Do not fetch arbitrary URLs from Slack message metadata.
  }
}
function imagesFrom(value: unknown): SlackDotImage[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).flatMap((entry) => {
    const file = row(entry);
    if (
      typeof file.id !== "string" ||
      !FileId.test(file.id) ||
      file.mode === "external" ||
      file.is_external === true ||
      !(
        (typeof file.mimetype === "string" && imageKinds.has(file.mimetype)) ||
        file.file_access === "check_file_info"
      )
    )
      return [];
    return [
      { id: file.id, name: String(file.alt_txt || file.name || "Slack image").slice(0, 160) },
    ];
  });
}
function imageSignature(mime: string, b: Buffer) {
  if (mime === "image/png") return b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  if (mime === "image/jpeg") return b.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
  if (mime === "image/gif") return /^GIF8[79]a$/.test(b.toString("ascii", 0, 6));
  return (
    mime === "image/webp" &&
    b.toString("ascii", 0, 4) === "RIFF" &&
    b.toString("ascii", 8, 12) === "WEBP"
  );
}
const SafeKey = /^[a-zA-Z0-9_-]{12,96}$/;
const KeyOf = {
  team: /^T[A-Z0-9]+$/,
  channel: /^D[A-Z0-9]+$/,
  owner: /^[UW][A-Z0-9]+$/,
  dot: /^[UW][A-Z0-9]+$/,
};
type BotConfig = {
  readonly token: string;
  readonly team: string;
  readonly channel: string;
  readonly owner: string;
  readonly dot: string;
  readonly subject: string;
  readonly canUploadFile?: boolean;
};
type Env = Readonly<Record<string, string | undefined>>;
const row = (val: unknown): Record<string, unknown> =>
  typeof val === "object" && val !== null && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};

const StoredMessage = Schema.Struct({
  ...SlackDotMessage.fields,
  slackTs: Schema.optionalKey(Schema.String),
});
type StoredMessage = typeof StoredMessage.Type;
const StoredThread = Schema.Struct({
  ...SlackDotThread.fields,
  root: Schema.NullOr(Schema.String),
  messages: Schema.Array(StoredMessage),
  imported: Schema.optionalKey(Schema.Boolean),
  seenReplyAt: Schema.optionalKey(Schema.Number),
});
const readStored = Schema.decodeUnknownSync(Schema.Array(StoredThread));
type StoredThread = typeof StoredThread.Type;
type Send = typeof slackMcpSend;

export function readSlackDotConfig(env: Env): BotConfig | null {
  const team = env.LYNXUS_SLACK_DOT_TEAM_ID;
  const channel = env.LYNXUS_SLACK_DOT_DM_ID;
  const owner = env.LYNXUS_SLACK_DOT_OWNER_ID;
  const dot = env.LYNXUS_SLACK_DOT_USER_ID;
  const token = env.LYNXUS_SLACK_DOT_USER_TOKEN;
  const subject = env.LYNXUS_SLACK_DOT_LYNXUS_SUBJECT;
  if (
    !team ||
    !KeyOf.team.test(team) ||
    !channel ||
    !KeyOf.channel.test(channel) ||
    !owner ||
    !KeyOf.owner.test(owner) ||
    !dot ||
    !KeyOf.dot.test(dot) ||
    dot === owner ||
    !token ||
    !/^x(?:oxp|oxe\.xoxp)-[A-Za-z0-9._~-]+$/.test(token) ||
    !subject?.trim()
  )
    return null;
  return { token, team, channel, owner, dot, subject };
}

function fixedBotThread(threads: readonly StoredThread[]) {
  return (
    threads.find((thread) => thread.id === FIXED_THREAD) ??
    threads
      .filter((thread) => !thread.imported)
      .sort(
        (a, b) =>
          (a.root ? Number(a.root) * 1000 : (a.messages[0]?.at ?? a.updatedAt)) -
            (b.root ? Number(b.root) * 1000 : (b.messages[0]?.at ?? b.updatedAt)) ||
          a.id.localeCompare(b.id),
      )[0]
  );
}
function outgoingImage(message: SlackDotMessage): SlackDotImage | undefined {
  if (message.role !== "user" || message.status !== "accepted" || !message.outgoingFile) return;
  const file = message.outgoingFile;
  if (
    message.images?.some((image) => image.id === file.id) ||
    /\.(?:jpe?g|png|gif|webp)$/i.test(file.name)
  )
    return file;
}
function threadReplyAt(thread: StoredThread) {
  return thread.messages.reduce(
    (at, item) => (item.role === "bot" ? Math.max(at, item.at) : at),
    0,
  );
}

function topicLink(value: string, channel: string) {
  if (value.length > 2048) return;
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !/^[a-z0-9-]+\.slack\.com$/.test(url.hostname)
    )
      return;
    const match = /^\/archives\/(D[A-Z0-9]+)\/p(\d{10})(\d{6})\/?$/.exec(url.pathname);
    if (match?.[1] !== channel) return;
    const clicked = match[2] + "." + match[3];
    const root = url.searchParams.get("thread_ts") ?? clicked;
    const cid = url.searchParams.get("cid");
    if (!isSlackTimestamp(root) || (cid !== null && cid !== channel)) return;
    return { root, clicked };
  } catch {
    return;
  }
}
function hasUnconfirmedNewRoot(thread: StoredThread) {
  return !thread.root && thread.imported === true && thread.id.startsWith(NEW_TOPIC_PREFIX);
}
function output(
  status: SlackDotResult["status"],
  threads: readonly StoredThread[] = [],
  conversation?: StoredThread,
): SlackDotResult {
  return {
    status,
    ...(status === "ready"
      ? {
          fixedThreadId: fixedBotThread(threads)?.id ?? FIXED_THREAD,
          supportsTopics: true,
          supportsTopicDiscovery: true,
          supportsTopicCreation: true,
        }
      : {}),
    // Retain the ambiguous write journal for deduplication, but don't advertise
    // it as a topic. The actual Slack root may later be found and imported.
    threads: threads
      .filter((thread) => !hasUnconfirmedNewRoot(thread))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((thread) => ({
        id: thread.id,
        title: thread.title,
        updatedAt: thread.updatedAt,
        ...(threadReplyAt(thread) > (thread.seenReplyAt ?? 0) ? { unread: true } : {}),
      })),
    messages:
      conversation?.messages.map(({ slackTs: _slackTs, ...message }) => {
        // Older journal entries only recorded the owned upload ID and filename.
        // Enable a preview attempt; download still verifies owner, MIME and bytes.
        const image = outgoingImage(message);
        if (image && !message.images?.length) return { ...message, images: [image] };
        if (message.role === "user" && message.status !== "accepted" && message.images) {
          const { images: _pendingImages, ...pending } = message;
          return pending;
        }
        return message;
      }) ?? [],
  };
}

export function makeSlackDotService({
  config,
  stateDir,
  request = fetch,
  send = createSlackMcpSender(Date.now),
}: {
  config: BotConfig | null;
  stateDir: string;
  request?: typeof fetch;
  send?: Send;
}) {
  // Different grants can never see each other's stored threads.
  const fingerprint = config
    ? createHash("sha256")
        .update(
          JSON.stringify([config.team, config.channel, config.owner, config.dot, config.subject]),
        )
        .digest("hex")
        .slice(0, 24)
    : "";
  const file = join(stateDir, "slack-dot-" + fingerprint + ".json");
  let serial: Promise<unknown> = Promise.resolve();
  let verifiedAt = 0;
  let verifying: Promise<boolean> | undefined;
  const reads = new Map<string, number>();
  const repliesWatermarks = new Map<string, string>();
  const scanCursors = new Map<string, { cursor: string; latest: string }>();
  const importPreviews = new Map<string, { expiresAt: number; thread: StoredThread }>();
  const rateLimitedUntil = new Map<string, number>();
  let avatarUrl: string | undefined;
  let avatarCheckAt = 0;
  let replyProbeAt = -Infinity;
  let probeIndex = 0;
  let probeActive = false;
  const previews = new Map<string, { latest: string; cursor?: string; oldest?: string }>();

  function latestReply(threads: readonly StoredThread[]) {
    return threads.reduce(
      (latest, thread) =>
        Math.max(
          latest,
          threadReplyAt(thread),
          Number(previews.get(thread.id)?.latest ?? 0) * 1000,
        ),
      0,
    );
  }

  function view(
    status: SlackDotResult["status"],
    threads: readonly StoredThread[] = [],
    conversation?: StoredThread,
  ): SlackDotResult {
    const result = output(status, threads, conversation);
    if (status !== "ready") return result;
    const byId = new Map(threads.map((thread) => [thread.id, thread]));
    return {
      ...result,
      threads: result.threads.map((thread) => {
        const stored = byId.get(thread.id);
        if (!stored) return thread;
        const latestReplyAt = Math.max(
          threadReplyAt(stored),
          Number(previews.get(thread.id)?.latest ?? 0) * 1000,
        );
        return {
          ...thread,
          latestReplyAt,
          ...(latestReplyAt > (stored.seenReplyAt ?? 0) ? { unread: true } : {}),
        };
      }),
    };
  }

  function probeReplies(threads: readonly StoredThread[], skipId?: string) {
    if (!config || probeActive || Date.now() - replyProbeAt < 35_000) return;
    const topics = threads
      .filter((thread) => thread.root && thread.id !== skipId)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!topics.length) return;
    const topic = topics[probeIndex++ % topics.length]!;
    const root = topic.root!;
    const previous = previews.get(topic.id);
    const oldest =
      previous?.oldest ??
      String(Math.max(Number(root), Number(previous?.latest ?? 0), threadReplyAt(topic) / 1000));
    const cursor = previous?.cursor;
    replyProbeAt = Date.now();
    probeActive = true;
    // At most one read-only background page per grant per interval.
    void api("conversations.replies", {
      channel: config.channel,
      ts: root,
      oldest,
      limit: "15",
      ...(cursor ? { cursor } : {}),
    })
      .then((result) => {
        if (!Array.isArray(result.messages)) return;
        let latest = previous?.latest ?? "";
        for (const value of result.messages) {
          const msg = messageFromSlack(value, root, false);
          if (msg && msg.id > latest) latest = msg.id;
        }
        const next = row(result.response_metadata).next_cursor;
        previews.set(topic.id, {
          latest,
          ...(typeof next === "string" && next && next !== cursor ? { cursor: next, oldest } : {}),
        });
      })
      .catch(() => {
        if (previous) previews.set(topic.id, { latest: previous.latest });
      })
      .finally(() => {
        probeActive = false;
      });
  }

  async function api(method: string, fields: Record<string, string>) {
    if (!config) throw new Error("unconfigured");
    if (Date.now() < (rateLimitedUntil.get(method) ?? 0)) throw new Error("slack_rate_limited");
    const response = await request(SLACK_API + method, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Bearer " + config.token },
      body: new URLSearchParams(fields),
    });
    if (response.status === 429) {
      const delay = Number(response.headers.get("Retry-After"));
      rateLimitedUntil.set(
        method,
        Date.now() + 1000 * (Number.isFinite(delay) && delay > 0 ? delay : 60),
      );
      throw new Error("slack_rate_limited");
    }
    const result = row(await response.json());
    if (!response.ok || result.ok !== true) throw new Error("slack_rejected");
    return result;
  }

  async function verify() {
    if (!config) return false;
    if (Date.now() - verifiedAt < 60_000) return true;
    const expected = config;
    if (!verifying) {
      verifying = (async () => {
        try {
          const auth = await api("auth.test", {});
          if (auth.team_id !== expected.team || auth.user_id !== expected.owner || auth.bot_id)
            return false;
          const info = await api("conversations.info", { channel: expected.channel });
          const channel = row(info.channel);
          if (
            channel.id !== expected.channel ||
            channel.is_im !== true ||
            channel.user !== expected.dot
          )
            return false;
          verifiedAt = Date.now();
          return true;
        } catch {
          return false;
        } finally {
          verifying = undefined;
        }
      })();
    }
    return verifying;
  }

  async function prepareUpload(
    botFile: NonNullable<Extract<SlackDotInput, { action: "send" }>["file"]>,
  ) {
    const name = botFile.name.trim();
    if (!name || name.length > 160 || /[\x00-\x1f\x7f/\\]/.test(name)) return;
    if (
      botFile.base64.length > Math.ceil(SLACK_DOT_MAX_FILE_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(botFile.base64)
    )
      return;
    const bytes = Buffer.from(botFile.base64, "base64");
    if (
      !bytes.length ||
      bytes.length > SLACK_DOT_MAX_FILE_BYTES ||
      bytes.toString("base64") !== botFile.base64
    )
      return;
    const plan = await api("files.getUploadURLExternal", {
      filename: name,
      length: String(bytes.length),
    });
    const url = slackHttps(plan.upload_url, ["files.slack.com"]);
    const id = plan.file_id;
    if (!url || typeof id !== "string" || !FileId.test(id)) throw new Error("bad_upload_response");
    const posted = await request(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(bytes),
    });
    if (!posted.ok) throw new Error("file_upload_failed");
    return {
      file: { id, name },
      image: [...imageKinds].some((mime) => imageSignature(mime, bytes)),
    };
  }

  async function findSharedFile(id: string, root: string | null, startedAt: number) {
    if (!config) return;
    try {
      const file = row((await api("files.info", { file: id })).file);
      const shares = row(row(file.shares).private)[config.channel];
      if (file.id === id && file.user === config.owner && Array.isArray(shares)) {
        for (const value of shares) {
          const share = row(value);
          if (
            isSlackTimestamp(share.ts) &&
            Number(share.ts) * 1000 >= startedAt - 60_000 &&
            (root ? share.thread_ts === root : !share.thread_ts || share.thread_ts === share.ts)
          ) {
            return share.ts;
          }
        }
      }
    } catch {
      // Some grants or Slack replies omit file metadata; verify via the DM instead.
    }
    const result = await api(root ? "conversations.replies" : "conversations.history", {
      channel: config.channel,
      oldest: String(Math.max(0, Math.floor(startedAt / 1000) - 60)),
      ...(root ? { ts: root } : {}),
      limit: "100",
    });
    return Array.isArray(result.messages)
      ? (result.messages
          .map(row)
          .find(
            (entry) =>
              entry.user === config?.owner &&
              isSlackTimestamp(entry.ts) &&
              (root
                ? entry.thread_ts === root
                : !entry.thread_ts || entry.thread_ts === entry.ts) &&
              Array.isArray(entry.files) &&
              entry.files.some((file) => row(file).id === id),
          )?.ts as string | undefined)
      : undefined;
  }

  async function botProfile() {
    if (!config || Date.now() - avatarCheckAt < 15 * 60_000) return avatarUrl;
    avatarCheckAt = Date.now();
    try {
      const user = row((await api("users.info", { user: config.dot })).user);
      if (user.id === config.dot) {
        avatarUrl = slackHttps(row(user.profile).image_48, [
          "avatars.slack-edge.com",
          "secure.gravatar.com",
          "a.slack-edge.com",
        ])?.href;
      }
    } catch {
      // Text works without profile access.
    }
    return avatarUrl;
  }

  async function downloadImage(
    fileId: string,
    variant: "thumbnail" | "large" = "thumbnail",
    requireOwner = false,
  ): Promise<string | undefined> {
    if (!config || !FileId.test(fileId)) return;
    const file = row((await api("files.info", { file: fileId })).file);
    if (
      file.id !== fileId ||
      (requireOwner && file.user !== config.owner) ||
      file.mode === "external" ||
      file.is_external === true ||
      typeof file.mimetype !== "string" ||
      !imageKinds.has(file.mimetype)
    )
      return;
    // The app accepts up to 5 MiB for an outgoing photo. Do not silently
    // substitute its thumbnail for the original between 4 and 5 MiB.
    const largeLimit = requireOwner ? SLACK_DOT_MAX_FILE_BYTES : MAX_LARGE_IMAGE_BYTES;
    const urls =
      variant === "large"
        ? [
            typeof file.size !== "number" || file.size <= largeLimit ? file.url_private : undefined,
            file.thumb_1024,
            file.thumb_720,
            file.thumb_360,
          ]
        : [file.thumb_160, file.thumb_360, file.thumb_720, file.url_private];
    const unique = new Set<string>();
    const limit = variant === "large" ? largeLimit : MAX_IMAGE_BYTES;
    for (const raw of urls) {
      const url = slackHttps(raw, ["files.slack.com"]);
      if (!url || unique.has(url.href)) continue;
      unique.add(url.href);
      try {
        const data = await fetchImage(url, config.token, limit);
        if (data) return data;
      } catch {
        // A missing or oversized original can still use Slack's larger preview.
      }
    }
  }

  async function fetchImage(url: URL, token: string, limit: number): Promise<string | undefined> {
    const response = await request(url.href, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Bearer " + token },
    });
    const mime = (response.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
    if (
      !response.ok ||
      !imageKinds.has(mime) ||
      Number(response.headers.get("content-length")) > limit ||
      !response.body
    ) {
      await response.body?.cancel();
      return;
    }
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          return;
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = Buffer.concat(chunks);
    if (imageSignature(mime, bytes)) return "data:" + mime + ";base64," + bytes.toString("base64");
  }

  async function load(): Promise<readonly StoredThread[]> {
    try {
      return readStored(JSON.parse(await readFile(file, "utf8")));
    } catch (error) {
      if (row(error).code === "ENOENT") return [];
      throw error;
    }
  }
  async function persist(items: readonly StoredThread[]) {
    await mkdir(stateDir, { mode: 0o700, recursive: true });
    const staging = file + "." + randomUUID() + ".tmp";
    try {
      await writeFile(staging, JSON.stringify(items), { mode: 0o600, flag: "wx" });
      await rename(staging, file);
    } finally {
      await rm(staging, { force: true });
    }
  }
  const replace = (items: readonly StoredThread[], next: StoredThread) => [
    next,
    ...items.filter((x) => x.id !== next.id),
  ];

  const discoveryCursor = /^[a-zA-Z0-9_+=/.-]{1,512}$/;

  async function discoverTopics(cursor: string | undefined, threads: readonly StoredThread[]) {
    if (!config || (cursor !== undefined && !discoveryCursor.test(cursor)))
      return view("invalid", threads);
    const details = await api("conversations.history", {
      channel: config.channel,
      limit: "15",
      ...(cursor ? { cursor } : {}),
    });
    if (!Array.isArray(details.messages)) return view("unavailable", threads);
    const already = new Set(threads.map((thread) => thread.root));
    const importCandidates: NonNullable<SlackDotResult["importCandidates"]>[number][] = [];
    for (const item of details.messages) {
      const record = row(item);
      const ts = record.ts;
      if (
        !isSlackTimestamp(ts) ||
        (record.thread_ts && record.thread_ts !== ts) ||
        typeof record.reply_count !== "number" ||
        record.reply_count <= 0 ||
        already.has(ts)
      )
        continue;
      const parent = messageFromSlack(record, ts, true);
      if (!parent) continue;
      already.add(ts);
      const id = "slack-topic-" + ts.replace(".", "-");
      importCandidates.push({
        id,
        title: Array.from(parent.text.trim().split("\n")[0] || parent.images?.[0]?.name || "Slack")
          .slice(0, 80)
          .join(""),
        updatedAt: isSlackTimestamp(record.latest_reply)
          ? Number(record.latest_reply) * 1000
          : parent.at,
        // Opaque to the UI. Import still re-verifies the Slack root; this URL is never fetched.
        link: "https://app.slack.com/archives/" + config.channel + "/p" + ts.replace(".", ""),
      });
    }
    const next = row(details.response_metadata).next_cursor;
    return {
      ...view("ready", threads),
      draftScope: fingerprint,
      importCandidates,
      ...(typeof next === "string" && next !== cursor && discoveryCursor.test(next)
        ? { importNextCursor: next }
        : {}),
    };
  }

  function messageFromSlack(
    value: unknown,
    root: string,
    both: boolean,
  ): StoredMessage | undefined {
    if (!config) return;
    const msg = row(value);
    const images = imagesFrom(msg.files);
    if (
      !isSlackTimestamp(msg.ts) ||
      msg.hidden === true ||
      (msg.user !== config.dot && !(both && msg.user === config.owner)) ||
      (msg.ts === root
        ? !both || (msg.thread_ts && msg.thread_ts !== root)
        : msg.thread_ts !== root) ||
      (msg.subtype !== undefined &&
        msg.subtype !== "bot_message" &&
        !(msg.subtype === "file_share" && images.length > 0))
    )
      return;
    const text = slackReplyText(msg);
    if (text === undefined && images.length === 0) return;
    const user = msg.user === config.owner;
    return {
      id: msg.ts,
      slackTs: msg.ts,
      role: user ? "user" : "bot",
      status: user ? "accepted" : "reply",
      text: text ?? "",
      at: Number(msg.ts) * 1000,
      ...(images.length ? { images } : {}),
    };
  }

  async function inspectTopic(link: NonNullable<ReturnType<typeof topicLink>>) {
    const { root, clicked } = link;
    if (!config) return;
    const fields = { channel: config.channel, ts: root, limit: "15" };
    const result = await api("conversations.replies", fields);
    if (!Array.isArray(result.messages)) return;
    const messages = result.messages.flatMap((msg) => messageFromSlack(msg, root, true) ?? []);
    const parent = messages.find((msg) => msg.id === root);
    if (!parent) return;
    if (clicked !== root && !messages.some((msg) => msg.id === clicked)) {
      const clickedPage = await api("conversations.replies", {
        ...fields,
        oldest: clicked,
        latest: clicked,
        inclusive: "true",
      });
      if (
        !Array.isArray(clickedPage.messages) ||
        !clickedPage.messages.some((msg) => messageFromSlack(msg, root, true)?.id === clicked)
      )
        return;
    }
    return {
      id: "slack-topic-" + root.replace(".", "-"),
      title: Array.from(parent.text.trim().split("\n")[0] || "Slack")
        .slice(0, 40)
        .join(""),
      root,
      imported: true,
      messages,
      updatedAt: Math.max(parent.at, ...messages.map((msg) => msg.at)),
    } satisfies StoredThread;
  }

  async function readThread(conversation: StoredThread): Promise<StoredThread> {
    if (
      !config ||
      !isSlackTimestamp(conversation.root) ||
      Date.now() < (rateLimitedUntil.get("conversations.replies") ?? 0)
    )
      return conversation;
    const before = reads.get(conversation.id) ?? 0;
    if (Date.now() - before < STALE_MS) return conversation;
    const messages = new Map(conversation.messages.map((msg) => [msg.id, msg]));
    const observedTs = new Set(conversation.messages.map((msg) => msg.slackTs ?? msg.id));
    const observedFiles = new Set(
      conversation.messages.flatMap((msg) =>
        msg.role === "user" && msg.outgoingFile && msg.status === "accepted"
          ? [msg.outgoingFile.id]
          : [],
      ),
    );
    const resume = scanCursors.get(conversation.id);
    let cursor = resume?.cursor ?? "";
    const oldest = repliesWatermarks.get(conversation.id);
    let latest = resume?.latest ?? oldest ?? conversation.root;
    for (let page = 0; page < (conversation.imported ? 1 : 4); page++) {
      const result = await api("conversations.replies", {
        channel: config.channel,
        ts: conversation.root,
        limit: conversation.imported ? "15" : "100",
        ...(oldest ? { oldest } : {}),
        ...(cursor ? { cursor } : {}),
      });
      if (!Array.isArray(result.messages)) throw new Error("slack_bad_thread");
      for (const value of result.messages) {
        const message = messageFromSlack(value, conversation.root, conversation.imported === true);
        if (!message) continue;
        if (message.id > latest) latest = message.id;
        if (!messages.has(message.id) && observedTs.has(message.id)) continue;
        if (message.role === "user" && message.images?.some((img) => observedFiles.has(img.id)))
          continue;
        messages.set(message.id, message);
      }
      const next = row(result.response_metadata).next_cursor;
      if (typeof next !== "string" || !next || next === cursor) {
        cursor = "";
        break;
      }
      cursor = next;
    }
    reads.set(conversation.id, Date.now());
    if (cursor) scanCursors.set(conversation.id, { cursor, latest });
    else {
      scanCursors.delete(conversation.id);
      if (latest !== conversation.root) repliesWatermarks.set(conversation.id, latest);
    }
    const history = [...messages.values()].sort((a, b) => a.at - b.at).slice(-MAX_MESSAGES);
    return {
      ...conversation,
      messages: history,
      updatedAt: Math.max(conversation.updatedAt, history.at(-1)?.at ?? 0),
    };
  }

  async function run(
    subject: string,
    input: SlackDotInput,
    newTopicTitle?: string,
  ): Promise<SlackDotResult> {
    if (!config) return view("unconfigured");
    if (subject !== config.subject) return view("denied");
    let threads = await load();
    if (!(await verify())) return view("disconnected", threads);
    if (input.action === "list") {
      if (input.previewReplies) {
        probeReplies(threads);
        return {
          ...view("ready", threads),
          draftScope: fingerprint,
          latestReplyAt: latestReply(threads),
          canUploadFile: config.canUploadFile === true,
          ...(avatarUrl ? { avatarUrl } : {}),
        };
      }
      const avatar = await botProfile();
      return {
        ...view("ready", threads),
        draftScope: fingerprint,
        canUploadFile: config.canUploadFile === true,
        ...(avatar ? { avatarUrl: avatar } : {}),
      };
    }
    if (
      input.action === "authorize" ||
      input.action === "disconnect" ||
      input.action === "cancel-authorization"
    )
      return view("denied");
    if (input.action === "discover-topics") return discoverTopics(input.cursor, threads);
    if (input.action === "create-topic") {
      const title = input.title.trim();
      const text = input.text.trim();
      // The deterministic local topic ID journals one root attempt per request.
      if (
        input.draftScope !== fingerprint ||
        !/^[a-zA-Z0-9_-]{12,64}$/.test(input.requestId) ||
        !title ||
        /[\r\n\u0000]/.test(title) ||
        Array.from(title).length > 80 ||
        Buffer.byteLength(title) > 320 ||
        !text ||
        Buffer.byteLength(text) > 4000
      )
        return view("invalid", threads);
      const unresolved = threads.find(
        (thread) =>
          hasUnconfirmedNewRoot(thread) &&
          thread.title === title &&
          thread.messages.some(
            (message) => message.status === "uncertain" && message.text === text,
          ),
      );
      if (unresolved)
        return {
          ...view("uncertain", threads, unresolved),
          draftScope: fingerprint,
        };
      const threadId = NEW_TOPIC_PREFIX + input.requestId;
      const created = await run(
        subject,
        {
          action: "send",
          threadId,
          requestId: input.requestId,
          draftScope: fingerprint,
          text,
        },
        title,
      );
      if (created.status === "ready")
        return { ...created, draftScope: fingerprint, createdThreadId: threadId };
      if (created.status === "uncertain") return { ...created, draftScope: fingerprint };
      return created;
    }
    if (input.action === "preview-topic" || input.action === "import-topic") {
      const link = topicLink(input.link, config.channel);
      if (!link) return view("invalid", threads);
      const key = link.root + ":" + link.clicked;
      const preview = importPreviews.get(key);
      const inspected =
        preview && Date.now() < preview.expiresAt ? preview.thread : await inspectTopic(link);
      if (!inspected) return view("invalid", threads);
      if (input.action === "preview-topic") {
        if (importPreviews.size >= 12) importPreviews.clear();
        importPreviews.set(key, { expiresAt: Date.now() + 120_000, thread: inspected });
        return { ...view("ready", threads, inspected), draftScope: fingerprint };
      }
      const existing = threads.find((thread) => thread.root === inspected.root);
      if (!existing && threads.length >= MAX_THREADS) return view("invalid", threads);
      const topic = existing ?? inspected;
      if (!existing) {
        threads = replace(threads, topic);
        await persist(threads);
      }
      return {
        ...view("ready", threads, topic),
        draftScope: fingerprint,
        importedThreadId: topic.id,
      };
    }
    if (!SafeKey.test(input.threadId)) return view("invalid", threads);
    const existing = threads.find((item) => item.id === input.threadId);
    if (input.action === "attachment") {
      const message = existing?.messages.find((item) =>
        item.role === "bot"
          ? item.images?.some((image) => image.id === input.fileId)
          : outgoingImage(item)?.id === input.fileId ||
            (item.status === "accepted" && item.images?.some((image) => image.id === input.fileId)),
      );
      if (!message) return view("denied");
      try {
        const imageData = await downloadImage(input.fileId, input.size, message.role === "user");
        return imageData ? { ...view("ready"), imageData } : view("unavailable");
      } catch {
        return view("unavailable");
      }
    }
    if (input.action === "read") {
      if (!existing) {
        const avatar = await botProfile();
        return {
          ...view("ready", threads),
          draftScope: fingerprint,
          canUploadFile: config.canUploadFile === true,
          ...(avatar ? { avatarUrl: avatar } : {}),
        };
      }
      let confirmed: StoredThread | undefined;
      try {
        const pending = existing.messages.find(
          (item) => item.outgoingFile && item.status === "uncertain",
        );
        const observed = pending?.outgoingFile
          ? await findSharedFile(pending.outgoingFile.id, existing.root, pending.at).catch(
              () => undefined,
            )
          : undefined;
        const reconciled: StoredThread = isSlackTimestamp(observed)
          ? {
              ...existing,
              root: existing.root ?? observed,
              messages: existing.messages.map((item) =>
                item.id === pending?.id
                  ? { ...item, status: "accepted" as const, slackTs: observed }
                  : item,
              ),
            }
          : existing;
        if (reconciled !== existing) {
          const next = replace(threads, reconciled);
          await persist(next);
          threads = next;
          confirmed = reconciled;
        }
        const seen = input.seenReplyAt;
        const marked =
          typeof seen === "number" && Number.isFinite(seen) && seen > 0
            ? {
                ...reconciled,
                seenReplyAt: Math.max(
                  reconciled.seenReplyAt ?? 0,
                  Math.min(seen, threadReplyAt(reconciled)),
                ),
              }
            : reconciled;
        const updated = await readThread(marked);
        if (JSON.stringify(reconciled) !== JSON.stringify(updated)) {
          threads = replace(threads, updated);
          await persist(threads);
        }
        const avatar = await botProfile();
        probeReplies(threads, updated.id);
        return {
          ...view("ready", threads, updated),
          draftScope: fingerprint,
          canUploadFile: config.canUploadFile === true,
          ...(avatar ? { avatarUrl: avatar } : {}),
        };
      } catch {
        if (confirmed) {
          return {
            ...view("ready", threads, confirmed),
            draftScope: fingerprint,
            canUploadFile: config.canUploadFile === true,
          };
        }
        if (Date.now() < (rateLimitedUntil.get("conversations.replies") ?? 0)) {
          return {
            ...view("ready", threads, existing),
            draftScope: fingerprint,
            canUploadFile: config.canUploadFile === true,
          };
        }
        return view("disconnected", threads, existing);
      }
    }
    if (input.draftScope !== undefined && input.draftScope !== fingerprint)
      return view("unavailable");
    const text = input.text.trim();
    if (input.file && !config.canUploadFile) return view("unavailable", threads, existing);
    if (
      (!text && !input.file) ||
      Buffer.byteLength(text) > 4000 ||
      !SafeKey.test(input.requestId) ||
      (!existing && threads.length >= MAX_THREADS)
    ) {
      return view("invalid", threads, existing);
    }
    const requestMessage = existing?.messages.find((message) => message.id === input.requestId);
    if (requestMessage)
      return view(requestMessage.status === "uncertain" ? "uncertain" : "ready", threads, existing);
    if (existing?.messages.some((message) => message.status === "uncertain"))
      return view("uncertain", threads, existing);

    const at = Date.now();
    const uploaded = input.file ? await prepareUpload(input.file) : undefined;
    if (input.file && !uploaded) return view("invalid", threads, existing);
    const draft = {
      id: input.requestId,
      text,
      at,
      role: "user",
      status: "uncertain",
      ...(uploaded
        ? { outgoingFile: uploaded.file, ...(uploaded.image ? { images: [uploaded.file] } : {}) }
        : {}),
    } as const;
    const before = existing ?? {
      id: input.threadId,
      title:
        newTopicTitle ??
        Array.from(text.split("\n")[0] || uploaded?.file.name || text)
          .slice(0, 40)
          .join(""),
      updatedAt: at,
      root: null,
      ...(newTopicTitle ? { imported: true } : {}),
      messages: [],
    };
    const recent = before.messages.slice(-(MAX_MESSAGES - 1));
    const issued = { ...before, updatedAt: at, messages: [...recent, draft] };
    let writeStarted = false;
    try {
      const beforeWrite = async () => {
        await persist(replace(threads, issued));
        writeStarted = true;
      };
      let ts: string | undefined;
      if (uploaded) {
        await beforeWrite();
        const receipt = await api("files.completeUploadExternal", {
          files: JSON.stringify([{ id: uploaded.file.id, title: uploaded.file.name }]),
          channel_id: config.channel,
          ...(before.root ? { thread_ts: before.root } : {}),
          ...(text
            ? {
                initial_comment: text
                  .replaceAll("&", "&amp;")
                  .replaceAll("<", "&lt;")
                  .replaceAll(">", "&gt;"),
              }
            : {}),
        });
        // Slack completed the share in the verified DM and existing root. Only a new
        // root needs a lookup to discover its actual Slack message timestamp.
        ts =
          before.root &&
          Array.isArray(receipt.files) &&
          receipt.files.some((file) => row(file).id === uploaded.file.id)
            ? before.root
            : await findSharedFile(uploaded.file.id, before.root, at);
      } else {
        ts = await send({
          token: config.token,
          channel: config.channel,
          text,
          ...(before.root ? { root: before.root } : {}),
          request,
          beforeWrite,
        });
      }
      if (!writeStarted || !isSlackTimestamp(ts)) throw new Error("message_receipt_unverified");
      const accepted: StoredThread = {
        ...issued,
        root: before.root ?? ts,
        messages: [
          ...recent,
          { ...draft, status: "accepted", ...(!uploaded || !before.root ? { slackTs: ts } : {}) },
        ],
      };
      threads = replace(threads, accepted);
      await persist(threads);
      reads.delete(accepted.id);
      return {
        ...view("ready", threads, accepted),
        draftScope: fingerprint,
        canUploadFile: config.canUploadFile === true,
      };
    } catch {
      // After this boundary a failure may have happened after Slack accepted the message.
      return writeStarted
        ? view("uncertain", replace(threads, issued), issued)
        : view("unavailable", threads, existing);
    }
  }

  return {
    dispatch(subject: string, input: SlackDotInput): Promise<SlackDotResult> {
      // These actions only read the atomic journal. Their network requests must
      // not delay message dispatch or enqueue a writer behind a sidebar refresh.
      if (
        input.action === "attachment" ||
        input.action === "discover-topics" ||
        (input.action === "list" && input.previewReplies)
      )
        return run(subject, input).catch(() => view("unavailable"));
      const next = serial.then(() => run(subject, input)).catch(() => view("unavailable"));
      serial = next;
      return next;
    },
  };
}
