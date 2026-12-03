import type { PersonId } from "@endless-testing/database";
import { Context } from "effect";

export class CurrentPerson extends Context.Service<CurrentPerson, PersonId>()(
  "@endless-testing/auth/CurrentPerson"
) {}
