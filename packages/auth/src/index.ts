export {
  Auth,
  authOptions,
  type AuthInstance,
  type AuthLayerOptions,
  type MemoryLayerOptions,
} from "./auth.js";

export { CurrentPerson } from "./current-person.js";

export {
  CurrentPersonMiddleware,
  CurrentPersonMiddlewareLayer,
} from "./current-person-middleware.js";

export { Unauthenticated } from "./unauthenticated.js";

export {
  AdminRequired,
  EntitlementDenied,
  assertAdmin,
  assertEntitled,
} from "./entitlement.js";

export type {
  EntitlementCheckInput,
  EntitlementConfig,
} from "./entitlement.js";
