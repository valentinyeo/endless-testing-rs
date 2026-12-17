import { Data, DateTime, Effect, Match, Schema } from "effect";
import { Hex } from "effect/encoding";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import type {
  CloudflareD1Database,
  CloudflareD1PreparedStatement,
  CloudflareWorkerEnv,
} from "./cloudflare-env.js";

export type BillingInterval = "annual" | "monthly";

export interface CheckoutSessionInput {
  readonly billing: BillingInterval;
  readonly email: string;
  readonly origin: string;
  readonly userId: string;
}

export interface StripeWebhookResult {
  readonly handled: boolean;
  readonly status: 200 | 400 | 500;
}

interface StripeCheckoutCredentials {
  readonly priceId: string;
  readonly secretKey: string;
}

interface ParsedStripeSignature {
  readonly signatures: readonly string[];
  readonly timestamp: number;
}

class StripeBillingError extends Data.TaggedError("StripeBillingError")<{
  readonly detail: string;
  readonly kind: "checkout" | "crypto" | "store" | "webhook";
}> {}

const STRIPE_CHECKOUT_ENDPOINT = "https://api.stripe.com/v1/checkout/sessions";

const WEBHOOK_TOLERANCE_SECONDS = 300;

const TRIAL_PERIOD_DAYS = "7";

const TIMESTAMP_PATTERN = /^\d+$/u;

const HEX_SIGNATURE_PATTERN = /^[0-9a-f]+$/iu;

const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);

const textEncoder = new TextEncoder();

const CheckoutSessionResponseSchema = Schema.Struct({
  url: Schema.String,
});

const StripeEventObjectSchema = Schema.Struct({
  client_reference_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  customer: Schema.optionalKey(Schema.NullOr(Schema.String)),
  customer_email: Schema.optionalKey(Schema.NullOr(Schema.String)),
  status: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const StripeWebhookEventSchema = Schema.Struct({
  data: Schema.Struct({
    object: StripeEventObjectSchema,
  }),
  type: Schema.String,
});

const StripeWebhookEventJson = Schema.fromJsonString(StripeWebhookEventSchema);

type StripeEventObject = typeof StripeEventObjectSchema.Type;

type StripeWebhookEvent = typeof StripeWebhookEventSchema.Type;

const invalidWebhookResult: StripeWebhookResult = {
  handled: false,
  status: 400,
};

const failedWebhookResult: StripeWebhookResult = {
  handled: false,
  status: 500,
};

const okWebhookResult = (handled: boolean): StripeWebhookResult => ({
  handled,
  status: 200,
});

const resolveStripeCheckoutCredentials = (
  env: CloudflareWorkerEnv | null,
  billing: BillingInterval
): StripeCheckoutCredentials | null => {
  const secretKey = (env?.STRIPE_SECRET_KEY ?? "").trim();

  const rawPrice =
    billing === "monthly"
      ? env?.STRIPE_PRICE_MONTHLY
      : env?.STRIPE_PRICE_ANNUAL;

  const priceId = (rawPrice ?? "").trim();

  if (secretKey.length === 0 || priceId.length === 0) {
    return null;
  }

  return { priceId, secretKey };
};

export const createTrialCheckoutSession = (
  env: CloudflareWorkerEnv | null,
  input: CheckoutSessionInput
): Effect.Effect<string | null> => {
  const credentials = resolveStripeCheckoutCredentials(env, input.billing);

  if (credentials === null) {
    return Effect.succeed(null);
  }

  const origin = input.origin.replace(/\/+$/u, "");

  return Effect.gen(function* createTrialCheckoutSessionEffect() {
    const client = yield* HttpClient.HttpClient;

    const form = new URLSearchParams({
      cancel_url: `${origin}/?notice=checkout_cancelled`,
      client_reference_id: input.userId,
      customer_email: input.email,
      "line_items[0][price]": credentials.priceId,
      "line_items[0][quantity]": "1",
      mode: "subscription",
      "subscription_data[trial_period_days]": TRIAL_PERIOD_DAYS,
      success_url: `${origin}/app?notice=subscribed`,
    });

    const request = HttpClientRequest.post(STRIPE_CHECKOUT_ENDPOINT).pipe(
      HttpClientRequest.setHeaders({
        Authorization: `Bearer ${credentials.secretKey}`,
      }),
      HttpClientRequest.bodyText(
        form.toString(),
        "application/x-www-form-urlencoded"
      )
    );

    const response = yield* client.execute(request);

    if (response.status >= 300) {
      return yield* new StripeBillingError({
        detail: String(response.status),
        kind: "checkout",
      });
    }

    const payload = yield* response.json;

    const decoded = yield* Schema.decodeUnknownEffect(
      CheckoutSessionResponseSchema
    )(payload);

    return decoded.url;
  }).pipe(
    Effect.tapError(Effect.logError),
    Effect.orElseSucceed(() => null),
    Effect.provide(FetchHttpClient.layer)
  );
};

const parseStripeSignatureHeader = (
  header: string
): ParsedStripeSignature | null => {
  let timestampText: string | null = null;
  const signatures: string[] = [];

  for (const segment of header.split(",")) {
    const separator = segment.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const key = segment.slice(0, separator).trim();
    const value = segment.slice(separator + 1).trim();

    if (key === "t" && value.length > 0) {
      timestampText = value;
    } else if (key === "v1" && HEX_SIGNATURE_PATTERN.test(value)) {
      signatures.push(value.toLowerCase());
    }
  }

  if (
    timestampText === null ||
    !TIMESTAMP_PATTERN.test(timestampText) ||
    signatures.length === 0
  ) {
    return null;
  }

  const timestamp = Number(timestampText);

  if (!Number.isSafeInteger(timestamp)) {
    return null;
  }

  return { signatures, timestamp };
};

const constantTimeHexEqual = (left: string, right: string): boolean => {
  if (left.length !== right.length) {
    return false;
  }

  let mismatches = 0;

  for (let index = 0; index < left.length; index += 1) {
    if (left.codePointAt(index) !== right.codePointAt(index)) {
      mismatches += 1;
    }
  }

  return mismatches === 0;
};

export const computeStripeWebhookSignature = (
  payload: string,
  timestamp: number,
  secret: string
): Effect.Effect<string, StripeBillingError> =>
  Effect.gen(function* computeStripeWebhookSignatureEffect() {
    const signingKey = yield* Effect.tryPromise({
      catch: () =>
        new StripeBillingError({
          detail: "stripe.hmac.importKey",
          kind: "crypto",
        }),
      try: () =>
        globalThis.crypto.subtle.importKey(
          "raw",
          textEncoder.encode(secret),
          { hash: "SHA-256", name: "HMAC" },
          false,
          ["sign"]
        ),
    });

    const signedPayload = `${timestamp}.${payload}`;

    const signature = yield* Effect.tryPromise({
      catch: () =>
        new StripeBillingError({ detail: "stripe.hmac.sign", kind: "crypto" }),
      try: () =>
        globalThis.crypto.subtle.sign(
          "HMAC",
          signingKey,
          textEncoder.encode(signedPayload)
        ),
    });

    return Hex.encode(new Uint8Array(signature));
  });

export const verifyStripeWebhookSignature = (
  payload: string,
  header: string,
  secret: string,
  nowSec: number
): Effect.Effect<boolean> => {
  const trimmedSecret = secret.trim();
  const parsed = parseStripeSignatureHeader(header);

  if (
    trimmedSecret.length === 0 ||
    parsed === null ||
    !Number.isFinite(nowSec) ||
    Math.abs(nowSec - parsed.timestamp) > WEBHOOK_TOLERANCE_SECONDS
  ) {
    return Effect.succeed(false);
  }

  return computeStripeWebhookSignature(
    payload,
    parsed.timestamp,
    trimmedSecret
  ).pipe(
    Effect.map((expectedHex) => {
      let matched = false;

      for (const candidate of parsed.signatures) {
        if (constantTimeHexEqual(expectedHex, candidate)) {
          matched = true;
        }
      }

      return matched;
    }),
    Effect.tapError(Effect.logError),
    Effect.orElseSucceed(() => false)
  );
};

const executeRun = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<void, StripeBillingError> =>
  Effect.tryPromise({
    catch: () => new StripeBillingError({ detail: operation, kind: "store" }),
    try: () => statement.run(),
  }).pipe(Effect.asVoid);

const applyCheckoutCompleted = (
  db: CloudflareD1Database,
  object: StripeEventObject,
  nowMs: number
): Effect.Effect<boolean, StripeBillingError> => {
  const userId = (object.client_reference_id ?? "").trim();
  const customerId = (object.customer ?? "").trim();
  const email = (object.customer_email ?? "").trim().toLowerCase();
  const customerParam = customerId.length > 0 ? customerId : null;

  if (userId.length > 0) {
    return executeRun(
      db
        .prepare(
          "UPDATE user SET plan = 'pro', stripe_customer_id = COALESCE(?, stripe_customer_id), updated_at = ? WHERE id = ?"
        )
        .bind(customerParam, nowMs, userId),
      "d1.stripeCheckoutById"
    ).pipe(Effect.as(true));
  }

  if (email.length > 0) {
    return executeRun(
      db
        .prepare(
          "UPDATE user SET plan = 'pro', stripe_customer_id = COALESCE(?, stripe_customer_id), updated_at = ? WHERE lower(email) = ?"
        )
        .bind(customerParam, nowMs, email),
      "d1.stripeCheckoutByEmail"
    ).pipe(Effect.as(true));
  }

  return Effect.succeed(false);
};

const applySubscriptionUpdated = (
  db: CloudflareD1Database,
  object: StripeEventObject,
  nowMs: number
): Effect.Effect<boolean, StripeBillingError> => {
  const customerId = (object.customer ?? "").trim();

  if (customerId.length === 0) {
    return Effect.succeed(false);
  }

  const status = (object.status ?? "").trim().toLowerCase();
  const plan = ACTIVE_SUBSCRIPTION_STATUSES.has(status) ? "pro" : "free";

  return executeRun(
    db
      .prepare(
        "UPDATE user SET plan = ?, updated_at = ? WHERE stripe_customer_id = ?"
      )
      .bind(plan, nowMs, customerId),
    "d1.stripeSubscriptionUpdated"
  ).pipe(Effect.as(true));
};

const applySubscriptionDeleted = (
  db: CloudflareD1Database,
  object: StripeEventObject,
  nowMs: number
): Effect.Effect<boolean, StripeBillingError> => {
  const customerId = (object.customer ?? "").trim();

  if (customerId.length === 0) {
    return Effect.succeed(false);
  }

  return executeRun(
    db
      .prepare(
        "UPDATE user SET plan = 'free', updated_at = ? WHERE stripe_customer_id = ?"
      )
      .bind(nowMs, customerId),
    "d1.stripeSubscriptionDeleted"
  ).pipe(Effect.as(true));
};

const applyEventToDatabase = (
  db: CloudflareD1Database,
  event: StripeWebhookEvent,
  nowMs: number
): Effect.Effect<boolean, StripeBillingError> =>
  Match.value(event.type).pipe(
    Match.when("checkout.session.completed", () =>
      applyCheckoutCompleted(db, event.data.object, nowMs)
    ),
    Match.when("customer.subscription.updated", () =>
      applySubscriptionUpdated(db, event.data.object, nowMs)
    ),
    Match.when("customer.subscription.deleted", () =>
      applySubscriptionDeleted(db, event.data.object, nowMs)
    ),
    Match.orElse(() => Effect.succeed(false))
  );

export const applyStripeWebhookEvent = (
  env: CloudflareWorkerEnv | null,
  rawPayload: string,
  signatureHeader: string
): Effect.Effect<StripeWebhookResult> =>
  Effect.gen(function* applyStripeWebhookEventEffect() {
    const webhookSecret = (env?.STRIPE_WEBHOOK_SECRET ?? "").trim();

    if (webhookSecret.length === 0 || signatureHeader.trim().length === 0) {
      return yield* new StripeBillingError({
        detail: "missing_secret",
        kind: "webhook",
      });
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
    const nowSec = Math.floor(nowMs / 1000);

    const valid = yield* verifyStripeWebhookSignature(
      rawPayload,
      signatureHeader,
      webhookSecret,
      nowSec
    );

    if (!valid) {
      return yield* new StripeBillingError({
        detail: "invalid_signature",
        kind: "webhook",
      });
    }

    const event = yield* Schema.decodeUnknownEffect(StripeWebhookEventJson)(
      rawPayload
    ).pipe(
      Effect.tapError(Effect.logError),
      Effect.mapError(
        () =>
          new StripeBillingError({
            detail: "invalid_payload",
            kind: "webhook",
          })
      )
    );

    const db = env?.DB;

    if (db === undefined) {
      return okWebhookResult(false);
    }

    const handled = yield* applyEventToDatabase(db, event, nowMs);

    return okWebhookResult(handled);
  }).pipe(
    Effect.catchTag("StripeBillingError", (failure) =>
      failure.kind === "store"
        ? Effect.logError(
            `Stripe webhook store write failed (${failure.detail})`
          ).pipe(Effect.as(failedWebhookResult))
        : Effect.succeed(invalidWebhookResult)
    )
  );
