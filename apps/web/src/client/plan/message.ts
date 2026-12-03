import { UiSchema } from "effect/ui";

import { Billing } from "./model.js";

export const Message = UiSchema.TaggedEnum({
  ChoseBilling: { billing: Billing },
});
