/* AI API Price Index — vanilla JS, no dependencies, no network requests.
 * All data is embedded locally in data.js (window.PRICE_INDEX_DATA).
 * Deterministic: same embedded data always renders the same output, and the
 * self-check below recomputes every embedded estimate from tier data.
 */
(function () {
  "use strict";

  var D = window.PRICE_INDEX_DATA;
  var tbody = document.getElementById("table-body");
  var selfcheckEl = document.getElementById("selfcheck");

  if (!D || !D.meta || !Array.isArray(D.models) || !tbody || !selfcheckEl) {
    if (selfcheckEl) {
      selfcheckEl.textContent = "Self-check FAILED: embedded data (data.js) is missing or malformed.";
      selfcheckEl.classList.add("selfcheck-fail");
    }
    return;
  }

  // ---------- indexes ----------
  var modelById = {};
  D.models.forEach(function (m) { modelById[m.id] = m; });
  var scenarioById = {};
  D.scenarios.forEach(function (s) { scenarioById[s.id] = s; });
  var estimateByKey = {};
  D.estimates.forEach(function (e) { estimateByKey[e.modelId + "|" + e.scenarioId] = e; });

  function baseTier(model) {
    var best = null;
    model.tiers.forEach(function (t) {
      if (best === null || t.minPromptTokens < best.minPromptTokens) best = t;
    });
    return best;
  }

  function upperTier(model) {
    return model.tiers.length > 1 ? model.tiers[model.tiers.length - 1] : null;
  }

  // ---------- formatting ----------
  function fmtInt(n) {
    return (n === null || n === undefined) ? "—" : n.toLocaleString("en-US");
  }

  function trimZeros(s) {
    return s.indexOf(".") !== -1 ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
  }

  function fmtUSD(v) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    var abs = Math.abs(v);
    var frac = abs >= 1 ? 4 : abs >= 0.01 ? 6 : 10;
    return "$" + trimZeros(v.toFixed(frac));
  }

  function fmtPricePerMillion(v) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    return "$" + trimZeros(v.toFixed(4));
  }

  // ---------- deterministic self-check ----------
  function selfCheck() {
    var issues = [];
    function fail(msg) { issues.push(msg); }

    if (D.models.length !== D.meta.modelCount) {
      fail("model count " + D.models.length + " != meta.modelCount " + D.meta.modelCount);
    }
    if (D.scenarios.length !== D.meta.scenarioCount) {
      fail("scenario count " + D.scenarios.length + " != meta.scenarioCount " + D.meta.scenarioCount);
    }
    if (D.estimates.length !== D.meta.estimateCount) {
      fail("estimate count " + D.estimates.length + " != meta.estimateCount " + D.meta.estimateCount);
    }
    if (D.estimates.length !== D.models.length * D.scenarios.length) {
      fail("estimate coverage " + D.estimates.length + " != models x scenarios " +
           (D.models.length * D.scenarios.length));
    }

    var seen = {};
    D.estimates.forEach(function (e) {
      var key = e.modelId + "|" + e.scenarioId;
      if (seen[key]) fail("duplicate estimate for " + key);
      seen[key] = true;

      var model = modelById[e.modelId];
      var sc = scenarioById[e.scenarioId];
      if (!model) { fail("estimate for unknown model " + e.modelId); return; }
      if (!sc) { fail("estimate for unknown scenario " + e.scenarioId); return; }

      // Recompute from tier data; must match the embedded estimate.
      var totalPrompt = sc.inputTokens + sc.cachedInputTokens;
      var sel = null;
      model.tiers.forEach(function (t) {
        if (t.minPromptTokens <= totalPrompt &&
            (sel === null || t.minPromptTokens > sel.minPromptTokens)) sel = t;
      });
      if (!sel) { fail("no tier covers the prompt size for " + key); return; }

      var inp = sc.inputTokens / 1e6 * sel.inputPerMillion;
      var cac = sc.cachedInputTokens / 1e6 * sel.cachedInputPerMillion;
      var out = sc.outputTokens / 1e6 * sel.outputPerMillion;

      if (sel.minPromptTokens !== e.tierMinPromptTokens) fail("tier mismatch for " + key);
      if (Math.abs(inp - e.inputUsd) > 1e-9) fail("input component mismatch for " + key);
      if (Math.abs(cac - e.cachedUsd) > 1e-9) fail("cached component mismatch for " + key);
      if (Math.abs(out - e.outputUsd) > 1e-9) fail("output component mismatch for " + key);
      if (Math.abs(inp + cac + out - e.perRequest) > 1e-9) fail("per-request mismatch for " + key);
      if (Math.abs((inp + cac + out) * 1000 - e.per1000) > 1e-6) fail("per-1000 mismatch for " + key);
    });

    D.models.forEach(function (m) {
      D.scenarios.forEach(function (s) {
        if (!seen[m.id + "|" + s.id]) fail("missing estimate for " + m.id + "|" + s.id);
      });
    });

    if (issues.length === 0) {
      selfcheckEl.textContent =
        "Self-check passed: " + D.models.length + " models x " + D.scenarios.length +
        " scenarios = " + D.estimates.length + " estimates recomputed from tier data; " +
        "catalog source " + D.meta.catalogSource.url + " (sha256 " +
        D.meta.catalogSource.sha256.slice(0, 12) + "…), snapshot " + D.meta.generatedAt + ".";
      selfcheckEl.classList.add("selfcheck-pass");
    } else {
      selfcheckEl.textContent =
        "Self-check FAILED (" + issues.length + " issue" + (issues.length === 1 ? "" : "s") +
        "): " + issues.slice(0, 5).join("; ") + (issues.length > 5 ? "; …" : "");
      selfcheckEl.classList.add("selfcheck-fail");
    }
  }

  // ---------- controls ----------
  var searchInput = document.getElementById("search-input");
  var familySelect = document.getElementById("family-select");
  var scenarioSelect = document.getElementById("scenario-select");
  var resetButton = document.getElementById("reset-button");
  var scenarioPanel = document.getElementById("scenario-panel");
  var tierNote = document.getElementById("tier-note");
  var resultCount = document.getElementById("result-count");

  var state = {
    query: "",
    family: "all",
    scenarioId: D.scenarios[0].id,
    sortKey: "name",
    sortDir: 1 // 1 = ascending, -1 = descending
  };

  // Family options (sorted, from data).
  var families = {};
  D.models.forEach(function (m) { families[m.familyName] = true; });
  Object.keys(families).sort(function (a, b) { return a.localeCompare(b); })
    .forEach(function (f) {
      var opt = document.createElement("option");
      opt.value = f;
      opt.textContent = f;
      familySelect.appendChild(opt);
    });

  // Scenario options.
  D.scenarios.forEach(function (s) {
    var opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.name;
    scenarioSelect.appendChild(opt);
  });
  scenarioSelect.value = state.scenarioId;

  function currentScenario() { return scenarioById[state.scenarioId]; }

  function totalPromptTokens(sc) { return sc.inputTokens + sc.cachedInputTokens; }

  function modelsAboveTier(sc) {
    var tp = totalPromptTokens(sc);
    return D.models.filter(function (m) {
      var ut = upperTier(m);
      return ut !== null && tp >= ut.minPromptTokens;
    }).length;
  }

  // ---------- row rendering ----------
  function noteChips(model, sc) {
    var chips = [];
    var tp = totalPromptTokens(sc);
    var ut = upperTier(model);

    if (model.pricingEvidence === "unverified") {
      chips.push({ text: "Pricing unverified in catalog", kind: "warn" });
    }
    if (ut !== null && tp >= ut.minPromptTokens) {
      chips.push({ text: "Higher tier applies: prompt ≥ " + fmtInt(ut.minPromptTokens) + " tokens", kind: "warn" });
    } else if (ut !== null) {
      chips.push({ text: "Tiered: rates rise at ≥ " + fmtInt(ut.minPromptTokens) + " prompt tokens", kind: "info" });
    }
    if (model.contextTokens !== null && tp > model.contextTokens) {
      chips.push({ text: "Scenario prompt exceeds listed context (" + fmtInt(model.contextTokens) + ")", kind: "warn" });
    }
    return chips;
  }

  function makeCell(tag, className, text) {
    var cell = document.createElement(tag);
    if (className) cell.className = className;
    if (text !== undefined && text !== null) cell.textContent = text;
    return cell;
  }

  function buildRow(model, sc) {
    var est = estimateByKey[model.id + "|" + sc.id];
    var bt = baseTier(model);

    var tr = document.createElement("tr");

    // Model (with link, badges, provenance date).
    var tdName = makeCell("td", "cell-name");
    var nameLink = document.createElement("a");
    nameLink.className = "model-link";
    nameLink.href = model.modelUrl;
    nameLink.rel = "noopener";
    nameLink.textContent = model.name;
    tdName.appendChild(nameLink);

    var badgeLine = document.createElement("span");
    badgeLine.className = "badges";
    if (model.zdr) {
      var zb = document.createElement("span");
      zb.className = "badge";
      zb.textContent = "ZDR";
      zb.title = "Zero data retention (per catalog)";
      badgeLine.appendChild(zb);
    }
    if (model.uncensored) {
      var ub = document.createElement("span");
      ub.className = "badge";
      ub.textContent = "uncensored";
      badgeLine.appendChild(ub);
    }
    if (badgeLine.childNodes.length) tdName.appendChild(badgeLine);

    var caps = model.capabilities || {};
    var capLine = document.createElement("span");
    capLine.className = "model-meta";
    var capParts = [];
    ["vision", "tools", "streaming"].forEach(function (k) {
      if (caps[k]) capParts.push(k + ": " + caps[k]);
    });
    capLine.textContent = capParts.join(" · ");
    if (capParts.length) tdName.appendChild(capLine);

    var checkedLine = document.createElement("span");
    checkedLine.className = "model-meta";
    checkedLine.textContent = "rates checked " + model.pricingCheckedAt;
    tdName.appendChild(checkedLine);
    tr.appendChild(tdName);

    tr.appendChild(makeCell("td", null, model.familyName));
    tr.appendChild(makeCell("td", "num",
      model.contextTokens === null ? "not listed" : fmtInt(model.contextTokens)));
    tr.appendChild(makeCell("td", "num mono", bt ? fmtPricePerMillion(bt.inputPerMillion) : "—"));
    tr.appendChild(makeCell("td", "num mono", bt ? fmtPricePerMillion(bt.outputPerMillion) : "—"));
    tr.appendChild(makeCell("td", "num mono strong", est ? fmtUSD(est.perRequest) : "—"));
    tr.appendChild(makeCell("td", "num mono strong", est ? fmtUSD(est.per1000) : "—"));

    var tdNotes = makeCell("td", "cell-notes");
    var chips = noteChips(model, sc);
    if (chips.length === 0) {
      tdNotes.textContent = "—";
    } else {
      chips.forEach(function (c) {
        var chip = document.createElement("span");
        chip.className = "chip chip-" + c.kind;
        chip.textContent = c.text;
        tdNotes.appendChild(chip);
      });
    }
    tr.appendChild(tdNotes);

    return tr;
  }

  // ---------- filtering + sorting + render ----------
  function filteredModels() {
    var q = state.query.toLowerCase();
    return D.models.filter(function (m) {
      if (state.family !== "all" && m.familyName !== state.family) return false;
      if (!q) return true;
      return m.name.toLowerCase().indexOf(q) !== -1 ||
             m.id.toLowerCase().indexOf(q) !== -1 ||
             m.familyName.toLowerCase().indexOf(q) !== -1;
    });
  }

  function comparator() {
    var dir = state.sortDir;
    if (state.sortKey === "input") {
      return function (a, b) {
        var ta = baseTier(a), tb = baseTier(b);
        var va = ta ? ta.inputPerMillion : Infinity;
        var vb = tb ? tb.inputPerMillion : Infinity;
        if (va !== vb) return (va - vb) * dir;
        return a.name.localeCompare(b.name);
      };
    }
    if (state.sortKey === "output") {
      return function (a, b) {
        var ta = baseTier(a), tb = baseTier(b);
        var va = ta ? ta.outputPerMillion : Infinity;
        var vb = tb ? tb.outputPerMillion : Infinity;
        if (va !== vb) return (va - vb) * dir;
        return a.name.localeCompare(b.name);
      };
    }
    return function (a, b) {
      var r = a.name.localeCompare(b.name);
      return r !== 0 ? r * dir : a.id.localeCompare(b.id);
    };
  }

  function updateSortHeaders() {
    ["name", "input", "output"].forEach(function (key) {
      var th = document.getElementById("th-" + key);
      var btn = th.querySelector(".sort-button");
      var arrow = btn.querySelector(".sort-arrow");
      if (state.sortKey === key) {
        th.setAttribute("aria-sort", state.sortDir === 1 ? "ascending" : "descending");
        arrow.textContent = state.sortDir === 1 ? " ▲" : " ▼";
      } else {
        th.setAttribute("aria-sort", "none");
        arrow.textContent = "";
      }
    });
  }

  function render() {
    var sc = currentScenario();
    var models = filteredModels().sort(comparator());

    tbody.textContent = "";
    if (models.length === 0) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 8;
      td.className = "empty-cell";
      td.textContent = "No models match the current search and family filter.";
      tr.appendChild(td);
      tbody.appendChild(tr);
      resultCount.textContent = "0 of " + D.models.length + " models shown.";
    } else {
      var frag = document.createDocumentFragment();
      models.forEach(function (m) { frag.appendChild(buildRow(m, sc)); });
      tbody.appendChild(frag);
      resultCount.textContent = models.length + " of " + D.models.length + " models shown.";
    }

    // Scenario assumption panel (explicit token assumptions).
    var tp = totalPromptTokens(sc);
    scenarioPanel.textContent = "";
    var strong = document.createElement("strong");
    strong.textContent = sc.name + ": ";
    scenarioPanel.appendChild(strong);
    scenarioPanel.appendChild(document.createTextNode(
      "assumes per request " + fmtInt(sc.inputTokens) + " fresh input tokens + " +
      fmtInt(sc.cachedInputTokens) + " cached input tokens + " + fmtInt(sc.outputTokens) +
      " output tokens (" + fmtInt(tp) + " total prompt tokens; pricing tier is selected " +
      "from total prompt tokens). Costs shown are in USD."));

    // Global tier warning note.
    var above = modelsAboveTier(sc);
    var tieredCount = D.models.filter(function (m) { return upperTier(m) !== null; }).length;
    tierNote.textContent =
      "Pricing tier warning: " + tieredCount + " models charge higher rates once total prompt " +
      "tokens cross a threshold. For this scenario, " + above + " model" + (above === 1 ? "" : "s") +
      " are priced at the higher tier; all estimates use the tier that applies.";

    // Column sublabels naming the scenario.
    document.getElementById("th-scenario-label").textContent = "(" + sc.name + ")";
    document.getElementById("th-scenario-label-2").textContent = "(" + sc.name + ")";

    updateSortHeaders();
  }

  // ---------- events ----------
  searchInput.addEventListener("input", function () {
    state.query = searchInput.value.trim();
    render();
  });

  familySelect.addEventListener("change", function () {
    state.family = familySelect.value;
    render();
  });

  scenarioSelect.addEventListener("change", function () {
    state.scenarioId = scenarioSelect.value;
    render();
  });

  resetButton.addEventListener("click", function () {
    state.query = "";
    state.family = "all";
    searchInput.value = "";
    familySelect.value = "all";
    render();
    searchInput.focus();
  });

  Array.prototype.forEach.call(document.querySelectorAll(".sort-button"), function (btn) {
    btn.addEventListener("click", function () {
      var key = btn.getAttribute("data-sort-key");
      if (state.sortKey === key) {
        state.sortDir = -state.sortDir;
      } else {
        state.sortKey = key;
        state.sortDir = 1;
      }
      render();
    });
  });

  // ---------- footer text from data ----------
  document.getElementById("footer-disclaimer-text").textContent = D.meta.disclaimer;
  document.getElementById("footer-method-text").textContent = D.meta.methodology;
  document.getElementById("footer-disclosure-text").textContent = D.meta.disclosure + " " +
    (D.meta.maintainer && D.meta.maintainer.disclosure ? D.meta.maintainer.disclosure : "");

  var provList = document.getElementById("provenance-list");
  [
    "Catalog source: " + D.meta.catalogSource.url +
      " (sha256 " + D.meta.catalogSource.sha256 + "), snapshot " + D.meta.generatedAt + ".",
    "Scenario cost estimates: data/workload-costs.json (generated " + D.meta.workloadGeneratedAt +
      "; derived from data/graph.json, sha256 " + D.meta.graphFile.sha256 + ").",
    "Per-model rate check dates are shown in each row (“rates checked …”); individual dates range " +
      "across the catalog and are preserved as published.",
    "This page embeds the data locally (data.js); it makes no network requests and works offline."
  ].forEach(function (t) {
    var li = document.createElement("li");
    li.textContent = t;
    provList.appendChild(li);
  });

  // ---------- boot ----------
  selfCheck();
  render();
})();