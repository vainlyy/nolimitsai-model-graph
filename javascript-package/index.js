/**
 * nolimitsai-model-catalog
 *
 * Read-only, zero-dependency ESM access to the bundled NoLimitsAI public
 * model catalog (data/graph.json) and illustrative workload-cost estimates
 * (data/workload-costs.json).
 *
 * IMPORTANT DISCLOSURE
 * --------------------
 * Maintained by NoLimitsAI (https://nolimitsai.net), a commercial provider
 * included in this data. NoLimitsAI has a commercial interest in how its
 * models appear here. Inclusion of a model is NOT an independent endorsement,
 * and cost figures are illustrative arithmetic from public rates, not
 * observed bills. See README.md and METHODOLOGY.md.
 *
 * All data is loaded from local files at import time and deep-frozen; every
 * record returned by this module is read-only. Nothing is fetched at runtime.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_DIR = dirname(fileURLToPath(import.meta.url));

function loadJsonFile(relativePath) {
  return JSON.parse(readFileSync(join(PACKAGE_DIR, relativePath), "utf8"));
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

const graph = deepFreeze(loadJsonFile("data/graph.json"));
const costs = deepFreeze(loadJsonFile("data/workload-costs.json"));
const provenance = deepFreeze(loadJsonFile("data/PROVENANCE.json"));

if (!Array.isArray(graph.models) || !Array.isArray(costs.scenarios) || !Array.isArray(costs.estimates)) {
  throw new Error("Bundled data failed structural validation: expected models/scenarios/estimates arrays.");
}

/** Verbatim disclaimer carried by the generated workload-cost data. */
export const DISCLAIMER = costs.disclaimer;

/** Verbatim maintainer/commercial-interest disclosure carried by the graph data. */
export const MAINTAINER_DISCLOSURE = graph.maintainer.disclosure;

/** Immutable build-time metadata and provenance for the bundled data. */
export const metadata = deepFreeze({
  schema_version: graph.schema_version,
  generated_at: graph.generated_at,
  maintainer: graph.maintainer,
  methodology: graph.methodology,
  source: graph.source,
  model_count: graph.model_count,
  scenario_count: costs.scenarios.length,
  estimate_count: costs.estimates.length,
  disclaimer: DISCLAIMER,
  maintainer_disclosure: MAINTAINER_DISCLOSURE,
  provenance,
});

// ---------------------------------------------------------------------------
// Indexes
// ---------------------------------------------------------------------------

const modelsById = new Map();
for (const model of graph.models) {
  if (modelsById.has(model.id)) {
    throw new Error(`Duplicate model id in bundled graph data: ${model.id}`);
  }
  modelsById.set(model.id, model);
}

const scenariosById = new Map();
for (const scenario of costs.scenarios) {
  scenariosById.set(scenario.id, scenario);
}

function estimateKey(scenarioId, modelId) {
  return `${scenarioId}\u0000${modelId}`;
}

const estimatesByKey = new Map();
for (const row of costs.estimates) {
  estimatesByKey.set(estimateKey(row.scenario_id, row.model_id), row);
}

const familyCounts = new Map();
for (const model of graph.models) {
  const existing = familyCounts.get(model.family);
  if (existing) {
    existing.count += 1;
  } else {
    familyCounts.set(model.family, { id: model.family, name: model.family_name, count: 1 });
  }
}

const families = deepFreeze(
  [...familyCounts.values()]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map(({ id, name, count }) => ({ id, name, modelCount: count }))
);

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function describe(value) {
  return value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
}

function assertId(value, fnName, label) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${fnName}: ${label} must be a non-empty string, got ${describe(value)}`);
  }
  return value;
}

function assertTokenCount(value, fnName, label) {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new TypeError(`${fnName}: ${label} must be an integer, got ${describe(value)}`);
  }
  if (value < 0 || !Number.isSafeInteger(value)) {
    throw new RangeError(`${fnName}: ${label} must be a non-negative safe integer, got ${value}`);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Model lookup and filters (read-only)
// ---------------------------------------------------------------------------

/**
 * Look up a model record by exact id.
 * @param {string} id Model id, e.g. "gpt-6-astra".
 * @returns {Readonly<object>|null} The frozen model record, or null if unknown.
 */
export function getModel(id) {
  assertId(id, "getModel", "id");
  return modelsById.get(id) ?? null;
}

/**
 * All model records (the frozen internal array; mutate nothing).
 * @returns {ReadonlyArray<Readonly<object>>}
 */
export function listModels() {
  return graph.models;
}

/**
 * Distinct families present in the catalog, sorted by family id.
 * @returns {ReadonlyArray<{id: string, name: string, modelCount: number}>}
 */
export function listFamilies() {
  return families;
}

/**
 * Look up one family summary plus its model records.
 * @param {string} familyId Family id, e.g. "claude".
 * @returns {{id: string, name: string, models: ReadonlyArray<Readonly<object>>}|null}
 */
export function getFamily(familyId) {
  assertId(familyId, "getFamily", "familyId");
  const summary = families.find((family) => family.id === familyId);
  if (!summary) return null;
  const models = graph.models.filter((model) => model.family === familyId);
  return deepFreeze({ id: summary.id, name: summary.name, models });
}

/**
 * Filter models. All options are optional and combine with AND.
 * @param {{family?: string, uncensored?: boolean, zdr?: boolean, route?: string}} [options]
 * @returns {ReadonlyArray<Readonly<object>>} A new frozen array; empty when nothing matches.
 */
export function filterModels(options = {}) {
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError(`filterModels: options must be an object, got ${describe(options)}`);
  }
  const { family, uncensored, zdr, route } = options;
  if (family !== undefined) assertId(family, "filterModels", "options.family");
  if (uncensored !== undefined && typeof uncensored !== "boolean") {
    throw new TypeError(`filterModels: options.uncensored must be a boolean, got ${describe(uncensored)}`);
  }
  if (zdr !== undefined && typeof zdr !== "boolean") {
    throw new TypeError(`filterModels: options.zdr must be a boolean, got ${describe(zdr)}`);
  }
  if (route !== undefined) assertId(route, "filterModels", "options.route");
  const result = graph.models.filter(
    (model) =>
      (family === undefined || model.family === family) &&
      (uncensored === undefined || model.uncensored === uncensored) &&
      (zdr === undefined || model.zdr === zdr) &&
      (route === undefined || model.routes.includes(route))
  );
  return deepFreeze([...result]);
}

// ---------------------------------------------------------------------------
// Scenarios and stored estimates (read-only)
// ---------------------------------------------------------------------------

/**
 * All workload scenarios (the frozen internal array).
 * @returns {ReadonlyArray<Readonly<object>>}
 */
export function listScenarios() {
  return costs.scenarios;
}

/**
 * Look up a scenario by exact id.
 * @param {string} id Scenario id, e.g. "short_chat".
 * @returns {Readonly<object>|null} The frozen scenario record, or null if unknown.
 */
export function getScenario(id) {
  assertId(id, "getScenario", "id");
  return scenariosById.get(id) ?? null;
}

/**
 * Look up one stored estimate row by scenario id and model id.
 * @param {string} scenarioId
 * @param {string} modelId
 * @returns {Readonly<object>|null} The frozen row, or null if absent.
 */
export function getEstimate(scenarioId, modelId) {
  assertId(scenarioId, "getEstimate", "scenarioId");
  assertId(modelId, "getEstimate", "modelId");
  return estimatesByKey.get(estimateKey(scenarioId, modelId)) ?? null;
}

/**
 * Stored estimate rows, optionally filtered. All options combine with AND.
 * @param {{scenarioId?: string, modelId?: string, family?: string}} [options]
 * @returns {ReadonlyArray<Readonly<object>>} A new frozen array; empty when nothing matches.
 */
export function listEstimates(options = {}) {
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError(`listEstimates: options must be an object, got ${describe(options)}`);
  }
  const { scenarioId, modelId, family } = options;
  if (scenarioId !== undefined) assertId(scenarioId, "listEstimates", "options.scenarioId");
  if (modelId !== undefined) assertId(modelId, "listEstimates", "options.modelId");
  if (family !== undefined) assertId(family, "listEstimates", "options.family");
  const result = costs.estimates.filter(
    (row) =>
      (scenarioId === undefined || row.scenario_id === scenarioId) &&
      (modelId === undefined || row.model_id === modelId) &&
      (family === undefined || row.family === family)
  );
  return deepFreeze([...result]);
}

// ---------------------------------------------------------------------------
// Workload-cost arithmetic (pure computation from bundled pricing tiers)
// ---------------------------------------------------------------------------

/**
 * Select the pricing tier for a whole request. Tier selection uses total
 * prompt tokens (fresh input + cached input), matching the data's
 * `prompt_tokens_including_cache` basis: the tier with the greatest
 * `minimum_prompt_tokens` that does not exceed the total wins.
 */
function selectPricingTier(model, totalPromptTokens) {
  let selected = null;
  for (const tier of model.pricing_tiers) {
    if (tier.minimum_prompt_tokens <= totalPromptTokens) {
      if (selected === null || tier.minimum_prompt_tokens > selected.minimum_prompt_tokens) {
        selected = tier;
      }
    }
  }
  if (selected === null) {
    throw new Error(
      `estimateRequestCost: no pricing tier covers ${totalPromptTokens} prompt tokens for model "${model.id}"`
    );
  }
  return selected;
}

/**
 * Compute the illustrative cost of one request for a model from token counts.
 *
 * Arithmetic (per million-token rates, whole-request scope):
 *   input        = inputTokens        * tier.input_per_million        / 1e6
 *   cached_input = cachedInputTokens  * tier.cached_input_per_million / 1e6
 *   output       = outputTokens       * tier.output_per_million       / 1e6
 *   tier         = greatest minimum_prompt_tokens <= inputTokens + cachedInputTokens
 *
 * These are arithmetic projections from public rates, not observed bills.
 *
 * @param {string} modelId Model id present in the bundled catalog.
 * @param {{inputTokens: number, cachedInputTokens?: number, outputTokens: number}} usage
 *   Non-negative safe integers. cachedInputTokens defaults to 0.
 * @returns {Readonly<object>} Frozen result with USD components and totals.
 */
export function estimateRequestCost(modelId, usage) {
  const model = getModel(modelId);
  if (model === null) {
    throw new Error(`estimateRequestCost: unknown model id "${modelId}"`);
  }
  if (usage === null || typeof usage !== "object" || Array.isArray(usage)) {
    throw new TypeError(`estimateRequestCost: usage must be an object, got ${describe(usage)}`);
  }
  assertTokenCount(usage.inputTokens, "estimateRequestCost", "usage.inputTokens");
  assertTokenCount(usage.outputTokens, "estimateRequestCost", "usage.outputTokens");
  const cachedInputTokens =
    usage.cachedInputTokens === undefined
      ? 0
      : assertTokenCount(usage.cachedInputTokens, "estimateRequestCost", "usage.cachedInputTokens");

  const totalPromptTokens = usage.inputTokens + cachedInputTokens;
  const tier = selectPricingTier(model, totalPromptTokens);

  const input = (usage.inputTokens * tier.input_per_million) / 1e6;
  const cachedInput = (cachedInputTokens * tier.cached_input_per_million) / 1e6;
  const output = (usage.outputTokens * tier.output_per_million) / 1e6;
  const costPerRequest = input + cachedInput + output;

  return deepFreeze({
    model_id: model.id,
    model_name: model.name,
    family: model.family,
    currency: tier.currency,
    total_prompt_tokens: totalPromptTokens,
    selected_minimum_prompt_tier: tier.minimum_prompt_tokens,
    components_usd: { input, cached_input: cachedInput, output },
    cost_per_request_usd: costPerRequest,
    cost_per_1000_requests_usd: costPerRequest * 1000,
    disclaimer: DISCLAIMER,
  });
}