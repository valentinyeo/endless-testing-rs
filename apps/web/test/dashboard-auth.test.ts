import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { handleRequest } from "../src/entry.server.js";
import {
  canManageSite,
  loadLiveDashboardProps,
} from "../src/server/cloudflare-env.js";
import type {
  CloudflareD1Database,
  CloudflareD1PreparedStatement,
  CloudflareWorkerEnv,
} from "../src/server/cloudflare-env.js";
import {
  isAuthEnforced,
  readSessionCookie,
  resolveSession,
  verifyLoginCode,
} from "../src/server/dashboard-auth.js";

interface SessionRow {
  readonly email: string;
  readonly expires_at: number;
  readonly name: string;
  readonly token: string;
  readonly user_id: string;
}

interface VerificationRow {
  readonly expires_at: number;
  readonly id: string;
  readonly identifier: string;
  readonly value: string;
}

interface UserRow {
  readonly email: string;
  readonly id: string;
  readonly name: string;
}

interface DomainRow {
  readonly host: string;
  readonly id: string;
  readonly kill_switch_active: number;
  readonly name: string;
  readonly owner_id: string | null;
}

type StoredRow = SessionRow | VerificationRow | UserRow | DomainRow;

interface StoredRows {
  readonly domains?: readonly DomainRow[];
  readonly sessions?: readonly SessionRow[];
  readonly users?: readonly UserRow[];
  readonly verifications?: readonly VerificationRow[];
}

const DASH_URL = "https://dash.endlesstesting.ai/";

const OWNER_EMAIL = "owner@example.com";

const OWNER_ID = "user-owner";

const OTHER_ID = "user-other";

const ADMIN_EMAILS = " ADMIN@example.com , ops@example.com";

const FAR_FUTURE_MS = Number.MAX_SAFE_INTEGER;

const LONG_EXPIRED_MS = 0;

const LIVE_CODE = "123456";

const SITE_HOST = "owned.example.net";

const ownerUser: UserRow = { email: OWNER_EMAIL, id: OWNER_ID, name: "Owner" };

const ownerSession: SessionRow = {
  email: OWNER_EMAIL,
  expires_at: FAR_FUTURE_MS,
  name: "Owner",
  token: "ses-active",
  user_id: OWNER_ID,
};

const liveCode: VerificationRow = {
  expires_at: FAR_FUTURE_MS,
  id: "ver-1",
  identifier: OWNER_EMAIL,
  value: LIVE_CODE,
};

const ownedDomain: DomainRow = {
  host: `https://${SITE_HOST}/`,
  id: "dom-1",
  kill_switch_active: 0,
  name: SITE_HOST,
  owner_id: OWNER_ID,
};

const rowsFor = (query: string, stored: StoredRows): readonly StoredRow[] => {
  if (query.includes("FROM session")) {
    return stored.sessions ?? [];
  }

  if (query.includes("FROM verification")) {
    return stored.verifications ?? [];
  }

  if (query.includes("FROM user")) {
    return stored.users ?? [];
  }

  if (query.includes("FROM domains")) {
    return stored.domains ?? [];
  }

  return [];
};

const statementOf = (
  query: string,
  rows: readonly StoredRow[],
  writes: string[]
): CloudflareD1PreparedStatement => ({
  all: () => Promise.resolve({ results: rows }),
  bind: () => statementOf(query, rows, writes),
  first: () => Promise.resolve(rows.at(0) ?? null),
  run: () => {
    writes.push(query);

    return Promise.resolve({ success: true });
  },
});

const databaseWith = (
  stored: StoredRows,
  writes: string[] = []
): CloudflareD1Database => ({
  prepare: (query) => statementOf(query, rowsFor(query, stored), writes),
});

const authEnv = (database: CloudflareD1Database): CloudflareWorkerEnv => ({
  ADMIN_EMAILS,
  BETTER_AUTH_SECRET: "test-secret",
  DB: database,
});

const requestWithCookie = (cookie: string) =>
  new Request(DASH_URL, { headers: { Cookie: cookie } });

const wroteQuery = (writes: readonly string[], prefix: string): boolean =>
  writes.some((query) => query.startsWith(prefix));

it("auth stays off until a database and a real secret are both bound", () => {
  const database = databaseWith({});
  const blankSecret = { BETTER_AUTH_SECRET: "  ", DB: database };

  expect(isAuthEnforced(null)).toBe(false);
  expect(isAuthEnforced({ DB: database })).toBe(false);
  expect(isAuthEnforced(blankSecret)).toBe(false);
  expect(isAuthEnforced({ BETTER_AUTH_SECRET: "set" })).toBe(false);
  expect(isAuthEnforced(authEnv(database))).toBe(true);
});

it("the session cookie is found among other cookies", () => {
  const mixed = requestWithCookie("theme=dark; et_session=ses-1; a=b");
  const encoded = requestWithCookie("et_session=ses%2D2");

  expect(readSessionCookie(mixed)).toBe("ses-1");
  expect(readSessionCookie(encoded)).toBe("ses-2");
  expect(readSessionCookie(requestWithCookie("et_session=; a=b"))).toBeNull();
  expect(readSessionCookie(requestWithCookie("xet_session=ses-3"))).toBeNull();
  expect(readSessionCookie(new Request(DASH_URL))).toBeNull();
});

it.effect("an active session opens the dashboard as its user", () =>
  Effect.gen(function* activeSession() {
    const session = yield* resolveSession(
      requestWithCookie("et_session=ses-active"),
      authEnv(databaseWith({ sessions: [ownerSession] }))
    );

    expect(session).toEqual({
      email: OWNER_EMAIL,
      isAdmin: false,
      name: "Owner",
      token: "ses-active",
      userId: OWNER_ID,
    });
  })
);

it.effect("an expired or missing session cannot open the dashboard", () =>
  Effect.gen(function* expiredSession() {
    const expiredEnv = authEnv(
      databaseWith({
        sessions: [{ ...ownerSession, expires_at: LONG_EXPIRED_MS }],
      })
    );

    const expired = yield* resolveSession(
      requestWithCookie("et_session=ses-active"),
      expiredEnv
    );

    const anonymous = yield* resolveSession(
      new Request(DASH_URL),
      authEnv(databaseWith({ sessions: [ownerSession] }))
    );

    expect(expired).toBeNull();
    expect(anonymous).toBeNull();
  })
);

it.effect("admins come only from ADMIN_EMAILS, case-insensitively", () =>
  Effect.gen(function* adminSession() {
    const adminRow = { ...ownerSession, email: "Admin@Example.com" };

    const admin = yield* resolveSession(
      requestWithCookie("et_session=ses-active"),
      authEnv(databaseWith({ sessions: [adminRow] }))
    );

    expect(admin?.isAdmin).toBe(true);
  })
);

it.effect("a registered user signs in with a live code", () =>
  Effect.gen(function* registeredSignIn() {
    const writes: string[] = [];

    const session = yield* verifyLoginCode(
      authEnv(
        databaseWith({ users: [ownerUser], verifications: [liveCode] }, writes)
      ),
      ` ${OWNER_EMAIL.toUpperCase()} `,
      LIVE_CODE
    );

    expect(session?.userId).toBe(OWNER_ID);
    expect(session?.token.startsWith("ses-")).toBe(true);
    expect(wroteQuery(writes, "DELETE FROM verification")).toBe(true);
    expect(wroteQuery(writes, "INSERT INTO session")).toBe(true);
  })
);

it.effect("an unknown email cannot sign in even with a matching code", () =>
  Effect.gen(function* unknownSignIn() {
    const writes: string[] = [];

    const session = yield* verifyLoginCode(
      authEnv(databaseWith({ users: [], verifications: [liveCode] }, writes)),
      "stranger@example.com",
      LIVE_CODE
    );

    expect(session).toBeNull();
    expect(wroteQuery(writes, "INSERT INTO session")).toBe(false);
  })
);

it.effect("an expired code is rejected and consumed", () =>
  Effect.gen(function* expiredCode() {
    const writes: string[] = [];
    const stale = { ...liveCode, expires_at: LONG_EXPIRED_MS };

    const session = yield* verifyLoginCode(
      authEnv(
        databaseWith({ users: [ownerUser], verifications: [stale] }, writes)
      ),
      OWNER_EMAIL,
      LIVE_CODE
    );

    expect(session).toBeNull();
    expect(wroteQuery(writes, "DELETE FROM verification")).toBe(true);
    expect(wroteQuery(writes, "INSERT INTO session")).toBe(false);
  })
);

it.effect("a wrong guess burns the code, which blocks brute force", () =>
  Effect.gen(function* wrongCode() {
    const writes: string[] = [];

    const session = yield* verifyLoginCode(
      authEnv(
        databaseWith({ users: [ownerUser], verifications: [liveCode] }, writes)
      ),
      OWNER_EMAIL,
      "654321"
    );

    expect(session).toBeNull();
    expect(wroteQuery(writes, "DELETE FROM verification")).toBe(true);
    expect(wroteQuery(writes, "INSERT INTO session")).toBe(false);
  })
);

it.effect("only the site owner or an admin can manage a site", () =>
  Effect.gen(function* siteOwnership() {
    const unowned = { ...ownedDomain, host: "https://legacy.example.com/" };

    const env = authEnv(
      databaseWith({ domains: [ownedDomain, { ...unowned, owner_id: null }] })
    );

    const owner = yield* canManageSite(env, SITE_HOST, {
      isAdmin: false,
      userId: OWNER_ID,
    });

    const stranger = yield* canManageSite(env, SITE_HOST, {
      isAdmin: false,
      userId: OTHER_ID,
    });

    const admin = yield* canManageSite(env, SITE_HOST, {
      isAdmin: true,
      userId: OTHER_ID,
    });

    const legacy = yield* canManageSite(env, "legacy.example.com", {
      isAdmin: false,
      userId: OTHER_ID,
    });

    expect(owner).toBe(true);
    expect(stranger).toBe(false);
    expect(admin).toBe(true);
    expect(legacy).toBe(false);
  })
);

it.effect("a signed-in user never sees another tenant's dashboard", () =>
  Effect.gen(function* tenantIsolation() {
    const env = authEnv(databaseWith({ domains: [ownedDomain] }));

    const ownerView = yield* loadLiveDashboardProps(env, SITE_HOST, null, {
      isAdmin: false,
      userId: OWNER_ID,
    });

    const strangerView = yield* loadLiveDashboardProps(env, SITE_HOST, null, {
      isAdmin: false,
      userId: OTHER_ID,
    });

    const adminView = yield* loadLiveDashboardProps(env, SITE_HOST, null, {
      isAdmin: true,
      userId: OTHER_ID,
    });

    expect(ownerView.siteHost).toBe(SITE_HOST);
    expect(strangerView.siteHost).not.toBe(SITE_HOST);
    expect(adminView.siteHost).toBe(SITE_HOST);
  })
);

const postAction = (
  path: string,
  fields: Readonly<Record<string, string>>,
  cookie?: string
) => {
  const headers = new Headers({
    "Content-Type": "application/x-www-form-urlencoded",
    Origin: "https://dash.endlesstesting.ai",
  });

  if (cookie !== undefined) {
    headers.set("Cookie", cookie);
  }

  return new Request(`https://dash.endlesstesting.ai${path}`, {
    body: new URLSearchParams(fields),
    headers,
    method: "POST",
  });
};

it.effect("unauthenticated launch and verify-snippet actions return 401", () =>
  Effect.gen(function* unauthenticatedActions() {
    const env = authEnv(databaseWith({ domains: [ownedDomain] }));

    const launchResponse = yield* Effect.promise(() =>
      handleRequest(
        postAction("/app/actions/launch", {
          originalCopy: "Old copy",
          path: "/",
          selector: "h1",
          site: SITE_HOST,
          title: "Hero test",
          variantCopy: "New copy",
        }),
        env
      )
    );

    const verifyResponse = yield* Effect.promise(() =>
      handleRequest(
        postAction("/app/actions/verify-snippet", { site: SITE_HOST }),
        env
      )
    );

    expect(launchResponse.status).toBe(401);
    expect(verifyResponse.status).toBe(401);
  })
);

it.effect(
  "non-owner authenticated launch and verify-snippet actions return 403",
  () =>
    Effect.gen(function* unauthorizedActions() {
      const strangerSession: SessionRow = {
        ...ownerSession,
        email: "other@example.com",
        token: "ses-other",
        user_id: OTHER_ID,
      };

      const env = authEnv(
        databaseWith({ domains: [ownedDomain], sessions: [strangerSession] })
      );

      const launchResponse = yield* Effect.promise(() =>
        handleRequest(
          postAction(
            "/app/actions/launch",
            {
              originalCopy: "Old copy",
              path: "/",
              selector: "h1",
              site: SITE_HOST,
              title: "Hero test",
              variantCopy: "New copy",
            },
            "et_session=ses-other"
          ),
          env
        )
      );

      const verifyResponse = yield* Effect.promise(() =>
        handleRequest(
          postAction(
            "/app/actions/verify-snippet",
            { site: SITE_HOST },
            "et_session=ses-other"
          ),
          env
        )
      );

      expect(launchResponse.status).toBe(403);
      expect(verifyResponse.status).toBe(403);
    })
);
