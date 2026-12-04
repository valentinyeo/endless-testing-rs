import { Effect } from "effect";

import { hydrateDashboard } from "./hydration.js";

import "../../styles.css";

Effect.runFork(hydrateDashboard(document));
