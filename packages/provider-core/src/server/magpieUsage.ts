import { isProviderDriverKind, type UsageLimitSourceAccount } from "@lynxus-pro/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { isLocalLoopbackHost } from "@lynxus-pro/shared/hostClassification";

const Quota = Schema.Struct({
  provider: Schema.String,
  user: Schema.optional(Schema.String),
  plan: Schema.optional(Schema.String),
  readAt: Schema.optional(Schema.String),
  windows: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      used: Schema.Number,
      resetsAt: Schema.optional(Schema.String),
      unlimited: Schema.optional(Schema.Boolean),
      text: Schema.optional(Schema.Boolean),
    }),
  ),
});
const Quotas = Schema.Struct({ data: Schema.Array(Schema.Unknown) });
const Requests = Schema.Struct({
  rows: Schema.Array(
    Schema.Struct({
      provider: Schema.String,
      providerAccount: Schema.optional(Schema.String),
    }),
  ),
});
const decodeQuota = Schema.decodeUnknownOption(Quota);
const decodeQuotas = Schema.decodeUnknownOption(Quotas);
const decodeRequests = Schema.decodeUnknownOption(Requests);
const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const iso = (value: string | undefined) =>
  value
    ? Option.map(DateTime.make(value), DateTime.formatIso).pipe(Option.getOrUndefined)
    : undefined;

type MagpieAgent = "codex" | "claude" | "grok";

export function magpieUsage(
  quotas: unknown,
  requests: unknown,
  agent: MagpieAgent,
): UsageLimitSourceAccount[] {
  const decodedQuotas = decodeQuotas(quotas);
  if (Option.isNone(decodedQuotas)) return [];
  const decodedRequests = decodeRequests(requests);
  const routed = Option.getOrUndefined(decodedRequests)?.rows.find((row) =>
    row.providerAccount?.trim(),
  );
  const routedId = routed?.providerAccount?.trim().toLowerCase();
  const accounts = new Map<string, UsageLimitSourceAccount | undefined>();
  for (const entry of decodedQuotas.value.data) {
    const decoded = decodeQuota(entry);
    if (Option.isNone(decoded)) continue;
    const quota = decoded.value;
    const account = quota.user?.trim().toLowerCase();
    if (!account) continue;
    const isRouted = quota.provider === routed?.provider && account === routedId;
    if (!isRouted && !(agent === "claude" && quota.provider === "claude")) continue;
    const key = JSON.stringify([quota.provider, account]);
    // Duplicate rows cannot establish a unique subscription for this login.
    accounts.set(key, accounts.has(key) ? undefined : quotaAccount(quota, account));
  }
  return [...accounts.values()].filter((account) => account !== undefined);
}

function quotaAccount(
  quota: typeof Quota.Type,
  account: string,
): UsageLimitSourceAccount | undefined {
  const driver = quota.provider === "claude" ? "claudeAgent" : quota.provider;
  if (!isProviderDriverKind(driver)) return undefined;
  const checkedAt = iso(quota.readAt);
  if (!checkedAt) return undefined;
  const windows = quota.windows.flatMap((window) => {
    if (window.text || window.unlimited || !Number.isFinite(window.used)) return [];
    const name = window.name.trim().toLowerCase();
    const kind =
      name.includes("spending limit") || name.includes("monthly")
        ? ("monthly" as const)
        : name.includes("weekly") || name.includes("7 day")
          ? ("weekly" as const)
          : name.includes("5 hour") || name.includes("5h")
            ? ("session" as const)
            : ("other" as const);
    if (!name) return [];
    const id =
      driver === "claudeAgent"
        ? name === "5 hours"
          ? "five_hour"
          : name === "7 days"
            ? "seven_day"
            : name.startsWith("7 days · ")
              ? "seven_day_" + name.slice("7 days · ".length).replace(/[^a-z0-9]+/g, "_")
              : name
        : name;
    const resetsAt = iso(window.resetsAt);
    return [
      {
        id,
        kind,
        label: window.name,
        usedPercent: Math.min(100, Math.max(0, window.used)),
        ...(resetsAt ? { resetsAt } : {}),
      },
    ];
  });
  if (!windows.length) return undefined;
  return {
    id: account,
    driver,
    ...(account.includes("@") ? { email: account } : {}),
    ...(driver === "codex" &&
    ["ent26", "enterprise", "enterprise_cbp_automation", "enterprise_cbp_usage_based"].includes(
      quota.plan ?? "",
    )
      ? { plan: "ChatGPT Enterprise Subscription" }
      : quota.plan?.trim()
        ? { plan: quota.plan.trim() }
        : {}),
    usageLimits: { checkedAt, windows },
  };
}

export const readMagpieUsage = Effect.fn("MagpieUsage.readUsage")(function* (
  endpoint: string,
  agent: MagpieAgent,
) {
  const url = URL.parse(endpoint);
  if (
    !url ||
    url.protocol !== "http:" ||
    !isLocalLoopbackHost(url.hostname) ||
    url.username ||
    url.password
  )
    return undefined;
  const client = yield* HttpClient.HttpClient;
  const read = (path: string) =>
    client.execute(HttpClientRequest.get(new URL(path, url).href)).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => {
        let bytes = 0;
        return response.stream.pipe(
          Stream.mapEffect((chunk) => {
            bytes += chunk.byteLength;
            return bytes > 1_048_576
              ? Effect.fail(
                  new HttpClientError.DecodeError({
                    request: response.request,
                    response,
                    description: "Magpie response too large",
                  }),
                )
              : Effect.succeed(chunk);
          }),
          Stream.decodeText(),
          Stream.runFold(
            () => "",
            (text, chunk) => text + chunk,
          ),
          Effect.flatMap(decodeJson),
        );
      }),
      Effect.timeout("5 seconds"),
    );
  return yield* Effect.gen(function* () {
    const hello = yield* read("/api/hello");
    if (!hello || typeof hello !== "object" || !("name" in hello) || hello.name !== "magpie")
      return undefined;
    return yield* Effect.all(
      [
        read("/v1/magpie/quotas"),
        read(`/v1/magpie/usage/requests?period=30d&agent=${agent}&via=through&limit=50`).pipe(
          Effect.orElseSucceed(() => undefined),
        ),
      ],
      { concurrency: 2 },
    ).pipe(
      Effect.map(([quotas, requests]) => magpieUsage(quotas, requests, agent)),
      Effect.orElseSucceed(() => []),
    );
  }).pipe(
    Effect.orElseSucceed(() => undefined),
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
  );
});
