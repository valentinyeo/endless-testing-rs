import { Effect } from "effect";

import { hydratePlan } from "./hydration.js";

import "../../styles.css";

Effect.runFork(hydratePlan(document));
