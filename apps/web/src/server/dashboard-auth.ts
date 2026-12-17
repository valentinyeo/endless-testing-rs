import { Data, DateTime, Effect, Schema } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import type {
  CloudflareD1PreparedStatement,
  CloudflareWorkerEnv,
} from "./cloudflare-env.js";
import { renderDocument } from "./document.js";
import type { EffectUiAssets } from "./document.js";

export const SESSION_COOKIE_NAME = "et_session";

const SESSION_TTL_MS = 30 * 86_400_000;

const SESSION_MAX_AGE_SECONDS = 2_592_000;

const CODE_TTL_MS = 600_000;

const RESEND_ENDPOINT = "https://api.resend.com/emails";

const LOGIN_SENDER = "Endless Testing <login@endlesstesting.ai>";

const LOGIN_CANONICAL_URL = "https://dash.endlesstesting.ai/login";

const SIX_DIGIT_CODE = /^\d{6}$/u;

const SESSION_QUERY =
  "SELECT s.token, s.user_id, s.expires_at, u.email, u.name FROM session s JOIN user u ON s.user_id = u.id WHERE s.token = ? LIMIT 1";

const USER_QUERY =
  "SELECT id, email, name FROM user WHERE lower(email) = ? LIMIT 1";

const LATEST_CODE_QUERY =
  "SELECT id, identifier, value, expires_at FROM verification WHERE identifier = ? ORDER BY created_at DESC LIMIT 1";

const INSERT_CODE =
  "INSERT INTO verification (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)";

const INSERT_SESSION =
  "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)";

const SENT_MESSAGE =
  "If an account exists for that email, a 6-digit sign-in code was sent.";

export interface AuthenticatedSession {
  readonly email: string;
  readonly isAdmin: boolean;
  readonly name: string;
  readonly token: string;
  readonly userId: string;
}

export interface LoginCodeResult {
  readonly delivered: boolean;
  readonly message: string;
}

export interface LoginDocumentOptions {
  readonly email?: string;
  readonly error?: string;
  readonly notice?: string;
  readonly step?: "email" | "code";
}

class AuthStoreError extends Data.TaggedError("AuthStoreError")<{
  readonly operation: string;
}> {}

const SessionJoinRowSchema = Schema.Struct({
  email: Schema.String,
  expires_at: Schema.Finite,
  name: Schema.NullOr(Schema.String),
  token: Schema.String,
  user_id: Schema.String,
});

const VerificationRowSchema = Schema.Struct({
  expires_at: Schema.Finite,
  id: Schema.String,
  identifier: Schema.String,
  value: Schema.String,
});

const UserRowSchema = Schema.Struct({
  email: Schema.String,
  id: Schema.String,
  name: Schema.NullOr(Schema.String),
});

type SessionJoinRow = typeof SessionJoinRowSchema.Type;

type VerificationRow = typeof VerificationRowSchema.Type;

type UserRow = typeof UserRowSchema.Type;

const sentResult: LoginCodeResult = {
  delivered: true,
  message: SENT_MESSAGE,
};

const invalidEmailResult: LoginCodeResult = {
  delivered: false,
  message: "Enter a valid email address.",
};

const readFirst = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<object | null, AuthStoreError> =>
  Effect.tryPromise({
    catch: () => new AuthStoreError({ operation }),
    try: () => statement.first(),
  });

const executeRun = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<void, AuthStoreError> =>
  Effect.tryPromise({
    catch: () => new AuthStoreError({ operation }),
    try: () => statement.run(),
  }).pipe(Effect.asVoid);

const querySessionRow = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<SessionJoinRow | null, AuthStoreError> =>
  readFirst(statement, operation).pipe(
    Effect.flatMap((raw) => {
      if (raw === null) {
        return Effect.succeed(null);
      }

      return Schema.decodeUnknownEffect(SessionJoinRowSchema)(raw).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new AuthStoreError({ operation }))
      );
    })
  );

const queryVerificationRow = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<VerificationRow | null, AuthStoreError> =>
  readFirst(statement, operation).pipe(
    Effect.flatMap((raw) => {
      if (raw === null) {
        return Effect.succeed(null);
      }

      return Schema.decodeUnknownEffect(VerificationRowSchema)(raw).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new AuthStoreError({ operation }))
      );
    })
  );

const queryUserRow = (
  statement: CloudflareD1PreparedStatement,
  operation: string
): Effect.Effect<UserRow | null, AuthStoreError> =>
  readFirst(statement, operation).pipe(
    Effect.flatMap((raw) => {
      if (raw === null) {
        return Effect.succeed(null);
      }

      return Schema.decodeUnknownEffect(UserRowSchema)(raw).pipe(
        Effect.tapError(Effect.logError),
        Effect.mapError(() => new AuthStoreError({ operation }))
      );
    })
  );

const randomHex = (byteCount: number): Effect.Effect<string> =>
  Effect.sync(() =>
    Array.from(
      globalThis.crypto.getRandomValues(new Uint8Array(byteCount)),
      (byte) => byte.toString(16).padStart(2, "0")
    ).join("")
  );

const randomCode: Effect.Effect<string> = Effect.sync(() => {
  const value = globalThis.crypto.getRandomValues(new Uint32Array(1)).at(0);

  return String(100_000 + ((value ?? 0) % 900_000));
});

const normalizeEmail = (rawEmail: string): string =>
  rawEmail.trim().toLowerCase();

const isPlausibleEmail = (email: string): boolean =>
  email.length <= 254 && email.includes("@") && email.includes(".");

const isAdminEmail = (
  adminEmails: string | undefined,
  email: string
): boolean =>
  (adminEmails ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .includes(email.trim().toLowerCase());

const toSession = (
  adminEmails: string | undefined,
  token: string,
  user: UserRow
): AuthenticatedSession => ({
  email: user.email,
  isAdmin: isAdminEmail(adminEmails, user.email),
  name: user.name ?? user.email,
  token,
  userId: user.id,
});

export const isAuthEnforced = (env: CloudflareWorkerEnv | null): boolean =>
  env !== null &&
  env.DB !== undefined &&
  env.BETTER_AUTH_SECRET !== undefined &&
  env.BETTER_AUTH_SECRET.trim().length > 0;

const decodeCookieValue = (raw: string): string =>
  new URLSearchParams(`value=${raw}`).get("value") ?? "";

export const readSessionCookie = (request: Request): string | null => {
  const header = request.headers.get("Cookie");

  if (header === null) {
    return null;
  }

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const name = part.slice(0, separator).trim();

    if (name !== SESSION_COOKIE_NAME) {
      continue;
    }

    const value = decodeCookieValue(part.slice(separator + 1).trim()).trim();

    if (value.length > 0) {
      return value;
    }
  }

  return null;
};

export const resolveSession = (
  request: Request,
  env: CloudflareWorkerEnv | null
): Effect.Effect<AuthenticatedSession | null> => {
  const token = readSessionCookie(request);
  const db = env?.DB;
  const adminEmails = env?.ADMIN_EMAILS;

  if (token === null || db === undefined) {
    return Effect.succeed(null);
  }

  return Effect.gen(function* resolveSessionEffect() {
    const row = yield* querySessionRow(
      db.prepare(SESSION_QUERY).bind(token),
      "d1.session"
    );

    if (row === null) {
      return null;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

    if (row.expires_at <= nowMs) {
      return null;
    }

    return toSession(adminEmails, row.token, {
      email: row.email,
      id: row.user_id,
      name: row.name,
    });
  }).pipe(
    Effect.catchTag("AuthStoreError", (failure) =>
      Effect.logWarning(`Auth session read failed (${failure.operation})`).pipe(
        Effect.as(null)
      )
    )
  );
};

const sendLoginEmail = (
  apiKey: string,
  email: string,
  code: string
): Effect.Effect<void> =>
  Effect.gen(function* sendLoginEmailEffect() {
    const client = yield* HttpClient.HttpClient;

    const payload = JSON.stringify({
      from: LOGIN_SENDER,
      subject: "Your Endless Testing sign-in code",
      text: `Your 6-digit sign-in code is: ${code}\n\nThis code expires in 10 minutes.`,
      to: [email],
    });

    const request = HttpClientRequest.post(RESEND_ENDPOINT).pipe(
      HttpClientRequest.setHeaders({ Authorization: `Bearer ${apiKey}` }),
      HttpClientRequest.bodyText(payload, "application/json")
    );

    const response = yield* client.execute(request);

    if (response.status >= 300) {
      yield* Effect.logWarning(
        `Sign-in email rejected by Resend (HTTP ${response.status})`
      );
    }
  }).pipe(
    Effect.tapCause((cause) =>
      Effect.logWarning("Sign-in email send failed", cause)
    ),
    Effect.ignore,
    Effect.provide(FetchHttpClient.layer)
  );

export const requestLoginCode = (
  env: CloudflareWorkerEnv | null,
  rawEmail: string
): Effect.Effect<LoginCodeResult> => {
  const email = normalizeEmail(rawEmail);

  if (!isPlausibleEmail(email)) {
    return Effect.succeed(invalidEmailResult);
  }

  const db = env?.DB;
  const apiKey = (env?.RESEND_API_KEY ?? "").trim();

  if (db === undefined) {
    return Effect.succeed(sentResult);
  }

  return Effect.gen(function* requestLoginCodeEffect() {
    const user = yield* queryUserRow(
      db.prepare(USER_QUERY).bind(email),
      "d1.loginUser"
    );

    if (user === null) {
      return sentResult;
    }

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
    const nonce = yield* randomHex(8);
    const code = yield* randomCode;

    yield* executeRun(
      db.prepare("DELETE FROM verification WHERE identifier = ?").bind(email),
      "d1.clearLoginCodes"
    );

    yield* executeRun(
      db
        .prepare(INSERT_CODE)
        .bind(
          `ver-${nowMs}-${nonce}`,
          email,
          code,
          nowMs + CODE_TTL_MS,
          nowMs,
          nowMs
        ),
      "d1.storeLoginCode"
    );

    if (apiKey.length > 0) {
      yield* sendLoginEmail(apiKey, email, code);
    }

    return sentResult;
  }).pipe(
    Effect.catchTag("AuthStoreError", (failure) =>
      Effect.logWarning(`Login code write failed (${failure.operation})`).pipe(
        Effect.as(sentResult)
      )
    )
  );
};

export const verifyLoginCode = (
  env: CloudflareWorkerEnv | null,
  rawEmail: string,
  rawCode: string
): Effect.Effect<AuthenticatedSession | null> => {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.trim();
  const db = env?.DB;
  const adminEmails = env?.ADMIN_EMAILS;

  if (
    db === undefined ||
    !isPlausibleEmail(email) ||
    !SIX_DIGIT_CODE.test(code)
  ) {
    return Effect.succeed(null);
  }

  return Effect.gen(function* verifyLoginCodeEffect() {
    const row = yield* queryVerificationRow(
      db.prepare(LATEST_CODE_QUERY).bind(email),
      "d1.loginCode"
    );

    if (row === null) {
      return null;
    }

    yield* executeRun(
      db.prepare("DELETE FROM verification WHERE id = ?").bind(row.id),
      "d1.consumeLoginCode"
    );

    const nowMs = DateTime.toEpochMillis(yield* DateTime.now);

    if (row.value !== code || row.expires_at <= nowMs) {
      return null;
    }

    const user = yield* queryUserRow(
      db.prepare(USER_QUERY).bind(email),
      "d1.verifyUser"
    );

    if (user === null) {
      return null;
    }

    const sessionId = `sid-${nowMs}-${yield* randomHex(8)}`;
    const token = `ses-${nowMs}-${yield* randomHex(32)}`;

    yield* executeRun(
      db
        .prepare(INSERT_SESSION)
        .bind(sessionId, nowMs + SESSION_TTL_MS, token, nowMs, nowMs, user.id),
      "d1.createSession"
    );

    return toSession(adminEmails, token, user);
  }).pipe(
    Effect.catchTag("AuthStoreError", (failure) =>
      Effect.logWarning(`Login code check failed (${failure.operation})`).pipe(
        Effect.as(null)
      )
    )
  );
};

export const revokeSession = (
  request: Request,
  env: CloudflareWorkerEnv | null
): Effect.Effect<void> => {
  const token = readSessionCookie(request);
  const db = env?.DB;

  if (token === null || db === undefined) {
    return Effect.void;
  }

  return executeRun(
    db.prepare("DELETE FROM session WHERE token = ?").bind(token),
    "d1.revokeSession"
  ).pipe(
    Effect.catchTag("AuthStoreError", (failure) =>
      Effect.logWarning(`Session revoke failed (${failure.operation})`)
    )
  );
};

export const buildSessionCookie = (token: string): string =>
  `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}`;

export const clearSessionCookie = (): string =>
  `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const press =
  "et-press cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";

const loginStyles = {
  brand: "m-0 text-sm font-semibold tracking-tight text-foreground",
  brandMark:
    "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground shadow-button",
  brandRow: "flex items-center gap-2",
  button: `w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-button et-hover-primary ${focus} ${press}`,
  card: "grid w-full max-w-md gap-6 rounded-2xl border border-rule bg-surface-raised p-6 shadow-card sm:p-8",
  codeInput: `w-full rounded-xl border border-rule-strong bg-canvas px-3.5 py-2.5 font-mono tracking-widest text-foreground tabular-nums shadow-card ${focus}`,
  error:
    "m-0 rounded-xl border border-rule bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger",
  field: "grid gap-1.5",
  footer: "border-t border-rule pt-4 text-center",
  form: "grid gap-4",
  header: "grid gap-1.5",
  input: `w-full rounded-xl border border-rule-strong bg-canvas px-3.5 py-2.5 text-foreground shadow-card ${focus}`,
  label: "text-sm font-medium text-foreground",
  lead: "m-0 text-sm leading-relaxed text-muted-foreground et-wrap-anywhere",
  link: `inline-block rounded-md text-sm font-medium text-muted-foreground no-underline et-hover-link ${focus}`,
  notice:
    "m-0 rounded-xl border border-rule bg-positive-soft px-3.5 py-2.5 text-sm font-medium text-positive",
  page: "grid min-h-dvh place-items-center bg-canvas px-4 py-10 text-foreground",
  title: "m-0 text-2xl font-semibold tracking-tight text-foreground",
};

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const messageLines = (options: LoginDocumentOptions): readonly string[] => {
  const lines: string[] = [];

  if (options.error !== undefined && options.error.length > 0) {
    lines.push(
      `<p class="${loginStyles.error}" role="alert">${escapeHtml(options.error)}</p>`
    );
  }

  if (options.notice !== undefined && options.notice.length > 0) {
    lines.push(
      `<p class="${loginStyles.notice}" role="status">${escapeHtml(options.notice)}</p>`
    );
  }

  return lines;
};

const emailForm = (email: string): readonly string[] => [
  `<form class="${loginStyles.form}" method="post" action="/auth/request-code">`,
  `<div class="${loginStyles.field}">`,
  `<label class="${loginStyles.label}" for="email">Work email</label>`,
  `<input class="${loginStyles.input}" id="email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" autocorrect="off" placeholder="you@company.com" required value="${escapeHtml(email)}">`,
  "</div>",
  `<button class="${loginStyles.button}" type="submit">Send sign-in code</button>`,
  "</form>",
];

const codeForm = (email: string): readonly string[] => [
  `<form class="${loginStyles.form}" method="post" action="/auth/verify-code">`,
  `<input type="hidden" name="email" value="${escapeHtml(email)}">`,
  `<p class="${loginStyles.lead}">Code sent to ${escapeHtml(email)}</p>`,
  `<div class="${loginStyles.field}">`,
  `<label class="${loginStyles.label}" for="code">6-digit code</label>`,
  `<input class="${loginStyles.codeInput}" id="code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="000000" required>`,
  "</div>",
  `<button class="${loginStyles.button}" type="submit">Sign in</button>`,
  "</form>",
  `<a class="${loginStyles.link}" href="/login">Use a different email</a>`,
];

export const renderLoginDocument = (
  assets: typeof EffectUiAssets.Type,
  options: LoginDocumentOptions = {}
): string => {
  const email = options.email ?? "";
  let form = emailForm(email);

  if (options.step === "code") {
    form = codeForm(email);
  }

  const html = [
    `<main class="${loginStyles.page}">`,
    `<section class="${loginStyles.card}">`,
    `<div class="${loginStyles.brandRow}">`,
    `<span class="${loginStyles.brandMark}" aria-hidden="true">ET</span>`,
    `<p class="${loginStyles.brand}">Endless Testing</p>`,
    "</div>",
    `<header class="${loginStyles.header}">`,
    `<h1 class="${loginStyles.title}">Sign in</h1>`,
    `<p class="${loginStyles.lead}">We email you a 6-digit code. No password needed.</p>`,
    "</header>",
    ...messageLines(options),
    ...form,
    `<div class="${loginStyles.footer}">`,
    `<a class="${loginStyles.link}" href="/">Back to Endless Testing</a>`,
    "</div>",
    "</section>",
    "</main>",
  ].join("\n");

  return renderDocument({
    assets: {
      entryScript: "",
      modulePreloads: [],
      stylesheets: assets.stylesheets,
    },
    canonical: LOGIN_CANONICAL_URL,
    description: "Sign in to your Endless Testing dashboard.",
    handoff: "",
    html,
    title: "Sign in · Endless Testing",
  });
};
