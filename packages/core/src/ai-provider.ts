import { Context } from "effect";
import type { Effect } from "effect";

import type { CandidateVariantDraft } from "./autonomous-engine.js";
import type { EndlessCapabilityError } from "./endless-errors.js";

export interface AiGenerationRequest {
  readonly allowedClaims: readonly string[];
  readonly brandName: string;
  readonly domainId: string;
  readonly forbiddenClaims: readonly string[];
  readonly forbiddenWords: readonly string[];
  readonly pageHtml: string;
  readonly url: string;
}

export interface AiGenerationResponse {
  readonly drafts: readonly CandidateVariantDraft[];
  readonly estCostUsd: number;
  readonly model: string;
}

export interface AiProviderService {
  readonly generateVariants: (
    request: AiGenerationRequest
  ) => Effect.Effect<AiGenerationResponse, EndlessCapabilityError>;
}

export class AiProvider extends Context.Service<
  AiProvider,
  AiProviderService
>()("@endless-testing/core/AiProvider") {}
