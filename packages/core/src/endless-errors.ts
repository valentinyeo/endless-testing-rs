import { Schema } from "effect";

export class EndlessCapabilityError extends Schema.TaggedError<
  EndlessCapabilityError,
  { readonly brand: unique symbol }
>()("EndlessCapabilityError", {
  code: Schema.Literals([
    "forbidden",
    "invalid_input",
    "kill_switched",
    "not_found",
    "store_error",
  ]),
  message: Schema.NonEmptyString,
}) {}
