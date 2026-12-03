import { Schema } from "effect";

export class EndlessStoreError extends Schema.TaggedError<
  EndlessStoreError,
  { readonly brand: unique symbol }
>()("EndlessStoreError", {
  cause: Schema.Defect(),
  operation: Schema.NonEmptyString,
}) {}
