/**
 * Type definitions for nolimitsai-model-catalog.
 *
 * Disclosure: maintained by NoLimitsAI (https://nolimitsai.net), a commercial
 * provider included in the data; inclusion is not independent endorsement.
 * Cost figures are illustrative arithmetic from public rates, not observed bills.
 */

export interface PricingTier {
  /** Prompt-token count (fresh + cached) at which this tier starts applying. */
  minimum_prompt_tokens: number;
  input_per_million: number;
  cached_input_per_million: number;
  output_per_million: number;
  currency: string;
  basis: string;
  scope: string;
}

export interface ModelCapabilities {
  tools: string;
  vision: string;
  streaming: string;
}

export interface ModelEvidence {
  source_url: string;
  model_url: string;
  pricing_checked_at: string;
  pricing_evidence: string;
}

export interface ModelRecord {
  readonly id: string;
  readonly name: string;
  readonly family: string;
  readonly family_name: string;
  readonly pricing_tiers: readonly PricingTier[];
  /** Null when the catalog reports no value. */
  readonly context_tokens: number | null;
  readonly zdr: boolean;
  readonly uncensored: boolean;
  readonly routes: readonly string[];
  readonly capabilities: ModelCapabilities;
  readonly evidence: ModelEvidence;
}

export interface Scenario {
  readonly id: string;
  readonly name: string;
  readonly input_tokens: number;
  readonly cached_input_tokens: number;
  readonly output_tokens: number;
}

export interface CostEstimateComponents {
  input: number;
  cached_input: number;
  output: number;
}

export interface CostEstimate {
  readonly total_prompt_tokens: number;
  readonly selected_minimum_prompt_tier: number;
  readonly components_usd: Readonly<CostEstimateComponents>;
  readonly cost_per_request_usd: number;
  readonly cost_per_1000_requests_usd: number;
  readonly currency: string;
}

/** A stored, precomputed estimate row from data/workload-costs.json. */
export interface EstimateRow {
  readonly scenario_id: string;
  readonly model_id: string;
  readonly model_name: string;
  readonly family: string;
  readonly estimate: CostEstimate;
  readonly model_url: string;
}

export interface Usage {
  /** Fresh (uncached) input tokens. Non-negative safe integer. Required. */
  inputTokens: number;
  /** Cached input tokens. Non-negative safe integer. Defaults to 0. */
  cachedInputTokens?: number;
  /** Output tokens. Non-negative safe integer. Required. */
  outputTokens: number;
}

/** Result of estimateRequestCost: illustrative USD projection, frozen. */
export interface ComputedCost {
  readonly model_id: string;
  readonly model_name: string;
  readonly family: string;
  readonly currency: string;
  readonly total_prompt_tokens: number;
  readonly selected_minimum_prompt_tier: number;
  readonly components_usd: Readonly<CostEstimateComponents>;
  readonly cost_per_request_usd: number;
  readonly cost_per_1000_requests_usd: number;
  readonly disclaimer: string;
}

export interface MaintainerInfo {
  readonly name: string;
  readonly url: string;
  readonly commercial_interest: boolean;
  readonly disclosure: string;
}

export interface GraphSourceInfo {
  readonly url: string;
  readonly sha256: string;
  readonly manifest_sha256: string;
  readonly source_model_count: number;
}

export interface CatalogMetadata {
  readonly schema_version: string;
  readonly generated_at: string;
  readonly maintainer: MaintainerInfo;
  readonly methodology: string;
  readonly source: GraphSourceInfo;
  readonly model_count: number;
  readonly scenario_count: number;
  readonly estimate_count: number;
  readonly disclaimer: string;
  readonly maintainer_disclosure: string;
  readonly provenance: unknown;
}

export interface FamilySummary {
  readonly id: string;
  readonly name: string;
  readonly modelCount: number;
}

export interface FamilyDetail {
  readonly id: string;
  readonly name: string;
  readonly models: readonly ModelRecord[];
}

export interface ModelFilter {
  family?: string;
  uncensored?: boolean;
  zdr?: boolean;
  route?: string;
}

export interface EstimateFilter {
  scenarioId?: string;
  modelId?: string;
  family?: string;
}

/** Verbatim disclaimer carried by the generated workload-cost data. */
export declare const DISCLAIMER: string;

/** Verbatim maintainer/commercial-interest disclosure carried by the graph data. */
export declare const MAINTAINER_DISCLOSURE: string;

/** Immutable build-time metadata and provenance for the bundled data. */
export declare const metadata: CatalogMetadata;

/** Look up a model record by exact id; null when unknown. */
export declare function getModel(id: string): ModelRecord | null;

/** All model records (frozen). */
export declare function listModels(): readonly ModelRecord[];

/** Distinct families present in the catalog, sorted by family id. */
export declare function listFamilies(): readonly FamilySummary[];

/** One family summary plus its model records; null when unknown. */
export declare function getFamily(familyId: string): FamilyDetail | null;

/** Filter models; all options optional and combined with AND. */
export declare function filterModels(options?: ModelFilter): readonly ModelRecord[];

/** All workload scenarios (frozen). */
export declare function listScenarios(): readonly Scenario[];

/** Look up a scenario by exact id; null when unknown. */
export declare function getScenario(id: string): Scenario | null;

/** One stored estimate row; null when absent. */
export declare function getEstimate(scenarioId: string, modelId: string): EstimateRow | null;

/** Stored estimate rows, optionally filtered; combined with AND. */
export declare function listEstimates(options?: EstimateFilter): readonly EstimateRow[];

/**
 * Compute the illustrative cost of one request for a model from token counts.
 * Throws TypeError for invalid argument shapes/types, RangeError for negative
 * or non-safe-integer token counts, and Error for unknown model ids or when no
 * pricing tier covers the prompt size.
 */
export declare function estimateRequestCost(modelId: string, usage: Usage): ComputedCost;