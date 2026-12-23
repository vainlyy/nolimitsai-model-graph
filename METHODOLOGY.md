# Methodology

## Source and scope

The graph normalizes `https://nolimitsai.net/models.json`, captured on 2026-12-23 with SHA-256 `ce7e7c24e98435c81dc1893b51f333f695b14adb3b6b95f84e24fada59df6944`. Supporting captures and hashes are recorded in `data/source-manifest.json`.

This is first-party public-catalog normalization. It is not independent model authentication, quality benchmarking, availability testing or verification that third-party official list prices are current.

## Normalization

Each source model retains its exact ID, name, family, routes, context limit, ZDR flag, uncensored flag and capability labels. Every prompt-size tier retains its minimum prompt threshold, input, cached-input and output rates, basis and scope. Missing source values become JSON `null`, never numeric zero.

## Cost arithmetic

For each scenario:

- `total_prompt_tokens = fresh_input_tokens + cached_input_tokens`.
- Select the pricing tier with the highest `minimum_prompt_tokens` not exceeding total prompt tokens.
- `input_cost = fresh_input_tokens × input_rate / 1,000,000`.
- `cached_cost = cached_input_tokens × cached_input_rate / 1,000,000`.
- `output_cost = output_tokens × output_rate / 1,000,000`.
- Total cost is the sum of those components; the per-1,000 figure multiplies it by 1,000.

The scenarios are illustrative arithmetic, not observed bills, forecasts, quality comparisons or claims that a model can complete a task. Actual usage and charges can differ.

## Editorial controls

No fabricated search volume, reviews, rankings, partnerships or superlatives. Every satellite discloses NoLimitsAI ownership and commercial interest. Comparisons must include limitations and link to current first-party resources.
