// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off - Desktop OAuth owns a bounded loopback listener.
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { createServer, type Server } from "node:http";
import { AuthRelayConfigureScope, type SlackDotInput } from "@lynxus-pro/contracts";
import type { AuthenticatedSession } from "../auth/EnvironmentAuth.ts";

export function isDesktopSlackDotOwner(
  mode: string,
  session: Pick<AuthenticatedSession, "subject" | "method" | "scopes">,
): boolean {
  return (
    mode === "desktop" &&
    session.subject === "desktop-bootstrap" &&
    (session.method === "browser-session-cookie" ||
      (session.method === "bearer-access-token" &&
        session.scopes.includes(AuthRelayConfigureScope)))
  );
}

const scopes = ["chat:write", "im:read", "im:history"] as const;
const API = "https://slack.com/api/";
const ttl = 5 * 60_000;
const MIN_FRESH = 60_000;
const stateToken = () => randomBytes(32).toString("base64url");
type Authorization = Extract<SlackDotInput, { action: "authorize" }>;
export interface StoredSlackDotGrant {
  readonly clientId: string;
  readonly team: string;
  readonly channel: string;
  readonly dot: string;
  readonly owner: string;
  readonly token: string;
  readonly allowPairedDevices: boolean;
  readonly canUploadFile?: boolean;
  readonly refresh?: string;
  readonly expiresAt?: number;
}
interface GrantStore {
  readonly get: () => Promise<StoredSlackDotGrant | null>;
  readonly set: (grant: StoredSlackDotGrant) => Promise<void>;
  readonly remove: () => Promise<void>;
}
const object = (x: unknown) =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
const credential = (value: unknown): value is string =>
  typeof value === "string" && /^x[a-z0-9.]+-[A-Za-z0-9._~-]+$/.test(value) && value.length <= 4096;
function configValid(input: Pick<Authorization, "clientId" | "team" | "channel" | "dot">) {
  return (
    /^\d{5,24}\.\d{5,24}$/.test(input.clientId) &&
    /^T[A-Z0-9]{5,24}$/.test(input.team) &&
    /^D[A-Z0-9]{5,24}$/.test(input.channel) &&
    /^[UW][A-Z0-9]{5,24}$/.test(input.dot)
  );
}

export function decodeSlackDotGrant(value: unknown): StoredSlackDotGrant | null {
  const x = object(value);
  if (
    typeof x.clientId !== "string" ||
    typeof x.team !== "string" ||
    typeof x.dot !== "string" ||
    typeof x.channel !== "string" ||
    typeof x.owner !== "string" ||
    !/^[UW][A-Z0-9]{5,24}$/.test(x.owner) ||
    x.owner === x.dot ||
    !credential(x.token) ||
    typeof x.allowPairedDevices !== "boolean"
  )
    return null;
  const result: StoredSlackDotGrant = {
    clientId: x.clientId,
    team: x.team,
    channel: x.channel,
    dot: x.dot,
    owner: x.owner,
    token: x.token,
    allowPairedDevices: x.allowPairedDevices,
    ...(x.canUploadFile === true ? { canUploadFile: true } : {}),
    ...(credential(x.refresh) ? { refresh: x.refresh } : {}),
    ...(typeof x.expiresAt === "number" && Number.isFinite(x.expiresAt)
      ? { expiresAt: x.expiresAt }
      : {}),
  };
  return configValid(result) ? result : null;
}

export function makeDesktopSlackDotAuthorization(
  store: GrantStore,
  options: { readonly request?: typeof fetch; readonly port?: number } = {},
) {
  const request = options.request ?? fetch;
  const port = options.port ?? 43192;
  let phase: "authorizing" | "failed" | "ready" | undefined;
  let server: Server | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lease = 0;
  let refreshing: Promise<StoredSlackDotGrant | null> | undefined;

  function closeListener() {
    clearTimeout(timer);
    server?.close();
    server = null;
  }
  async function api(method: string, fields: Record<string, string>, token?: string) {
    const res = await request(API + method, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      ...(token ? { headers: { Authorization: "Bearer " + token } } : {}),
      body: new URLSearchParams(fields),
    });
    const value = object(await res.json());
    if (!res.ok || value.ok !== true) throw new Error("slack_authorization_failed");
    return value;
  }
  async function verify(input: Authorization, response: Record<string, unknown>) {
    const user = object(response.authed_user);
    const rawScope = typeof user.scope === "string" ? user.scope : "";
    if (
      object(response.team).id !== input.team ||
      !credential(user.access_token) ||
      !scopes.every((scope) => rawScope.split(",").includes(scope)) ||
      typeof user.id !== "string" ||
      user.id === input.dot
    )
      throw new Error("slack_identity");
    const auth = await api("auth.test", {}, user.access_token);
    if (auth.team_id !== input.team || auth.user_id !== user.id || auth.bot_id)
      throw new Error("slack_identity");
    const info = await api("conversations.info", { channel: input.channel }, user.access_token);
    const dm = object(info.channel);
    if (dm.id !== input.channel || dm.is_im !== true || dm.user !== input.dot)
      throw new Error("slack_target");
    const grant = decodeSlackDotGrant({
      clientId: input.clientId,
      team: input.team,
      channel: input.channel,
      dot: input.dot,
      owner: user.id,
      token: user.access_token,
      allowPairedDevices: input.allowPairedDevices,
      canUploadFile: rawScope.split(",").includes("files:write"),
      refresh: user.refresh_token,
      expiresAt:
        typeof user.expires_in === "number" ? Date.now() + user.expires_in * 1000 : undefined,
    });
    if (!grant) throw new Error("slack_identity");
    return grant;
  }
  return {
    phase: () => phase,
    async start(input: Authorization): Promise<string> {
      if (phase === "authorizing") throw new Error("already_authorizing");
      if (!configValid(input)) throw new Error("invalid_slack_configuration");
      const id = ++lease;
      closeListener();
      phase = "authorizing";
      const verifier = stateToken();
      const state = stateToken();
      let used = false;
      let redirect = "";
      const listener = createServer(async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
        const done = (code: number, body: string) => {
          res.statusCode = code;
          res.end(body);
        };
        if (
          !redirect ||
          req.method !== "GET" ||
          req.headers.host !== new URL(redirect).host ||
          !req.url?.startsWith("/slack/callback?")
        )
          return done(404, "Not found");
        const target = new URL(req.url, redirect);
        const value = target.searchParams.get("state");
        if (
          id !== lease ||
          used ||
          !value ||
          !/^[A-Za-z0-9_-]{43}$/.test(value) ||
          !timingSafeEqual(Buffer.from(value), Buffer.from(state))
        )
          return done(403, "Authorization expired or invalid.");
        used = true;
        try {
          const code = target.searchParams.get("code");
          if (!code || target.searchParams.has("error")) throw new Error("slack_denied");
          const exchanged = await api("oauth.v2.access", {
            client_id: input.clientId,
            code,
            code_verifier: verifier,
            redirect_uri: redirect,
          });
          const grant = await verify(input, exchanged);
          if (id !== lease) throw new Error("expired");
          await store.set(grant);
          if (id !== lease) return done(403, "Authorization expired.");
          phase = "ready";
          done(200, "授权完成，可以返回灵枢 Pro。");
        } catch {
          if (id === lease) phase = "failed";
          done(400, "授权未完成，请返回灵枢 Pro。");
        } finally {
          if (id === lease) closeListener();
        }
      });
      listener.requestTimeout = 15000;
      listener.headersTimeout = 5000;
      server = listener;
      try {
        await new Promise<void>((resolve, reject) => {
          listener.once("error", reject);
          listener.listen(port, "127.0.0.1", resolve);
        });
      } catch (error) {
        phase = "failed";
        closeListener();
        throw error;
      }
      const bound = listener.address();
      if (!bound || typeof bound === "string") {
        closeListener();
        throw new Error("loopback_unavailable");
      }
      redirect = "http://localhost:" + bound.port + "/slack/callback";
      timer = setTimeout(() => {
        if (id === lease) {
          ++lease;
          phase = "failed";
          closeListener();
        }
      }, ttl);
      timer.unref();
      const url = new URL("https://slack.com/oauth/v2/authorize");
      url.search = new URLSearchParams({
        client_id: input.clientId,
        scope: "",
        user_scope: [
          ...scopes,
          ...(input.includeMedia ? ["files:read", "users:read"] : []),
          "files:write",
        ].join(","),
        team: input.team,
        redirect_uri: redirect,
        state,
        code_challenge_method: "S256",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      }).toString();
      return url.href;
    },
    async getGrant(): Promise<StoredSlackDotGrant | null> {
      const saved = await store.get();
      if (!saved || !saved.expiresAt || saved.expiresAt - Date.now() >= MIN_FRESH) return saved;
      if (!saved.refresh) return null;
      if (refreshing) return refreshing;
      const refresh = saved.refresh;
      const marker = lease;
      refreshing = (async () => {
        try {
          const renewed = await api("oauth.v2.access", {
            grant_type: "refresh_token",
            refresh_token: refresh,
            client_id: saved.clientId,
          });
          const user = object(renewed.authed_user ?? renewed);
          const updated = decodeSlackDotGrant({
            ...saved,
            token: user.access_token,
            refresh: user.refresh_token,
            expiresAt:
              typeof user.expires_in === "number" ? Date.now() + user.expires_in * 1000 : undefined,
          });
          if (!updated || marker !== lease) return null;
          const who = await api("auth.test", {}, updated.token);
          if (who.user_id !== saved.owner || who.team_id !== saved.team || marker !== lease)
            return null;
          await store.set(updated);
          return updated;
        } catch {
          return null;
        } finally {
          refreshing = undefined;
        }
      })();
      return refreshing;
    },
    cancel() {
      ++lease;
      closeListener();
      phase = undefined;
    },
    async disconnect() {
      ++lease;
      closeListener();
      phase = undefined;
      await store.remove();
    },
  };
}
