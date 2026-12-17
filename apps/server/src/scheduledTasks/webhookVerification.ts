import type { ScheduledTaskWebhookSignature } from "@lynxus-pro/contracts";
import * as Clock from "effect/Clock";
import * as Digest from "effect/crypto/Digest";
import * as Mac from "effect/crypto/Mac";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Hex from "effect/encoding/Hex";
import * as Result from "effect/Result";

const utf8 = (value: string) => new TextEncoder().encode(value);

/** Compares hashes so the comparison does not leak either string's length. */
export const constantTimeEquals = Effect.fn("webhookVerification.constantTimeEquals")(function* (
  a: string,
  b: string,
) {
  const digest = yield* Digest.Digest;
  const [left, right] = yield* Effect.all([
    digest.digest(Digest.sha256, utf8(a)),
    digest.digest(Digest.sha256, utf8(b)),
  ]);
  return Mac.timingSafeEqual(left, right);
});

export const verifyWebhookSignature = Effect.fn("webhookVerification.verifyWebhookSignature")(
  function* (input: {
    readonly signature: ScheduledTaskWebhookSignature;
    readonly secret: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body: Uint8Array;
    readonly receivedAtMillis?: number;
  }) {
    if (input.signature.protocol === "standard-webhooks") {
      const id = input.headers["webhook-id"];
      const timestamp = input.headers["webhook-timestamp"];
      const signatures = input.headers["webhook-signature"];
      if (!id || timestamp === undefined || signatures === undefined || !/^\d+$/.test(timestamp))
        return false;
      const now = input.receivedAtMillis ?? (yield* Clock.currentTimeMillis);
      if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
      const secret = decodeStandardWebhookSecret(input.secret);
      if (secret === null) return false;
      const prefix = utf8(`${id}.${timestamp}.`);
      const message = new Uint8Array(prefix.length + input.body.length);
      message.set(prefix);
      message.set(input.body, prefix.length);
      const mac = yield* Mac.Mac;
      const key = yield* Mac.key(Mac.hmacSha256, secret).pipe(Effect.result);
      if (Result.isFailure(key)) return false;
      for (const entry of signatures.split(/\s+/)) {
        if (!entry.startsWith("v1,")) continue;
        const tag = Base64.decode(entry.slice(3));
        if (
          Result.isSuccess(tag) &&
          (yield* mac
            .verify(key.success, tag.success, message)
            .pipe(Effect.orElseSucceed(() => false)))
        )
          return true;
      }
      return false;
    }
    const received = input.headers[input.signature.header.toLowerCase()];
    if (received === undefined) return false;
    const value = received.trim();
    const prefix = input.signature.prefix;
    if (prefix !== "" && !value.toLowerCase().startsWith(prefix.toLowerCase())) return false;
    const candidate = value.slice(prefix.length);
    const tag =
      input.signature.encoding === "hex"
        ? Hex.decode(candidate.toLowerCase())
        : Base64.decode(candidate);
    if (Result.isFailure(tag)) return false;
    const mac = yield* Mac.Mac;
    return yield* Mac.key(Mac.hmacSha256, utf8(input.secret)).pipe(
      Effect.flatMap((key) => mac.verify(key, tag.success, input.body)),
      Effect.orElseSucceed(() => false),
    );
  },
);

export function decodeStandardWebhookSecret(value: string): Uint8Array | null {
  if (!value.startsWith("whsec_")) return null;
  const decoded = Base64.decode(value.slice("whsec_".length));
  return Result.isSuccess(decoded) && decoded.success.length >= 24 && decoded.success.length <= 64
    ? decoded.success
    : null;
}

export function webhookVerificationChallenge(body: string): string | null {
  try {
    const payload: unknown = JSON.parse(body);
    return typeof payload === "object" &&
      payload !== null &&
      "type" in payload &&
      payload.type === "verification" &&
      "challenge" in payload &&
      typeof payload.challenge === "string" &&
      payload.challenge.length > 0 &&
      payload.challenge.length <= 1024
      ? payload.challenge
      : null;
  } catch {
    return null;
  }
}
