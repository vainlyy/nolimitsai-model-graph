/**
 * Test suite for nolimitsai-model-catalog. Run with: npm test  (or: node --test test.js)
 *
 * Covers: read-only model lookup, family/scenario filters, stored estimate
 * access, full recomputation of every stored workload-cost estimate from the
 * bundled graph pricing tiers, calculator edge cases (tier boundaries,
 * cache-driven tier selection, validation errors), provenance hashes, and the
 * maintainer/commercial-interest disclosure surface.
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

import * as catalog from "./index.js";

const PACKAGE_DIR = fileURLToPath(new URL(".", import.meta.url));

function near(actual, expected, message, relTol = 1e-9) {
  const tolerance = relTol * Math.max(1, Math.abs(expected));
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: expected ~${expected}, got ${actual} (tolerance ${tolerance})`
  );
}

function sha256OfFile(relativePath) {
  const bytes = readFileSync(new URL(`./${relativePath}`, import.meta.url));
  return { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

// ---------------------------------------------------------------------------
// Metadata and disclosure
// ---------------------------------------------------------------------------

describe("metadata and disclosure", () => {
  test("metadata exposes schema, source provenance and counts", () => {
    assert.equal(catalog.metadata.schema_version, "1.0.0");
    assert.equal(catalog.metadata.generated_at, "2026-12-23");
    assert.equal(catalog.metadata.model_count, 49);
    assert.equal(catalog.metadata.scenario_count, 6);
    assert.equal(catalog.metadata.estimate_count, 294);
    assert.equal(catalog.metadata.source.url, "https://nolimitsai.net/models.json");
    assert.equal(
      catalog.metadata.source.sha256,
      "ce7e7c24e98435c81dc1893b51f333f695b14adb3b6b95f84e24fada59df6944"
    );
    assert.ok(catalog.metadata.provenance && typeof catalog.metadata.provenance === "object");
  });

  test("maintainer/commercial-interest disclosure is prominent and verbatim", () => {
    assert.equal(catalog.metadata.maintainer.name, "NoLimitsAI");
    assert.equal(catalog.metadata.maintainer.commercial_interest, true);
    assert.equal(
      catalog.MAINTAINER_DISCLOSURE,
      "Maintained from NoLimitsAI's public catalog. NoLimitsAI is a commercial provider included in this data; inclusion is not independent endorsement."
    );
    assert.match(catalog.DISCLAIMER, /not observed bills/);
    assert.match(catalog.DISCLAIMER, /independent endorsements/);
    assert.match(catalog.DISCLAIMER, /Prompt tokens include fresh and cached input for tier selection/i);
  });

  test("module performs no runtime fetching", () => {
    const source = readFileSync(new URL("./index.js", import.meta.url), "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(/, "index.js must not fetch at runtime");
    assert.doesNotMatch(source, /https?:\/\/[^"'\s]*models\.json["']?\s*\)/, "no remote model URLs may be requested");
  });
});

// ---------------------------------------------------------------------------
// Read-only model lookup
// ---------------------------------------------------------------------------

describe("read-only model lookup", () => {
  test("listModels returns 49 frozen records", () => {
    const models = catalog.listModels();
    assert.equal(models.length, 49);
    assert.ok(Object.isFrozen(models));
    for (const model of models) {
      assert.ok(Object.isFrozen(model), `model ${model.id} must be frozen`);
      assert.ok(Object.isFrozen(model.pricing_tiers));
      assert.ok(Object.isFrozen(model.routes));
      assert.ok(Object.isFrozen(model.capabilities));
    }
  });

  test("getModel returns the expected record", () => {
    const model = catalog.getModel("gpt-6-astra");
    assert.ok(model);
    assert.equal(model.id, "gpt-6-astra");
    assert.equal(model.name, "GPT-6 Astra");
    assert.equal(model.family, "gpt");
    assert.equal(model.family_name, "GPT");
    assert.equal(model.pricing_tiers.length, 2);
    assert.equal(model.pricing_tiers[0].minimum_prompt_tokens, 0);
    assert.equal(model.pricing_tiers[1].minimum_prompt_tokens, 272001);
    assert.equal(model.context_tokens, 400000);
    assert.equal(model.zdr, false);
    assert.equal(model.uncensored, false);
    assert.deepEqual([...model.routes], ["api", "cli", "web_chat"]);
    assert.equal(model.evidence.model_url, "https://nolimitsai.net/models/gpt-6-astra");
  });

  test("getModel handles null context_tokens without inventing a value", () => {
    const model = catalog.getModel("kimi-k3.1-pro-abliterated");
    assert.ok(model);
    assert.equal(model.context_tokens, null);
    assert.equal(model.zdr, true);
    assert.equal(model.uncensored, true);
  });

  test("unknown and invalid ids behave predictably", () => {
    assert.equal(catalog.getModel("no-such-model"), null);
    assert.throws(() => catalog.getModel(""), TypeError);
    assert.throws(() => catalog.getModel(42), TypeError);
  });

  test("records reject mutation (deep freeze)", () => {
    const model = catalog.getModel("gpt-6-astra");
    assert.throws(() => { model.name = "Hacked"; }, TypeError);
    assert.throws(() => { model.pricing_tiers[0].input_per_million = 99; }, TypeError);
    assert.throws(() => { model.routes.push("soap"); }, TypeError);
    assert.throws(() => catalog.listModels().push({}), TypeError);
    assert.throws(() => { catalog.metadata.model_count = 0; }, TypeError);
  });
});

// ---------------------------------------------------------------------------
// Family filters
// ---------------------------------------------------------------------------

describe("family filters", () => {
  test("listFamilies matches the catalog summary exactly", () => {
    const families = catalog.listFamilies();
    assert.deepEqual(
      families.map((f) => [f.id, f.name, f.modelCount]),
      [
        ["claude", "Claude", 12],
        ["deepseek", "DeepSeek", 8],
        ["glm", "GLM", 6],
        ["google", "Gemini", 3],
        ["gpt", "GPT", 11],
        ["grok", "Grok", 3],
        ["kimi", "Kimi", 3],
        ["qwen", "Qwen", 1],
        ["xiaomi", "MiMo", 2],
      ]
    );
    const total = families.reduce((sum, f) => sum + f.modelCount, 0);
    assert.equal(total, 49);
    assert.ok(Object.isFrozen(families));
  });

  test("getFamily returns its models", () => {
    const gpt = catalog.getFamily("gpt");
    assert.ok(gpt);
    assert.equal(gpt.id, "gpt");
    assert.equal(gpt.models.length, 11);
    assert.ok(gpt.models.every((m) => m.family === "gpt"));
    assert.ok(Object.isFrozen(gpt.models));
    assert.equal(catalog.getFamily("nope"), null);
    assert.throws(() => catalog.getFamily(7), TypeError);
  });

  test("filterModels by family", () => {
    const claude = catalog.filterModels({ family: "claude" });
    assert.equal(claude.length, 12);
    assert.ok(claude.every((m) => m.family === "claude"));
    assert.ok(Object.isFrozen(claude));
    assert.deepEqual(catalog.filterModels({ family: "no-such-family" }), []);
  });

  test("filterModels by uncensored and zdr flags", () => {
    const uncensored = catalog.filterModels({ uncensored: true });
    assert.equal(uncensored.length, 8);
    const ids = new Set(uncensored.map((m) => m.id));
    assert.ok(ids.has("glm-5.3-uncensored"));
    assert.ok(ids.has("deepseek-v4-pro-uncensored"));
    assert.ok(ids.has("qwen4-abliterated"));
    assert.ok(ids.has("kimi-k3.1-pro-abliterated"));

    const zdr = catalog.filterModels({ zdr: true });
    assert.equal(zdr.length, 1);
    assert.equal(zdr[0].id, "kimi-k3.1-pro-abliterated");
  });

  test("filterModels combines options with AND and validates them", () => {
    const glmUncensored = catalog.filterModels({ family: "glm", uncensored: true });
    assert.deepEqual(
      glmUncensored.map((m) => m.id).sort(),
      ["glm-5.3-abliterated", "glm-5.3-flash-uncensored", "glm-5.3-uncensored"]
    );
    assert.equal(catalog.filterModels({ route: "web_chat" }).length, 49);
    assert.throws(() => catalog.filterModels({ family: 5 }), TypeError);
    assert.throws(() => catalog.filterModels({ uncensored: "yes" }), TypeError);
    assert.throws(() => catalog.filterModels({ zdr: 1 }), TypeError);
  });
});

// ---------------------------------------------------------------------------
// Scenarios and stored estimates
// ---------------------------------------------------------------------------

describe("scenarios and stored estimates", () => {
  const EXPECTED_SCENARIOS = [
    ["short_chat", "Short chat response", 700, 0, 350],
    ["everyday_chat", "Everyday chat response", 4000, 0, 1200],
    ["detailed_chat", "Detailed chat response", 16000, 0, 4000],
    ["coding_agent_session", "Illustrative coding-agent request", 40000, 0, 800],
    ["cache_heavy_agent_session", "Illustrative cache-heavy coding-agent request", 8000, 32000, 800],
    ["long_context_review", "Illustrative long-context review", 300000, 0, 6000],
  ];

  test("the six bundled scenarios match the generated data", () => {
    const scenarios = catalog.listScenarios();
    assert.equal(scenarios.length, 6);
    assert.ok(Object.isFrozen(scenarios));
    assert.deepEqual(
      scenarios.map((s) => [s.id, s.name, s.input_tokens, s.cached_input_tokens, s.output_tokens]),
      EXPECTED_SCENARIOS
    );
  });

  test("getScenario behaves", () => {
    assert.equal(catalog.getScenario("short_chat").output_tokens, 350);
    assert.equal(catalog.getScenario("nope"), null);
    assert.throws(() => catalog.getScenario(null), TypeError);
  });

  test("getEstimate spot-checks known values", () => {
    const row = catalog.getEstimate("short_chat", "gpt-6-astra");
    assert.ok(row);
    near(row.estimate.cost_per_request_usd, 0.0007875, "gpt-6-astra short_chat per-request cost");
    near(row.estimate.cost_per_1000_requests_usd, 0.7875, "gpt-6-astra short_chat per-1000 cost");
    assert.equal(row.estimate.selected_minimum_prompt_tier, 0);
    assert.equal(row.model_url, "https://nolimitsai.net/models/gpt-6-astra");

    const tiered = catalog.getEstimate("long_context_review", "gpt-6-astra");
    assert.ok(tiered);
    assert.equal(tiered.estimate.selected_minimum_prompt_tier, 272001);
    assert.equal(catalog.getEstimate("short_chat", "nope"), null);
  });

  test("listEstimates filters combine with AND", () => {
    assert.equal(catalog.listEstimates({ scenarioId: "everyday_chat" }).length, 49);
    assert.equal(catalog.listEstimates({ modelId: "gpt-6-astra" }).length, 6);
    assert.equal(catalog.listEstimates({ family: "grok" }).length, 18); // 3 models x 6 scenarios
    assert.equal(catalog.listEstimates({ family: "grok", scenarioId: "short_chat" }).length, 3);
    assert.throws(() => catalog.listEstimates({ family: 3 }), TypeError);
  });
});

// ---------------------------------------------------------------------------
// Workload-cost arithmetic: full recomputation against every stored estimate
// ---------------------------------------------------------------------------

describe("workload-cost arithmetic matches the generated data", () => {
  test("calculator reproduces all 294 stored estimates from graph pricing", () => {
    const rows = catalog.listEstimates();
    assert.equal(rows.length, 294);
    for (const row of rows) {
      const scenario = catalog.getScenario(row.scenario_id);
      assert.ok(scenario, `scenario ${row.scenario_id} must exist`);
      const computed = catalog.estimateRequestCost(row.model_id, {
        inputTokens: scenario.input_tokens,
        cachedInputTokens: scenario.cached_input_tokens,
        outputTokens: scenario.output_tokens,
      });
      const label = `${row.scenario_id}/${row.model_id}`;
      assert.equal(computed.model_name, row.model_name, `${label}: model_name drift`);
      assert.equal(computed.family, row.family, `${label}: family drift`);
      assert.equal(computed.currency, row.estimate.currency, `${label}: currency drift`);
      assert.equal(
        computed.total_prompt_tokens,
        scenario.input_tokens + scenario.cached_input_tokens,
        `${label}: total prompt tokens`
      );
      assert.equal(
        computed.selected_minimum_prompt_tier,
        row.estimate.selected_minimum_prompt_tier,
        `${label}: selected tier`
      );
      near(computed.components_usd.input, row.estimate.components_usd.input, `${label}: input component`);
      near(computed.components_usd.cached_input, row.estimate.components_usd.cached_input, `${label}: cached component`);
      near(computed.components_usd.output, row.estimate.components_usd.output, `${label}: output component`);
      near(computed.cost_per_request_usd, row.estimate.cost_per_request_usd, `${label}: per-request cost`);
      near(computed.cost_per_1000_requests_usd, row.estimate.cost_per_1000_requests_usd, `${label}: per-1000 cost`);
    }
  });

  test("stored estimates are internally consistent", () => {
    for (const row of catalog.listEstimates()) {
      const { components_usd: c, cost_per_request_usd: total, cost_per_1000_requests_usd: per1000 } = row.estimate;
      near(c.input + c.cached_input + c.output, total, `${row.scenario_id}/${row.model_id}: components sum`);
      near(total * 1000, per1000, `${row.scenario_id}/${row.model_id}: per-1000 scaling`);
      assert.equal(row.estimate.currency, "USD");
    }
  });

  test("coverage: every scenario x every model pair has exactly one estimate", () => {
    const seen = new Set();
    for (const row of catalog.listEstimates()) {
      const key = `${row.scenario_id}\u0000${row.model_id}`;
      assert.ok(!seen.has(key), `duplicate estimate for ${key}`);
      seen.add(key);
      assert.ok(catalog.getModel(row.model_id), `estimate references unknown model ${row.model_id}`);
      assert.ok(catalog.getScenario(row.scenario_id), `estimate references unknown scenario ${row.scenario_id}`);
    }
    for (const scenario of catalog.listScenarios()) {
      for (const model of catalog.listModels()) {
        assert.ok(
          catalog.getEstimate(scenario.id, model.id),
          `missing estimate for ${scenario.id}/${model.id}`
        );
      }
    }
    assert.equal(seen.size, 294);
  });

  test("selected tier honors the prompt-tokens-including-cache basis", () => {
    // Fresh tokens alone stay under the second tier threshold...
    const below = catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 272000, outputTokens: 0 });
    assert.equal(below.selected_minimum_prompt_tier, 0);
    // ...but one more token crosses it.
    const at = catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 272001, outputTokens: 0 });
    assert.equal(at.selected_minimum_prompt_tier, 272001);
    // ...and cached tokens also count toward tier selection.
    const viaCache = catalog.estimateRequestCost("gpt-6-astra", {
      inputTokens: 1000,
      cachedInputTokens: 271001,
      outputTokens: 0,
    });
    assert.equal(viaCache.selected_minimum_prompt_tier, 272001);
  });
});

// ---------------------------------------------------------------------------
// Calculator edge cases
// ---------------------------------------------------------------------------

describe("estimateRequestCost edge cases", () => {
  test("computes components from per-million rates", () => {
    const cost = catalog.estimateRequestCost("gpt-6-luna", {
      inputTokens: 1000,
      cachedInputTokens: 1000,
      outputTokens: 1000,
    });
    // Tier 0 rates for gpt-6-luna: input 0.075, cached 0.015, output 0.075 per million.
    near(cost.components_usd.input, 0.000075, "input component");
    near(cost.components_usd.cached_input, 0.000015, "cached component");
    near(cost.components_usd.output, 0.000075, "output component");
    near(cost.cost_per_request_usd, 0.000165, "per-request total");
    near(cost.cost_per_1000_requests_usd, 0.165, "per-1000 total");
    assert.equal(cost.currency, "USD");
    assert.equal(cost.disclaimer, catalog.DISCLAIMER);
  });

  test("tier boundary values are exact where arithmetic is exact", () => {
    const below = catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 272000, outputTokens: 0 });
    near(below.cost_per_request_usd, 0.204, "272000 tokens at $0.75/M");
    const at = catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 272001, outputTokens: 0 });
    near(at.cost_per_request_usd, 0.53040195, "272001 tokens at $1.95/M");
  });

  test("zero cached input defaults and zero totals", () => {
    const cost = catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 100, outputTokens: 0 });
    assert.equal(cost.components_usd.cached_input, 0);
    assert.equal(cost.total_prompt_tokens, 100);
    const zero = catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 0, outputTokens: 0 });
    assert.equal(zero.cost_per_request_usd, 0);
  });

  test("returns frozen results", () => {
    const cost = catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 10, outputTokens: 10 });
    assert.ok(Object.isFrozen(cost));
    assert.ok(Object.isFrozen(cost.components_usd));
    assert.throws(() => { cost.cost_per_request_usd = 1; }, TypeError);
  });

  test("validates inputs", () => {
    assert.throws(() => catalog.estimateRequestCost("no-such-model", { inputTokens: 1, outputTokens: 1 }), Error);
    assert.throws(() => catalog.estimateRequestCost("gpt-6-astra", null), TypeError);
    assert.throws(() => catalog.estimateRequestCost("gpt-6-astra", []), TypeError);
    assert.throws(() => catalog.estimateRequestCost("gpt-6-astra", { outputTokens: 1 }), TypeError);
    assert.throws(() => catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 1 }), TypeError);
    assert.throws(() => catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 1.5, outputTokens: 1 }), TypeError);
    assert.throws(() => catalog.estimateRequestCost("gpt-6-astra", { inputTokens: -1, outputTokens: 1 }), RangeError);
    assert.throws(
      () => catalog.estimateRequestCost("gpt-6-astra", { inputTokens: 1, cachedInputTokens: "x", outputTokens: 1 }),
      TypeError
    );
    assert.throws(
      () =>
        catalog.estimateRequestCost("gpt-6-astra", {
          inputTokens: 1,
          outputTokens: Number.MAX_SAFE_INTEGER + 1,
        }),
      RangeError
    );
  });
});

// ---------------------------------------------------------------------------
// Bundled data provenance
// ---------------------------------------------------------------------------

describe("bundled data provenance", () => {
  test("copied files match PROVENANCE.json byte-for-byte via sha256", () => {
    const provenance = JSON.parse(readFileSync(new URL("./data/PROVENANCE.json", import.meta.url), "utf8"));
    assert.equal(provenance.files.length, 2);
    for (const entry of provenance.files) {
      const actual = sha256OfFile(entry.path);
      assert.equal(actual.bytes, entry.bytes, `${entry.path}: byte size`);
      assert.equal(actual.sha256, entry.sha256, `${entry.path}: sha256`);
    }
  });

  test("derivation chain is intact inside the bundled data", () => {
    const graphHash = sha256OfFile("data/graph.json").sha256;
    const graph = JSON.parse(readFileSync(new URL("./data/graph.json", import.meta.url), "utf8"));
    const costs = JSON.parse(readFileSync(new URL("./data/workload-costs.json", import.meta.url), "utf8"));
    // workload-costs.json declares which graph it was derived from.
    assert.equal(costs.source_graph_sha256, graphHash, "workload-costs must reference the bundled graph bytes");
    // graph.json declares its upstream first-party snapshot.
    assert.equal(graph.source.sha256, "ce7e7c24e98435c81dc1893b51f333f695b14adb3b6b95f84e24fada59df6944");
    assert.equal(graph.source.source_model_count, 49);
    assert.equal(graph.model_count, graph.models.length);
    assert.equal(graph.maintainer.commercial_interest, true);
  });
});

// ---------------------------------------------------------------------------
// Packaging surface
// ---------------------------------------------------------------------------

describe("packaging surface", () => {
  test("required files exist and carry their disclosures", () => {
    const required = [
      "package.json",
      "index.js",
      "index.d.ts",
      "test.js",
      "README.md",
      "LICENSE-CODE",
      "LICENSE-DATA",
      "CITATION.cff",
      "METHODOLOGY.md",
    ];
    for (const file of required) {
      assert.ok(readFileSync(new URL(`./${file}`, import.meta.url)).length > 0, `${file} must exist and be non-empty`);
    }
    const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
    assert.equal(pkg.private, true, "package.json must set private:true to prevent accidental publication");
    assert.equal(pkg.type, "module");
    assert.equal(pkg.dependencies, undefined);
    assert.equal(pkg.devDependencies, undefined);
    assert.match(readFileSync(new URL("./LICENSE-CODE", import.meta.url), "utf8"), /MIT License|Permission is hereby granted/);
    const licenseData = readFileSync(new URL("./LICENSE-DATA", import.meta.url), "utf8");
    assert.match(licenseData, /Creative Commons/);
    assert.match(licenseData, /CC BY 4\.0|Attribution 4\.0 International/);
    assert.match(readFileSync(new URL("./CITATION.cff", import.meta.url), "utf8"), /cff-version/);
  });
});