import { expect, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { TestClock } from "effect/testing";

import { handleRequest } from "../src/entry.server.js";
import type {
  CloudflareD1Database,
  CloudflareD1PreparedStatement,
  CloudflareWorkerEnv,
} from "../src/server/cloudflare-env.js";
import {
  applyStripeWebhookEvent,
  computeStripeWebhookSignature,
  createTrialCheckoutSession,
  verifyStripeWebhookSignature,
} from "../src/server/stripe-billing.js";

interface RecordedStatement {
  readonly query: string;
  readonly values: readonly unknown[];
}

interface SessionRow {
  readonly email: string;
  readonly expires_at: number;
  readonly name: string;
  readonly token: string;
  readonly user_id: string;
}

const WEBHOOK_SECRET = "stripe_test_webhook_secret";

const DASH_ORIGIN = "https://dash.endlesstesting.ai";

const USER_ID = "user-billing-1";

const CUSTOMER_ID = "cus_test_12345";

const USER_EMAIL = "founder@example.net";

const activeSession: SessionRow = {
  email: USER_EMAIL,
  expires_at: Number.MAX_SAFE_INTEGER,
  name: "Founder",
  token: "ses-billing-active",
  user_id: USER_ID,
};

const statementOf = (
  query: string,
  values: readonly unknown[],
  statements: RecordedStatement[],
  sessions: readonly SessionRow[]
): CloudflareD1PreparedStatement => ({
  all: () => Promise.resolve({ results: [] }),
  bind: (...next) =>
    statementOf(query, [...values, ...next], statements, sessions),
  first: () =>
    Promise.resolve(
      query.includes("FROM session") ? (sessions.at(0) ?? null) : null
    ),
  run: () => {
    statements.push({ query, values });

    return Promise.resolve({ success: true });
  },
});

const mockBillingDb = (
  statements: RecordedStatement[],
  sessions: readonly SessionRow[] = []
): CloudflareD1Database => ({
  prepare: (query) => statementOf(query, [], statements, sessions),
});

const signHeader = (
  payload: string,
  timestamp: number,
  secret: string
): Effect.Effect<string> =>
  computeStripeWebhookSignature(payload, timestamp, secret).pipe(
    Effect.map((digest) => `t=${timestamp},v1=${digest}`),
    Effect.orDie
  );

it.effect(
  "verifies valid Stripe HMAC-SHA256 signatures and rejects tampered or expired payloads",
  () =>
    Effect.gen(function* webhookSignatureChecks() {
      const payload = JSON.stringify({
        data: { object: { client_reference_id: USER_ID } },
        type: "checkout.session.completed",
      });

      const nowSec = 1_700_000_500;
      const freshTimestamp = nowSec - 120;
      const expiredTimestamp = nowSec - 301;
      const futureTimestamp = nowSec + 301;

      const validHeader = yield* signHeader(
        payload,
        freshTimestamp,
        WEBHOOK_SECRET
      );

      const rotatedHeader = `t=${freshTimestamp},v1=0000000000000000000000000000000000000000000000000000000000000000,${validHeader.slice(validHeader.indexOf("v1="))}`;

      const expiredHeader = yield* signHeader(
        payload,
        expiredTimestamp,
        WEBHOOK_SECRET
      );

      const futureHeader = yield* signHeader(
        payload,
        futureTimestamp,
        WEBHOOK_SECRET
      );

      const valid = yield* verifyStripeWebhookSignature(
        payload,
        validHeader,
        WEBHOOK_SECRET,
        nowSec
      );

      const rotatedValid = yield* verifyStripeWebhookSignature(
        payload,
        rotatedHeader,
        WEBHOOK_SECRET,
        nowSec
      );

      const tampered = yield* verifyStripeWebhookSignature(
        `${payload} `,
        validHeader,
        WEBHOOK_SECRET,
        nowSec
      );

      const wrongSecret = yield* verifyStripeWebhookSignature(
        payload,
        validHeader,
        "other_secret",
        nowSec
      );

      const expired = yield* verifyStripeWebhookSignature(
        payload,
        expiredHeader,
        WEBHOOK_SECRET,
        nowSec
      );

      const futureExpired = yield* verifyStripeWebhookSignature(
        payload,
        futureHeader,
        WEBHOOK_SECRET,
        nowSec
      );

      expect(valid).toBe(true);
      expect(rotatedValid).toBe(true);
      expect(tampered).toBe(false);
      expect(wrongSecret).toBe(false);
      expect(expired).toBe(false);
      expect(futureExpired).toBe(false);
    })
);

it.effect(
  "applyStripeWebhookEvent upgrades user to pro on checkout completion and downgrades to free on deletion",
  () =>
    Effect.gen(function* webhookPlanUpdates() {
      const statements: RecordedStatement[] = [];

      const env: CloudflareWorkerEnv = {
        DB: mockBillingDb(statements),
        STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      };

      const nowSec = Math.floor(
        DateTime.toEpochMillis(yield* DateTime.now) / 1000
      );

      const checkoutPayload = JSON.stringify({
        data: {
          object: {
            client_reference_id: USER_ID,
            customer: CUSTOMER_ID,
            customer_email: USER_EMAIL,
          },
        },
        type: "checkout.session.completed",
      });

      const checkoutHeader = yield* signHeader(
        checkoutPayload,
        nowSec,
        WEBHOOK_SECRET
      );

      const checkoutResult = yield* applyStripeWebhookEvent(
        env,
        checkoutPayload,
        checkoutHeader
      );

      const updatePayload = JSON.stringify({
        data: {
          object: {
            customer: CUSTOMER_ID,
            status: "trialing",
          },
        },
        type: "customer.subscription.updated",
      });

      const updateHeader = yield* signHeader(
        updatePayload,
        nowSec,
        WEBHOOK_SECRET
      );

      const updateResult = yield* applyStripeWebhookEvent(
        env,
        updatePayload,
        updateHeader
      );

      const deletedPayload = JSON.stringify({
        data: {
          object: {
            customer: CUSTOMER_ID,
            status: "canceled",
          },
        },
        type: "customer.subscription.deleted",
      });

      const deletedHeader = yield* signHeader(
        deletedPayload,
        nowSec,
        WEBHOOK_SECRET
      );

      const deletedResult = yield* applyStripeWebhookEvent(
        env,
        deletedPayload,
        deletedHeader
      );

      const rejected = yield* applyStripeWebhookEvent(
        env,
        deletedPayload,
        "t=0,v1=deadbeef"
      );

      const missingSecret = yield* applyStripeWebhookEvent(
        { DB: mockBillingDb(statements) },
        deletedPayload,
        deletedHeader
      );

      expect(checkoutResult).toStrictEqual({ handled: true, status: 200 });
      expect(updateResult).toStrictEqual({ handled: true, status: 200 });
      expect(deletedResult).toStrictEqual({ handled: true, status: 200 });
      expect(rejected).toStrictEqual({ handled: false, status: 400 });
      expect(missingSecret).toStrictEqual({ handled: false, status: 400 });

      const checkoutSql = statements.find((statement) =>
        statement.query.includes("SET plan = 'pro'")
      );

      const updatedSql = statements.find((statement) =>
        statement.query.includes("SET plan = ?, updated_at = ?")
      );

      const deletedSql = statements.find((statement) =>
        statement.query.includes("SET plan = 'free'")
      );

      expect(checkoutSql?.values).toStrictEqual([
        CUSTOMER_ID,
        expect.any(Number),
        USER_ID,
      ]);
      expect(updatedSql?.values).toStrictEqual([
        "pro",
        expect.any(Number),
        CUSTOMER_ID,
      ]);
      expect(deletedSql?.values).toStrictEqual([
        expect.any(Number),
        CUSTOMER_ID,
      ]);
    })
);

it.effect(
  "checkout session returns null cleanly when Stripe secrets are unset",
  () =>
    Effect.gen(function* unconfiguredCheckout() {
      const url = yield* createTrialCheckoutSession(
        {},
        {
          billing: "annual",
          email: USER_EMAIL,
          origin: DASH_ORIGIN,
          userId: USER_ID,
        }
      );

      expect(url).toBeNull();
    })
);

it.effect(
  "POST /app/actions/checkout enforces auth and redirects to billing_unconfigured when keys are unset",
  () =>
    Effect.gen(function* checkoutActionRoute() {
      const statements: RecordedStatement[] = [];

      const env: CloudflareWorkerEnv = {
        BETTER_AUTH_SECRET: "test-auth-secret",
        DB: mockBillingDb(statements, [activeSession]),
      };

      const unauthenticated = yield* Effect.promise(() =>
        handleRequest(
          new Request(`${DASH_ORIGIN}/app/actions/checkout`, {
            body: new URLSearchParams({ billing: "annual" }),
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              Origin: DASH_ORIGIN,
            },
            method: "POST",
          }),
          env
        )
      );

      const authenticated = yield* Effect.promise(() =>
        handleRequest(
          new Request(`${DASH_ORIGIN}/app/actions/checkout`, {
            body: new URLSearchParams({ billing: "annual" }),
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              Cookie: `et_session=${activeSession.token}`,
              Origin: DASH_ORIGIN,
            },
            method: "POST",
          }),
          env
        )
      );

      expect(unauthenticated.status).toBe(401);
      expect(authenticated.status).toBe(303);
      expect(authenticated.headers.get("Location")).toBe(
        "/app?notice=billing_unconfigured"
      );
    })
);

it.effect(
  "POST /api/billing/webhook rejects invalid signatures and accepts signed Stripe events",
  () =>
    Effect.gen(function* webhookHttpRoute() {
      const statements: RecordedStatement[] = [];

      const env: CloudflareWorkerEnv = {
        DB: mockBillingDb(statements),
        STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      };

      const payload = JSON.stringify({
        data: {
          object: {
            client_reference_id: USER_ID,
            customer: CUSTOMER_ID,
          },
        },
        type: "checkout.session.completed",
      });

      const rejected = yield* Effect.promise(() =>
        handleRequest(
          new Request(`${DASH_ORIGIN}/api/billing/webhook`, {
            body: payload,
            headers: { "Stripe-Signature": "t=0,v1=bad" },
            method: "POST",
          }),
          env
        )
      );

      const liveNowSec = Math.floor(
        DateTime.toEpochMillis(yield* TestClock.withLive(DateTime.now)) / 1000
      );

      const header = yield* signHeader(payload, liveNowSec, WEBHOOK_SECRET);

      const accepted = yield* Effect.promise(() =>
        handleRequest(
          new Request(`${DASH_ORIGIN}/api/billing/webhook`, {
            body: payload,
            headers: { "Stripe-Signature": header },
            method: "POST",
          }),
          env
        )
      );

      expect(rejected.status).toBe(400);
      expect(accepted.status).toBe(200);
      expect(
        statements.some((statement) =>
          statement.query.includes("SET plan = 'pro'")
        )
      ).toBe(true);
    })
);
