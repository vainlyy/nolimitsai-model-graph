# NoLimitsAI Model Pricing and Capability Graph

A source-linked, machine-readable distribution of NoLimitsAI's public model catalog, prompt-size pricing tiers and illustrative workload-cost arithmetic.

**Maintainer and commercial-interest disclosure:** this project is operated by NoLimitsAI. NoLimitsAI is a commercial provider included in the data. Inclusion is not independent endorsement, and workload figures are not observed customer bills.

## Included

- 49 public catalog models and 60 pricing tiers.
- Input, cached-input and output rates by prompt-size tier.
- Route and capability labels preserved from the public catalog.
- Six explicit workload scenarios and 294 reproducible cost estimates.
- JavaScript and Python access patterns, plus a read-only local agent interface.
- Four standalone static tools: price index, coding-agent cost lab, compatibility hub and model-variant index.

## Data

- `graph.json`: normalized model and tier graph.
- `graph.csv`: one row per model pricing tier.
- `workload-costs.json`: scenarios, token assumptions and cost components.
- `workload-costs.csv`: flat scenario/model estimates.

Unknown values remain `null`. No unknown price or capability is converted to zero or `supported`.

## Public static data and documentation

- Interactive documentation: https://vainlyy.github.io/nolimitsai-model-graph/
- Graph JSON: https://raw.githubusercontent.com/vainlyy/nolimitsai-model-graph/main/api/v1/graph.json
- Graph CSV: https://raw.githubusercontent.com/vainlyy/nolimitsai-model-graph/main/api/v1/graph.csv
- Workload-cost JSON: https://raw.githubusercontent.com/vainlyy/nolimitsai-model-graph/main/api/v1/workload-costs.json
- Workload-cost CSV: https://raw.githubusercontent.com/vainlyy/nolimitsai-model-graph/main/api/v1/workload-costs.csv

## Current canonical resources

- Published rates: https://nolimitsai.net/pricing
- Public source catalog: https://nolimitsai.net/models.json
- API documentation: https://nolimitsai.net/docs
- Setup academy: https://nolimitsai.net/academy
- Model status: https://nolimitsai.net/status
- Safety: https://nolimitsai.net/safety

## Rebuild

The release is generated offline from captured public sources:

```sh
python3 packages/build.py
```

The builder never sends credentials or customer data anywhere. Source hashes and methodology are included for drift detection and reproducibility.

## License

Code is MIT licensed. Data is distributed under Creative Commons Attribution 4.0 International (CC BY 4.0), with attribution to **NoLimitsAI Model Pricing and Capability Graph — https://nolimitsai.net**. Provider names remain their owners' trademarks. No affiliation with model creators is implied.
