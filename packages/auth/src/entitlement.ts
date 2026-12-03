import { Effect, Schema } from "effect";

export interface EntitlementConfig {
  readonly adminAllowlist: readonly string[];
  readonly compedPatterns: readonly string[];
}

export interface EntitlementCheckInput {
  readonly email: string;
  readonly subscriptionStatus: string | null;
}

export class EntitlementDenied extends Schema.TaggedError<
  EntitlementDenied,
  { readonly brand: unique symbol }
>()("EntitlementDenied", { message: Schema.String }) {}

export class AdminRequired extends Schema.TaggedError<
  AdminRequired,
  { readonly brand: unique symbol }
>()("AdminRequired", { message: Schema.String }) {}

const normalize = (raw: string): string => raw.trim().toLowerCase();

const plusWildcard = "+*@";

const matchesPattern = (email: string, pattern: string): boolean => {
  const normalizedEmail = normalize(email);
  const normalizedPattern = normalize(pattern);

  if (normalizedEmail.length === 0 || normalizedPattern.length === 0) {
    return false;
  }

  if (normalizedPattern.startsWith("@")) {
    return normalizedEmail.endsWith(normalizedPattern);
  }

  const wildcardAt = normalizedPattern.indexOf(plusWildcard);

  if (wildcardAt !== -1) {
    const prefix = normalizedPattern.slice(0, wildcardAt);
    const domain = normalizedPattern.slice(wildcardAt + plusWildcard.length);
    const separator = normalizedEmail.lastIndexOf("@");

    return (
      separator !== -1 &&
      normalizedEmail.slice(separator + 1) === domain &&
      normalizedEmail.slice(0, separator).startsWith(`${prefix}+`)
    );
  }

  return normalizedEmail === normalizedPattern;
};

const isAdmin = (config: EntitlementConfig, email: string): boolean =>
  config.adminAllowlist.some((pattern) => matchesPattern(email, pattern));

export const assertAdmin = (
  config: EntitlementConfig,
  email: string
): Effect.Effect<void, AdminRequired> =>
  isAdmin(config, email)
    ? Effect.void
    : Effect.fail(
        new AdminRequired({
          message:
            "Admin access required. This email is not on the admin allowlist. Fix: add it to the admin allowlist setting.",
        })
      );

export const assertEntitled = (
  config: EntitlementConfig,
  input: EntitlementCheckInput
): Effect.Effect<void, EntitlementDenied> => {
  const entitled =
    isAdmin(config, input.email) ||
    config.compedPatterns.some((pattern) =>
      matchesPattern(input.email, pattern)
    ) ||
    input.subscriptionStatus === "active" ||
    input.subscriptionStatus === "trialing";

  return entitled
    ? Effect.void
    : Effect.fail(
        new EntitlementDenied({
          message:
            "No active plan. This account has no active or trialing subscription and is not comped. Fix: start the trial or subscribe on the dashboard.",
        })
      );
};
