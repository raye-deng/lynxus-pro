import type { SlackDotInput, SlackDotResult } from "@lynxus-pro/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { ServerSecretStore, SecretStoreError } from "../auth/ServerSecretStore.ts";
import {
  decodeSlackDotGrant,
  makeDesktopSlackDotAuthorization,
  type StoredSlackDotGrant,
} from "./DesktopSlackDotAuthorization.ts";
import { makeSlackDotService, readSlackDotConfig } from "./SlackDotService.ts";

const VAULT_KEY = "slack-dot-desktop-grant-v1";
const blank = (status: SlackDotResult["status"]): SlackDotResult => ({
  status,
  threads: [],
  messages: [],
});
const instances = new Map<string, ReturnType<typeof makeRuntime>>();

function makeRuntime(stateDir: string, store: ServerSecretStore["Service"]) {
  let serial: Promise<unknown> = Promise.resolve();
  const locked = <A>(effect: Effect.Effect<A, SecretStoreError>): Promise<A> => {
    const job = serial.then(() => Effect.runPromise(effect));
    serial = job.catch(() => undefined);
    return job;
  };
  const oauth = makeDesktopSlackDotAuthorization({
    get: async () => {
      const existing = await locked(store.get(VAULT_KEY));
      return Option.match(existing, {
        onNone: () => null,
        onSome: (bytes) => {
          try {
            return decodeSlackDotGrant(JSON.parse(new TextDecoder().decode(bytes)));
          } catch {
            return null;
          }
        },
      });
    },
    set: (grant) => locked(store.set(VAULT_KEY, new TextEncoder().encode(JSON.stringify(grant)))),
    remove: () => locked(store.remove(VAULT_KEY)),
  });
  let cached: { key: string; service: ReturnType<typeof makeSlackDotService> } | undefined;
  function serviceFor(grant: StoredSlackDotGrant) {
    const key = JSON.stringify([
      grant.team,
      grant.owner,
      grant.dot,
      grant.channel,
      grant.token,
      grant.canUploadFile ?? false,
    ]);
    if (cached?.key === key) return cached.service;
    const service = makeSlackDotService({
      config: {
        token: grant.token,
        owner: grant.owner,
        dot: grant.dot,
        team: grant.team,
        channel: grant.channel,
        subject: "desktop-vault",
        canUploadFile: grant.canUploadFile ?? false,
      },
      stateDir,
    });
    cached = { key, service };
    return service;
  }
  const legacy = makeSlackDotService({ stateDir, config: readSlackDotConfig(process.env) });
  return {
    async dispatch(
      session: {
        readonly subject: string;
        readonly desktopOwner: boolean;
        readonly trustedFullAccess: boolean;
      },
      input: SlackDotInput,
    ): Promise<SlackDotResult> {
      try {
        if (input.action === "authorize") {
          if (!session.desktopOwner) return blank("denied");
          return {
            ...blank("unconfigured"),
            authorization: "authorizing",
            authorizationUrl: await oauth.start(input),
          };
        }
        if (input.action === "cancel-authorization") {
          if (!session.desktopOwner) return blank("denied");
          oauth.cancel();
          return blank("unconfigured");
        }
        if (input.action === "disconnect") {
          if (!session.desktopOwner) return blank("denied");
          cached = undefined;
          await oauth.disconnect();
          return blank("unconfigured");
        }
        if (!session.desktopOwner && !session.trustedFullAccess) return blank("denied");
        const grant = await oauth.getGrant();
        if (grant) {
          if (!session.desktopOwner && !grant.allowPairedDevices) return blank("denied");
          const response = await serviceFor(grant).dispatch("desktop-vault", input);
          return session.desktopOwner
            ? { ...response, authorization: oauth.phase() ?? "ready" }
            : response;
        }
        const fallback = await legacy.dispatch(session.subject, input);
        const phase = oauth.phase();
        return session.desktopOwner && phase ? { ...fallback, authorization: phase } : fallback;
      } catch {
        const phase = oauth.phase();
        return session.desktopOwner && phase
          ? { ...blank("unavailable"), authorization: phase }
          : blank("unavailable");
      }
    },
  };
}

export function slackDotRuntimeFor(stateDir: string, store: ServerSecretStore["Service"]) {
  const old = instances.get(stateDir);
  if (old) return old;
  const runtime = makeRuntime(stateDir, store);
  instances.set(stateDir, runtime);
  return runtime;
}
