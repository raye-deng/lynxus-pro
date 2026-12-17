const ENDPOINT = "https://mcp.slack.com/mcp";
const PROTOCOL = "2025-06-18";
const VERSIONS = ["2025-03-26", PROTOCOL, "2025-11-25"];

type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RecordValue)
    : {};

export const isSlackTimestamp = (value: unknown): value is string =>
  typeof value === "string" && /^\d{9,13}\.\d{6}$/.test(value);

async function rpcJson(response: Response, id: number): Promise<RecordValue> {
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    return record(await response.json());
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("mcp_empty_stream");
  const decoder = new TextDecoder();
  let buffered = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error("mcp_incomplete_stream");
      buffered += decoder.decode(chunk.value, { stream: true });
      if (buffered.length > 262144) throw new Error("mcp_response_limit");
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffered))) {
        const frame = buffered.slice(0, boundary.index);
        buffered = buffered.slice(boundary.index + boundary[0].length);
        const data = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (!data) continue;
        const msg = record(JSON.parse(data));
        if (msg.id === id) return msg;
      }
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

export function readSlackMcpReceipt(result: unknown, channel: string): string | null {
  const out = record(result);
  const candidates: unknown[] = [out.structuredContent];
  if (Array.isArray(out.content))
    for (const item of out.content) {
      const text = record(item).text;
      if (typeof text !== "string" || text.length > 262144) continue;
      try {
        candidates.push(JSON.parse(text));
      } catch {
        // Only a structured confirmation may bind a conversation; never trust a link
        // quoted in arbitrary tool text, which may echo the user's message.
      }
    }
  for (const candidate of candidates) {
    const raw = record(candidate);
    const value = record(raw.structuredContent ?? raw);
    const context = record(value.message_context ?? value);
    const ts = context.message_ts ?? context.ts;
    if ((context.channel_id ?? context.channel) === channel && isSlackTimestamp(ts)) return ts;
    const link = value.message_link;
    if (typeof link !== "string") continue;
    const match =
      /^https:\/\/[a-z0-9.-]+\.slack\.com\/archives\/([A-Z0-9]+)\/p(\d{15,19})(?:\?|$)/i.exec(link);
    if (match && match[1] === channel && match[2]) {
      const linkedTs = match[2].slice(0, -6) + "." + match[2].slice(-6);
      if (isSlackTimestamp(linkedTs)) return linkedTs;
    }
  }
  return null;
}

type SlackMcpSendInput = {
  readonly token: string;
  readonly channel: string;
  readonly text: string;
  readonly root?: string;
  readonly request: typeof fetch;
  readonly beforeWrite: () => Promise<void>;
};
async function openSlackMcpSession(input: SlackMcpSendInput) {
  let sid: string | null = null;
  let protocol: string = PROTOCOL;
  let sequence = 0;
  async function rpc(method: string, params?: RecordValue, notification = false) {
    const id = notification ? undefined : ++sequence;
    const headers = new Headers({
      Authorization: "Bearer " + input.token,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    });
    if (method !== "initialize") headers.set("MCP-Protocol-Version", protocol);
    if (sid) headers.set("Mcp-Session-Id", sid);
    const response = await input.request(ENDPOINT, {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!response.ok) throw new Error("mcp_http_" + response.status);
    sid = response.headers.get("Mcp-Session-Id") ?? sid;
    if (id === undefined) return {};
    const payload = await rpcJson(response, id);
    if (payload.id !== id || payload.error || !payload.result) throw new Error("mcp_rpc_failed");
    return record(payload.result);
  }
  const hello = await rpc("initialize", {
    protocolVersion: PROTOCOL,
    capabilities: {},
    clientInfo: { name: "lynxus-pro", version: "1.0.0" },
  });
  if (typeof hello.protocolVersion !== "string" || !VERSIONS.includes(hello.protocolVersion)) {
    throw new Error("mcp_protocol");
  }
  protocol = hello.protocolVersion;
  await rpc("notifications/initialized", undefined, true);
  const listing = await rpc("tools/list", {});
  const tool = Array.isArray(listing.tools)
    ? listing.tools
        .map(record)
        .find(({ name }) => name === "slack_send_message" || name === "send_message")
    : undefined;
  const schema = record(tool?.inputSchema);
  const props = record(schema.properties);
  const channelKey = props.channel_id ? "channel_id" : props.channel ? "channel" : null;
  const textKey = props.message ? "message" : props.text ? "text" : null;
  const rootKey = props.thread_ts ? "thread_ts" : props.thread_id ? "thread_id" : null;
  if (!tool || !channelKey || !textKey) throw new Error("mcp_send_tool");
  return { rpc, tool, schema, props, channelKey, textKey, rootKey, reusable: sid !== null };
}

async function sendWithSession(
  input: SlackMcpSendInput,
  session: Awaited<ReturnType<typeof openSlackMcpSession>>,
) {
  const { rpc, tool, schema, props, channelKey, textKey, rootKey } = session;
  if (input.root && !rootKey) throw new Error("mcp_send_tool");
  const args: RecordValue = {
    [channelKey]: input.channel,
    [textKey]: input.text.replace(
      /[&<>]/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
        })[char] ?? char,
    ),
    ...(input.root && rootKey ? { [rootKey]: input.root } : {}),
    ...(props.unfurl_app_links ? { unfurl_app_links: false } : {}),
  };
  if (
    Array.isArray(schema.required) &&
    schema.required.some((key) => typeof key !== "string" || !Object.hasOwn(args, key))
  ) {
    throw new Error("mcp_send_schema");
  }
  await input.beforeWrite();
  const result = await rpc("tools/call", { name: tool.name, arguments: args });
  const ts = result.isError ? null : readSlackMcpReceipt(result, input.channel);
  if (!ts || ts === input.root) throw new Error("mcp_unverified_receipt");
  return ts;
}

export async function slackMcpSend(input: SlackMcpSendInput): Promise<string> {
  return sendWithSession(input, await openSlackMcpSession(input));
}

/** The server calls this from the per-grant serialized send journal. Reuse only
 * a negotiated stateful session for the same token and fetch implementation.
 * Never retry tools/call after handing off the durable journal write. */
export function createSlackMcpSender(now: () => number): typeof slackMcpSend {
  let cached:
    | {
        readonly token: string;
        readonly request: typeof fetch;
        readonly session: Awaited<ReturnType<typeof openSlackMcpSession>>;
        readonly expires: number;
      }
    | undefined;
  return async (input) => {
    const session =
      cached?.token === input.token &&
      cached.request === input.request &&
      now() < cached.expires
        ? cached.session
        : await openSlackMcpSession(input);
    try {
      const receipt = await sendWithSession(input, session);
      if (session.reusable)
        cached = {
          token: input.token,
          request: input.request,
          session,
          expires: now() + 45_000,
        };
      return receipt;
    } catch (error) {
      cached = undefined;
      throw error;
    }
  };
}
