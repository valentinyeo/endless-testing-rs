import { Schema } from "effect";

export class AdminRequired extends Schema.TaggedError<
  AdminRequired,
  { readonly brand: unique symbol }
>()("AdminRequired", { message: Schema.String }) {}
