/**
 * Rental True Cost — automated verification suite (Node + jsdom)
 *
 * Run:
 *   /workspace/.tools/node/bin/node products/rental-true-cost/tests/run-tests.mjs
 *
 * Checks:
 *   1. 5-language dictionary completeness, placeholder parity, static/dynamic key usage
 *   2. Language auto-detection + persistence + switching UI
 *   3. Calculation model (hand-computed expected values + invariant sweep)
 *   4. DOM interactions (inputs, radios, reset, clamping, persistence)
 *   5. 5 booking-path cards, best badge, your-pick badge, breakdown sums
 *   6. Affiliate CTAs (empty state toast, configured links + UTM + rel=sponsored)
 *   7. Theme toggle, checklist, copy scripts, accessibility basics, no external deps
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let jsdomPkg;
try {
  jsdomPkg = require("jsdom");
} catch (e) {
  jsdomPkg = require("/workspace/.tools/node_modules/jsdom");
}
const { JSDOM, VirtualConsole } = jsdomPkg;

const HTML_PATH = path.join(__dirname, "..", "index.html");
const html = fs.readFileSync(HTML_PATH, "utf8");

/* ---------------- tiny test harness ---------------- */
let passed = 0;
const failures = [];
function ok(cond, name, detail) {
  if (cond) {
    passed++;
  } else {
    failures.push({ name, detail: detail == null ? "" : String(detail) });
    console.error("  ✗ " + name + (detail != null ? " — " + detail : ""));
  }
}
function eq(actual, expected, name) {
  ok(Object.is(actual, expected), name, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function close(actual, expected, name, eps = 0.005) {
  ok(Math.abs(actual - expected) <= eps, name, `expected ~${expected}, got ${actual}`);
}
function section(title) {
  console.log("\n■ " + title);
}

/* ---------------- boot helper ---------------- */
function boot(opts = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    const msg = (e && e.message) || String(e);
    if (/Could not parse CSS stylesheet/i.test(msg)) return; /* css parser noise only */
    errors.push("jsdomError: " + msg);
  });
  vc.on("error", (...a) => errors.push("console.error: " + a.join(" ")));
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    url: "https://rental-true-cost.test/",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      const language = opts.language || "en-US";
      const languages = opts.languages || [language];
      Object.defineProperty(window.navigator, "language", { value: language, configurable: true });
      Object.defineProperty(window.navigator, "languages", { value: languages, configurable: true });
      window.matchMedia = (q) => ({
        matches: !!(opts.dark && String(q).indexOf("prefers-color-scheme") !== -1),
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {}
      });
      if (opts.storage) {
        for (const k of Object.keys(opts.storage)) {
          try { window.localStorage.setItem(k, opts.storage[k]); } catch (e) {}
        }
      }
    }
  });
  return { dom, window: dom.window, document: dom.window.document, errors };
}
function setNumber(doc, win, id, value) {
  const el = doc.getElementById(id);
  el.value = String(value);
  el.dispatchEvent(new win.Event("input", { bubbles: true }));
}
function pick(doc, win, name, value) {
  const all = Array.from(doc.querySelectorAll(`input[name="${name}"]`));
  for (const r of all) r.checked = r.value === String(value);
  const chosen = all.find((r) => r.value === String(value));
  chosen.dispatchEvent(new win.Event("change", { bubbles: true }));
}
function text(doc, sel) {
  const n = doc.querySelector(sel);
  return n ? n.textContent.trim() : "";
}
const tick = () => new Promise((r) => setTimeout(r, 0));

/* ================================================================
   1. i18n completeness & key usage
   ================================================================ */
section("1. 5-language dictionary completeness");
{
  const { window, errors } = boot();
  const { I18N, LANGS } = window.__RTC__;
  eq(LANGS.join(","), "en,ko,zh,vi,ja", "exactly 5 languages: en, ko, zh, vi, ja");
  ok(errors.length === 0, "boot produces no runtime errors", errors.join(" | "));

  const baseKeys = Object.keys(I18N.en);
  ok(baseKeys.length >= 150, `dictionary size reasonable (${baseKeys.length} keys)`);
  for (const l of LANGS) {
    const keys = Object.keys(I18N[l]);
    const missing = baseKeys.filter((k) => !(k in I18N[l]));
    const extra = keys.filter((k) => !(k in I18N.en));
    ok(missing.length === 0, `[${l}] no missing keys`, missing.join(","));
    ok(extra.length === 0, `[${l}] no extra keys`, extra.join(","));
    const empty = keys.filter((k) => typeof I18N[l][k] !== "string" || I18N[l][k].trim() === "");
    ok(empty.length === 0, `[${l}] no empty or non-string values`, empty.join(","));
  }
  /* placeholder parity */
  const ph = (s) => (String(s).match(/\{[A-Za-z0-9_]+\}/g) || []).sort().join(",");
  let phBad = [];
  for (const k of baseKeys) {
    for (const l of LANGS) {
      if (ph(I18N.en[k]) !== ph(I18N[l][k])) phBad.push(`${l}.${k}: ${ph(I18N[l][k])} vs en ${ph(I18N.en[k])}`);
    }
  }
  ok(phBad.length === 0, "placeholders match across all languages", phBad.slice(0, 5).join(" | "));
  /* placeholder names actually used in en have a Latin name */
  const badPh = baseKeys.filter((k) => /\{[^A-Za-z0-9_{}]+\}/.test(I18N.en[k]));
  ok(badPh.length === 0, "no malformed placeholders", badPh.join(","));

  /* every data-i18n attribute in the source exists in all languages */
  const attrs = [...html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)].map((m) => m[1]);
  const unknownAttrs = [...new Set(attrs)].filter((k) => !(k in I18N.en));
  ok(unknownAttrs.length === 0, "all data-i18n attributes resolve to keys", unknownAttrs.join(","));
  ok(attrs.length > 60, `static i18n bindings present (${attrs.length})`);

  /* every static t("key") call exists */
  const directCalls = [...new Set([...html.matchAll(/\bt\("([A-Za-z0-9_]+)"/g)].map((m) => m[1]))];
  const badCalls = directCalls.filter((k) => !(k in I18N.en));
  ok(badCalls.length === 0, "every t(\"key\") call resolves to a key", badCalls.join(","));
  ok(directCalls.length >= 20, `dynamic t() calls found (${directCalls.length})`);

  /* keys referenced from data structures (SCRIPTS / PATH_META) */
  const dsKeys = [
    ...window.__RTC__.SCRIPTS.flatMap((s) => [s.sit, s.quote, s.mean]),
    "pathAirportName", "pathAirportDesc", "pathAirportTag",
    "pathCityName", "pathCityDesc", "pathCityTag",
    "pathMembershipName", "pathMembershipDesc", "pathMembershipTag",
    "pathTuroName", "pathTuroDesc", "pathTuroTag",
    "pathDiscountName", "pathDiscountDesc", "pathDiscountTag"
  ];
  const badDs = [...new Set(dsKeys)].filter((k) => !(k in I18N.en));
  ok(badDs.length === 0, "script/path metadata keys resolve", badDs.join(","));

  /* all keys used somewhere outside the dictionary: count occurrences >= 6 */
  const unused = baseKeys.filter((k) => {
    const re = new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g");
    const count = (html.match(re) || []).length;
    return count < 6;
  });
  ok(unused.length === 0, "every translation key is referenced in UI/JS code", unused.join(","));

  /* English quotes must remain English in every language dictionary */
  for (const l of LANGS) {
    for (const s of window.__RTC__.SCRIPTS) {
      eq(I18N[l][s.quote], I18N.en[s.quote], `[${l}] ${s.quote} keeps the English original`);
    }
  }
  window.close();
}

/* ================================================================
   2. Language auto-detection & persistence
   ================================================================ */
section("2. Language auto-detection & persistence");
{
  const cases = [
    ["ko-KR", ["ko-KR", "en-US"], "ko"],
    ["zh-CN", ["zh-CN"], "zh"],
    ["zh-TW", ["zh-TW"], "zh"],
    ["vi-VN", ["vi-VN", "en"], "vi"],
    ["ja-JP", ["ja-JP"], "ja"],
    ["fr-FR", ["fr-FR"], "en"],
    ["de-DE", ["de-DE", "ko-KR"], "ko"],
    ["en-US", ["en-US"], "en"]
  ];
  for (const [language, languages, expected] of cases) {
    const { window, document, errors } = boot({ language, languages });
    eq(window.__RTC__.getLang(), expected, `auto-detect ${languages.join(",")} → ${expected}`);
    eq(document.documentElement.lang, { en: "en", ko: "ko", zh: "zh-CN", vi: "vi", ja: "ja" }[expected], `html lang for ${expected}`);
    ok(errors.length === 0, `no errors for ${expected}`, errors.join(" | "));
    window.close();
  }
  /* saved preference beats navigator */
  {
    const { window } = boot({ language: "en-US", languages: ["en-US"], storage: { rtc_lang: "ja" } });
    eq(window.__RTC__.getLang(), "ja", "saved rtc_lang preference overrides browser language");
    window.close();
  }
}

/* ================================================================
   3. Calculation model — hand-computed expectations
   ================================================================ */
section("3. Calculation model (hand-computed values)");
{
  const { window, errors } = boot();
  const R = window.__RTC__;

  // Default: 5 days × $59, airport, 25+, card CDW, no toll, 0 extra drivers
  const coreDefault = R.computeCore(R.DEFAULT_STATE);
  close(coreDefault.total, 472.46, "default core total = 472.46");
  const linesDefault = Object.fromEntries(coreDefault.lines.map((l) => [l.key, l.amount]));
  close(linesDefault.bdBase, 295, "default base = 295");
  close(linesDefault.bdConcession, 37.28, "default concession = 37.28");
  close(linesDefault.bdCfc, 35, "default CFC = 35");
  close(linesDefault.bdSalesTax, 30.18, "default sales tax = 30.18");
  close(linesDefault.bdVlf, 10, "default VLF = 10");
  close(linesDefault.bdEnergy, 5, "default energy = 5");
  close(linesDefault.bdSli, 60, "default SLI = 60 (card CDW)");
  close(linesDefault.bdLdw, 0, "default LDW = 0 (card CDW)");

  const p = Object.fromEntries(R.getPathways(R.DEFAULT_STATE).map((x) => [x.id, x.total]));
  close(p.airport, 472.46, "path airport = 472.46");
  close(p.city, 435.18, "path city = 435.18 (400.18 + 35 transfer)");
  close(p.membership, 430.33, "path membership = 430.33");
  close(p.turo, 437.13, "path turo = 437.13 (card CDW)");
  close(p.discount, 426.82, "path discount = 426.82");
  eq(R.getPathways(R.DEFAULT_STATE).length, 5, "exactly 5 booking paths");

  // Insurance: none -> LDW + SLI
  const insNone = R.computeCore({ ...R.DEFAULT_STATE, insurance: "none" });
  close(insNone.total, 591.46, "no insurance total = 591.46");
  const noneLines = Object.fromEntries(insNone.lines.map((l) => [l.key, l.amount]));
  close(noneLines.bdLdw, 100, "no insurance LDW = 100");
  close(noneLines.bdSli, 60, "no insurance SLI = 60");
  // personal US insurance -> no LDW, no SLI
  const insPersonal = R.computeCore({ ...R.DEFAULT_STATE, insurance: "personal_us" });
  close(insPersonal.total, 401.06, "US personal insurance total = 401.06");
  const persLines = Object.fromEntries(insPersonal.lines.map((l) => [l.key, l.amount]));
  close(persLines.bdLdw, 0, "personal insurance LDW = 0");
  close(persLines.bdSli, 0, "personal insurance SLI = 0");
  // young driver
  close(R.computeCore({ ...R.DEFAULT_STATE, age: "young" }).total, 633.10, "young driver total = 633.10");
  // toll pass
  const toll = R.computeCore({ ...R.DEFAULT_STATE, toll: "pass" });
  close(toll.total, 549.74, "toll pass total = 549.74");
  close(Object.fromEntries(toll.lines.map((l) => [l.key, l.amount])).bdToll, 64.95, "toll pass = 12.99 × 5");
  // extra drivers
  close(R.computeCore({ ...R.DEFAULT_STATE, extraDrivers: 2 }).total, 639.06, "2 extra drivers total = 639.06");
  // city pickup core (no airport fees, no transfer in counter total)
  const cityCore = R.computeCore({ ...R.DEFAULT_STATE, pickup: "city" });
  close(cityCore.total, 400.18, "city counter total = 400.18 (no airport fees)");
  const cityLines = Object.fromEntries(cityCore.lines.map((l) => [l.key, l.amount]));
  close(cityLines.bdConcession, 0, "city concession = 0");
  close(cityLines.bdCfc, 0, "city CFC = 0");
  // Turo personal insurance (0% protection)
  const turoPers = R.computeTuro({ ...R.DEFAULT_STATE, insurance: "personal_us" });
  close(turoPers.total, 384.68, "Turo with personal insurance = 384.68");

  // City path = city core + $35 transfer
  const cityPath = R.getPathways({ ...R.DEFAULT_STATE, pickup: "city" }).find((x) => x.id === "city");
  close(cityPath.total, 435.18, "city path = city core + 35");

  // Best path changes with inputs
  const bestOf = (s) => R.getPathways(s).reduce((a, b) => (b.total < a.total ? b : a)).id;
  eq(bestOf(R.DEFAULT_STATE), "discount", "default best path = discount");
  close(R.getPathways({ ...R.DEFAULT_STATE, insurance: "personal_us" }).find((x) => x.id === "discount").total, 355.42, "personal insurance → discount path = 355.42");
  eq(bestOf({ ...R.DEFAULT_STATE, insurance: "none" }), "turo", "no insurance → Turo best (472.10 vs 545.82)");
  eq(bestOf({ ...R.DEFAULT_STATE, extraDrivers: 2 }), "turo", "2 extra drivers → Turo best (free extra drivers)");
  eq(bestOf({ ...R.DEFAULT_STATE, extraDrivers: 1, insurance: "personal_us" }), "membership", "1 extra driver + personal → membership best");

  ok(errors.length === 0, "no errors during calculation tests", errors.join(" | "));
  window.close();
}

/* ================================================================
   4. Invariant sweep over 864 combinations
   ================================================================ */
section("4. Invariant sweep (864 input combinations)");
{
  const { window } = boot();
  const R = window.__RTC__;
  const daysArr = [1, 3, 7, 30];
  const rateArr = [19, 59, 199];
  const pickups = ["airport", "city"];
  const ages = ["25plus", "young"];
  const insArr = ["card_cdw", "personal_us", "none"];
  const tolls = ["none", "pass"];
  const extras = [0, 1, 2];
  let count = 0;
  let bad = [];
  for (const days of daysArr) for (const baseRate of rateArr) for (const pickup of pickups)
    for (const age of ages) for (const insurance of insArr) for (const toll of tolls) for (const extraDrivers of extras) {
      const s = { days, baseRate, pickup, age, insurance, toll, extraDrivers };
      const core = R.computeCore(s);
      const paths = R.getPathways(s);
      count++;
      const fail = (msg) => { if (bad.length < 8) bad.push(`${JSON.stringify(s)}: ${msg}`); };

      if (!Number.isFinite(core.total) || core.total <= 0) fail("invalid core total");
      const sum = Math.round(core.lines.reduce((a, l) => a + l.amount, 0) * 100) / 100;
      if (sum !== core.total) fail(`core lines ${sum} != total ${core.total}`);
      if (core.lines.some((l) => !Number.isFinite(l.amount) || l.amount < 0)) fail("negative/NaN line");

      if (paths.length !== 5) fail("paths length != 5");
      const totals = paths.map((x) => x.total);
      const min = Math.min(...totals);
      const best = paths.reduce((a, b) => (b.total < a.total ? b : a));
      if (best.total !== min) fail("best is not min");
      for (const p of paths) {
        if (!Number.isFinite(p.total) || p.total <= 0) fail(`invalid ${p.id} total`);
        const ps = Math.round(p.lines.reduce((a, l) => a + l.amount, 0) * 100) / 100;
        if (ps !== p.total) fail(`${p.id} lines ${ps} != total ${p.total}`);
        if (p.total < days * baseRate * 0.5) fail(`${p.id} suspiciously low`);
      }
      if (core.total !== 0 && pickup === "airport" && paths[0].total !== core.total) fail("airport path != core (airport)");
      if (pickup === "city") {
        const cityCore = R.computeRental(s, { airportFees: false });
        if (Math.abs(paths[1].total - (cityCore.total + 35)) > 0.011) fail("city path != city core + 35");
        if (core.total !== cityCore.total) fail("core(city) != city core");
      }
      if (paths[3].lines.some((l) => l.key === "bdExtra" && l.amount !== 0)) fail("Turo charges extra driver");
      const discBase = paths[4].lines.find((l) => l.key === "bdBase").amount;
      if (Math.abs(discBase - Math.round(days * baseRate * 0.87 * 100) / 100) > 0.011) fail("discount base factor");
      /* insurance logic */
      const coreMap = Object.fromEntries(core.lines.map((l) => [l.key, l.amount]));
      if (insurance === "card_cdw" && (coreMap.bdLdw !== 0 || coreMap.bdSli <= 0)) fail("card CDW insurance logic");
      if (insurance === "personal_us" && (coreMap.bdLdw !== 0 || coreMap.bdSli !== 0)) fail("personal insurance logic");
      if (insurance === "none" && (coreMap.bdLdw <= 0 || coreMap.bdSli <= 0)) fail("no-insurance logic");
      if (age === "young" && coreMap.bdYoung !== Math.round(27 * days * 100) / 100) fail("young driver fee");
      if (toll === "none" && coreMap.bdToll !== 0) fail("toll none");
      if (toll === "pass" && coreMap.bdToll !== Math.round(12.99 * days * 100) / 100) fail("toll pass");
    }
  eq(count, 864, "all 864 combinations evaluated");
  ok(bad.length === 0, "all invariants hold", bad.join(" | "));
  window.close();
}

/* ================================================================
   5. Default UI rendering + interactions
   ================================================================ */
section("5. UI rendering & input interactions");
{
  const { window, document, errors } = boot();
  const R = window.__RTC__;
  eq(R.getLang(), "en", "default language en");
  eq(document.querySelectorAll("h1").length, 1, "single h1");
  eq(document.querySelectorAll(".lang-btn").length, 5, "5 language buttons");

  // default result texts
  ok(text(document, "#outTotal").includes("472.46"), "default total shown = $472.46", text(document, "#outTotal"));
  ok(text(document, "#outBase").includes("295.00"), "default displayed base = $295.00", text(document, "#outBase"));
  ok(text(document, "#outExtra").includes("177.46"), "default extra = +$177.46", text(document, "#outExtra"));
  ok(text(document, "#outPct").includes("60.2"), "default extra pct = +60.2%", text(document, "#outPct"));
  ok(text(document, "#outFormula").includes("5") && text(document, "#outFormula").includes("59.00"), "formula '5 days × $59.00/day'");
  ok(document.querySelector("#segBase").style.width === "62.44%", "stacked bar base width 62.44%", document.querySelector("#segBase").style.width);
  eq(document.querySelectorAll("#bdBody tr").length, 11, "11 breakdown rows in core table");
  ok(text(document, "#bdBody").includes("Airport concession"), "breakdown includes concession row");
  ok(document.querySelector("#cityMemo").hidden === true, "city memo hidden at airport pickup");

  // 5 path cards
  const cards = Array.from(document.querySelectorAll("#pathCards .path-card"));
  eq(cards.length, 5, "5 path cards rendered");
  eq(cards.map((c) => c.getAttribute("data-path")).join(","), "airport,city,membership,turo,discount", "path card order fixed ①–⑤");
  eq(document.querySelectorAll("#pathCards .is-best").length, 1, "exactly one best card");
  eq(document.querySelector("#pathCards .is-best").getAttribute("data-path"), "discount", "best badge on discount card");
  eq(document.querySelectorAll("#pathCards .is-pick").length, 1, "exactly one your-pick card");
  eq(document.querySelector("#pathCards .is-pick").getAttribute("data-path"), "airport", "your-pick badge on airport card");
  ok(text(document, "#bestBanner").includes("426.82") && text(document, "#bestBanner").includes("45.64"), "best banner shows amount and saving", text(document, "#bestBanner"));
  ok(text(document, '[data-path="discount"]').includes("426.82"), "discount card total");
  ok(text(document, '[data-path="airport"]').includes("472.46"), "airport card total");
  ok(text(document, '[data-path="membership"]').includes("430.33"), "membership card total");
  ok(text(document, '[data-path="turo"]').includes("437.13"), "turo card total");
  ok(text(document, '[data-path="city"]').includes("435.18"), "city card total");
  ok(text(document, '[data-path="city"]').includes("less than airport direct"), "city card shows savings vs airport");
  for (const c of cards) {
    ok(c.querySelector("details.path-details summary") != null, `${c.getAttribute("data-path")} has breakdown details`);
    ok(c.querySelector(".cta") != null, `${c.getAttribute("data-path")} has a CTA`);
    ok(c.querySelectorAll(".path-details li").length >= 2, `${c.getAttribute("data-path")} has breakdown line items`);
  }

  // Change days and rate
  setNumber(document, window, "days", 7);
  setNumber(document, window, "rate", 80);
  const s1 = R.getState();
  eq(s1.days, 7, "state.days updated to 7");
  eq(s1.baseRate, 80, "state.baseRate updated to 80");
  const expected1 = R.computeCore(s1).total;
  ok(text(document, "#outTotal").includes(expected1.toFixed(2)), "result total updates after input change", `${text(document, "#outTotal")} vs ${expected1}`);
  eq(document.querySelectorAll("#pathCards .path-card").length, 5, "path cards re-rendered after change");

  // Clamping: days > 30 -> 30, days 0 -> 1, rate negative -> 1
  setNumber(document, window, "days", 99);
  eq(document.getElementById("days").value, "30", "days > 30 clamped to 30 in the field");
  eq(R.getState().days, 30, "days > 30 clamped to 30 in state");
  setNumber(document, window, "days", 0);
  eq(document.getElementById("days").value, "1", "days 0 clamped to 1");
  setNumber(document, window, "rate", -50);
  eq(document.getElementById("rate").value, "1", "rate < 1 clamped to 1");
  // Empty value keeps last valid state; blur restores the field
  document.getElementById("days").value = "";
  document.getElementById("days").dispatchEvent(new window.Event("input", { bubbles: true }));
  eq(R.getState().days, 1, "empty days field keeps previous valid state");
  document.getElementById("days").dispatchEvent(new window.Event("focusout", { bubbles: true }));
  eq(document.getElementById("days").value, "1", "blur restores valid value");

  // Reset
  document.getElementById("resetBtn").click();
  eq(JSON.stringify(R.getState()), JSON.stringify(R.DEFAULT_STATE), "reset restores defaults");
  eq(document.getElementById("days").value, "5", "reset restores days field");
  ok(text(document, "#outTotal").includes("472.46"), "reset restores total");

  // Insurance none → LDW/SLI rows become active
  pick(document, window, "insurance", "none");
  ok(text(document, "#outTotal").includes("591.46"), "insurance none → $591.46", text(document, "#outTotal"));
  ok(text(document, "#bdBody").includes("100.00"), "LDW $100.00 shown for no insurance");
  eq(document.querySelector("#pathCards .is-best").getAttribute("data-path"), "turo", "best card moves to Turo with no insurance");
  // personal
  pick(document, window, "insurance", "personal_us");
  ok(text(document, "#outTotal").includes("401.06"), "personal insurance → $401.06", text(document, "#outTotal"));
  eq(document.querySelector("#pathCards .is-best").getAttribute("data-path"), "discount", "best card back to discount with personal insurance");
  pick(document, window, "insurance", "card_cdw");
  eq(document.querySelector("#pathCards .is-best").getAttribute("data-path"), "discount", "best card is discount with card CDW");

  // young + toll + extra drivers
  pick(document, window, "age", "young");
  ok(text(document, "#outTotal").includes("633.10"), "young driver → $633.10", text(document, "#outTotal"));
  pick(document, window, "age", "25plus");
  pick(document, window, "toll", "pass");
  ok(text(document, "#outTotal").includes("549.74"), "toll pass → $549.74", text(document, "#outTotal"));
  pick(document, window, "toll", "none");
  pick(document, window, "extraDrivers", "2");
  ok(text(document, "#outTotal").includes("639.06"), "2 extra drivers → $639.06", text(document, "#outTotal"));
  eq(document.querySelector("#pathCards .is-best").getAttribute("data-path"), "turo", "best card moves to Turo with 2 extra drivers");
  pick(document, window, "extraDrivers", "0");

  // City pickup
  pick(document, window, "pickup", "city");
  ok(text(document, "#outTotal").includes("400.18"), "city pickup counter total → $400.18", text(document, "#outTotal"));
  ok(document.querySelector("#cityMemo").hidden === false, "city memo visible");
  ok(text(document, "#cityMemo").includes("435.18") && text(document, "#cityMemo").includes("35.00"), "city memo shows transfer and total with transfer", text(document, "#cityMemo"));
  eq(document.querySelector("#pathCards .is-pick").getAttribute("data-path"), "city", "your-pick badge moves to city card");
  eq(document.querySelector("#pathCards .is-best").getAttribute("data-path"), "discount", "best stays discount in city mode");
  pick(document, window, "pickup", "airport");

  // State persistence written
  const saved = JSON.parse(window.localStorage.getItem("rtc_state_v1"));
  ok(saved && typeof saved.days === "number", "state persisted to localStorage");

  // Copy scripts
  let copied = "";
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText: (txt) => { copied = txt; return Promise.resolve(); } },
    configurable: true
  });
  document.getElementById("copyScriptsBtn").click();
  await tick();
  const quotes = R.SCRIPTS.map((s) => R.I18N.en[s.quote]);
  ok(quotes.every((q) => copied.includes(q)), "copy button copies all 6 English script lines");
  ok(text(document, "#toast").length > 0 && document.getElementById("toast").classList.contains("show"), "copy shows toast");

  ok(errors.length === 0, "no runtime errors during interaction tests", errors.join(" | "));
  window.close();
}

/* ================================================================
   6. Language switching across the UI
   ================================================================ */
section("6. Language switching across the UI");
{
  const { window, document, errors } = boot();
  const R = window.__RTC__;
  for (const l of R.LANGS) {
    const btn = document.querySelector(`.lang-btn[data-lang="${l}"]`);
    btn.click();
    eq(R.getLang(), l, `click ${l} → active language ${l}`);
    eq(btn.getAttribute("aria-pressed"), "true", `[${l}] button aria-pressed=true`);
    eq(document.querySelectorAll('.lang-btn[aria-pressed="true"]').length, 1, `[${l}] only one language button active`);
    eq(document.documentElement.lang, { en: "en", ko: "ko", zh: "zh-CN", vi: "vi", ja: "ja" }[l], `[${l}] <html lang>`);
    eq(document.title, R.I18N[l].metaTitle, `[${l}] document.title translated`);
    eq(document.getElementById("metaDesc").getAttribute("content"), R.I18N[l].metaDesc, `[${l}] meta description translated`);
    eq(window.localStorage.getItem("rtc_lang"), l, `[${l}] language saved to localStorage`);
    /* every static i18n node matches dictionary exactly */
    const nodes = Array.from(document.querySelectorAll("[data-i18n]"));
    const mismatched = nodes.filter((n) => n.textContent !== R.I18N[l][n.getAttribute("data-i18n")]);
    ok(mismatched.length === 0, `[${l}] all ${nodes.length} static i18n nodes translated`, mismatched.slice(0, 3).map((n) => n.getAttribute("data-i18n")).join(","));
    const ariaNodes = Array.from(document.querySelectorAll("[data-i18n-aria]"));
    const ariaBad = ariaNodes.filter((n) => n.getAttribute("aria-label") !== R.I18N[l][n.getAttribute("data-i18n-aria")]);
    ok(ariaBad.length === 0, `[${l}] aria labels translated`);
    /* dynamic parts (visible text only: clone without script/style) */
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll("script,style").forEach((n) => n.remove());
    const bodyText = clone.textContent;
    ok(!/\{[A-Za-z0-9_]+\}/.test(bodyText), `[${l}] no unresolved {placeholders} in rendered text`);
    ok(!/undefined|NaN|\[object Object\]/.test(bodyText), `[${l}] no undefined/NaN rendered`);
    ok(text(document, "#bestBanner") === R.t("bestSummary", { name: R.I18N[l].pathDiscountName, amount: R.fmtUSD(426.82), saving: R.fmtUSD(45.64) }), `[${l}] best banner fully localized`, text(document, "#bestBanner"));
    eq(document.querySelectorAll("#scriptCards .script-card").length, 6, `[${l}] 6 script cards`);
    const firstQuote = document.querySelector("#scriptCards .script-quote");
    eq(firstQuote.textContent, R.I18N.en.scInsuranceQuote, `[${l}] script shows English original`);
    ok(text(document, "#scriptCards .script-mean").includes(R.I18N[l].scInsuranceMean), `[${l}] script meaning localized`);
    ok(text(document, "#scriptCards .script-other").includes("Tiếng Việt") || l === "vi", `[${l}] other-language meanings listed`);
    ok(text(document, "#ckProgress") === R.t("checklistProgress", { done: 0, total: 8 }), `[${l}] checklist progress localized`, text(document, "#ckProgress"));
    /* key names must not leak into rendered text */
    const leak = ["pathAirportName", "bdConcession", "bestSummary", "extraPct"].filter((k) => bodyText.includes(k));
    ok(leak.length === 0, `[${l}] no raw i18n key names leak into rendered text`);
  }
  ok(errors.length === 0, "no runtime errors during language switching", errors.join(" | "));
  window.close();
}

/* ================================================================
   7. Affiliate CTAs
   ================================================================ */
section("7. Affiliate CTAs (empty state → configured)");
{
  const { window, document, errors } = boot();
  const R = window.__RTC__;
  /* Default: all empty → buttons */
  const emptyPath = document.querySelectorAll("#pathCards .cta.is-empty");
  eq(emptyPath.length, 5, "all 5 path CTAs are empty-state buttons when URLs are blank");
  eq(document.querySelectorAll("#pathCards a.cta").length, 0, "no anchors while unconfigured");
  eq(text(document, "#guideCta .cta.is-empty"), R.t("ctaEmpty"), "guide CTA empty-state label");
  emptyPath[0].click();
  ok(document.getElementById("toast").classList.contains("show") && text(document, "#toast") === R.t("ctaEmptyToast"), "clicking empty CTA shows guidance toast", text(document, "#toast"));
  /* Configure */
  const cfg = R.AFFILIATE_CONFIG;
  cfg.discoverCars = "https://www.discovercars.com/?a_aid=TESTID";
  cfg.rentalCars = "https://www.rentalcars.com/?affiliateCode=TESTID";
  cfg.turo = "";
  cfg.gumroad = "https://example.gumroad.com/l/rtc-guide";
  cfg.utm = { source: "rental_true_cost", medium: "affiliate" };
  R.render();
  const byPath = (id) => document.querySelector(`[data-path="${id}"] a.cta`);
  ok(byPath("airport") != null && byPath("airport").href.includes("rentalcars.com"), "airport CTA → rentalCars link");
  ok(byPath("city").href.includes("discovercars.com"), "city CTA → discoverCars link");
  ok(byPath("membership").href.includes("rentalcars.com"), "membership CTA → rentalCars link");
  ok(byPath("discount").href.includes("discovercars.com"), "discount CTA → discoverCars link");
  ok(document.querySelector('[data-path="turo"] button.cta.is-empty') != null, "turo CTA remains empty-state when its URL is blank");
  ok(byPath("city").href.includes("utm_source=rental_true_cost") && byPath("city").href.includes("utm_campaign=city"), "UTM params appended", byPath("city").href);
  ok(byPath("city").href.includes("a_aid=TESTID") && byPath("city").href.includes("utm_medium=affiliate"), "existing query kept and utm_medium added", byPath("city").href);
  eq(byPath("city").target, "_blank", "configured CTA opens new tab");
  ok(byPath("city").rel.includes("sponsored") && byPath("city").rel.includes("noopener"), "configured CTA rel=sponsored noopener");
  ok(byPath("city").textContent.includes("DiscoverCars"), "CTA label names partner", byPath("city").textContent);
  const guide = document.querySelector("#guideCta a.cta");
  ok(guide != null && guide.href.includes("example.gumroad.com") && guide.target === "_blank", "Gumroad guide CTA becomes a link");
  ok(errors.length === 0, "no errors in CTA tests", errors.join(" | "));
  window.close();
}

/* ================================================================
   8. Theme, checklist, persistence, accessibility, no external deps
   ================================================================ */
section("8. Theme, checklist, persistence, a11y, static checks");
{
  const { window, document, errors } = boot();
  eq(document.documentElement.getAttribute("data-theme"), "light", "default theme light when OS is light");
  document.getElementById("themeBtn").click();
  eq(document.documentElement.getAttribute("data-theme"), "dark", "theme toggles to dark");
  eq(window.localStorage.getItem("rtc_theme"), "dark", "theme persisted");
  document.getElementById("themeBtn").click();
  eq(document.documentElement.getAttribute("data-theme"), "light", "theme toggles back to light");

  /* checklist */
  const boxes = Array.from(document.querySelectorAll("input[data-ck]"));
  eq(boxes.length, 8, "8 checklist items");
  for (const i of [0, 2, 5]) {
    boxes[i].checked = true;
    boxes[i].dispatchEvent(new window.Event("change", { bubbles: true }));
  }
  eq(text(document, "#ckProgress"), "3 of 8 checked", "checklist progress updates");
  eq(JSON.parse(window.localStorage.getItem("rtc_checklist_v1")).filter(Boolean).length, 3, "checklist persisted");
  ok(errors.length === 0, "no errors in theme/checklist tests", errors.join(" | "));
  window.close();

  /* dark OS preference */
  {
    const b = boot({ dark: true, language: "ko-KR" });
    eq(b.document.documentElement.getAttribute("data-theme"), "dark", "OS dark preference respected on first load");
    eq(b.window.__RTC__.getLang(), "ko", "OS Korean language detected");
    b.window.close();
  }
  /* saved theme + checklist + state restored */
  {
    const b = boot({
      storage: {
        rtc_theme: "dark",
        rtc_checklist_v1: JSON.stringify([true, true, false, false, true, false, false, false]),
        rtc_state_v1: JSON.stringify({ days: 7, baseRate: 80, pickup: "city", age: "young", insurance: "none", toll: "pass", extraDrivers: 1 }),
        rtc_lang: "ja"
      }
    });
    const d = b.document;
    eq(d.documentElement.getAttribute("data-theme"), "dark", "saved dark theme restored");
    eq(b.window.__RTC__.getLang(), "ja", "saved Japanese restored");
    eq(d.getElementById("days").value, "7", "saved days restored into field");
    eq(d.getElementById("rate").value, "80", "saved rate restored into field");
    ok(d.querySelector('input[name="pickup"][value="city"]').checked, "saved pickup radio restored");
    ok(d.querySelector('input[name="insurance"][value="none"]').checked, "saved insurance radio restored");
    ok(d.querySelector('input[name="age"][value="young"]').checked, "saved age radio restored");
    ok(d.querySelector('input[name="toll"][value="pass"]').checked, "saved toll radio restored");
    ok(d.querySelector('input[name="extraDrivers"][value="1"]').checked, "saved extra drivers radio restored");
    eq(d.querySelector("#pathCards .is-pick").getAttribute("data-path"), "city", "restored city pickup highlights city card");
    eq(text(d, "#ckProgress"), "3/8 確認済み", "saved checklist restored in Japanese");
    ok(d.querySelectorAll("input[data-ck]")[0].checked && d.querySelectorAll("input[data-ck]")[4].checked, "saved checkbox states restored");
    const state = b.window.__RTC__.getState();
    const expected = b.window.__RTC__.computeCore(state).total;
    eq(text(d, "#outTotal"), b.window.__RTC__.fmtUSD(expected), "restored state total rendered");
    ok(d.getElementById("cityMemo").hidden === false, "city memo shown for restored city pickup");
    b.window.close();
  }
  /* accessibility basics */
  {
    const { window, document } = boot();
    ok(!!document.querySelector('label[for="days"]'), "label for #days exists");
    ok(!!document.querySelector('label[for="rate"]'), "label for #rate exists");
    const fieldsets = Array.from(document.querySelectorAll("fieldset"));
    ok(fieldsets.length === 5, "5 radio groups wrapped in fieldsets");
    ok(fieldsets.every((f) => f.querySelector("legend") != null), "each fieldset has a legend");
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'));
    ok(radios.every((r) => r.closest("label") != null), "every radio has a wrapping label");
    ok(radios.every((r) => r.name === "pickup" || Array.from(document.querySelectorAll(`input[name="${r.name}"]`)).filter((x) => x.checked).length === 1), "one checked radio per group");
    const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    ok(checkboxes.every((c) => c.closest("label") != null), "every checkbox has a wrapping label");
    const ids = Array.from(document.querySelectorAll("[id]")).map((n) => n.id);
    ok(new Set(ids).size === ids.length, "no duplicate ids", ids.filter((x, i) => ids.indexOf(x) !== i).join(","));
    const blankTargets = Array.from(document.querySelectorAll('a[target="_blank"]'));
    ok(blankTargets.every((a) => /\bnoopener\b/.test(a.rel)), "all target=_blank links have rel=noopener");
    const h1s = document.querySelectorAll("h1").length;
    eq(h1s, 1, "exactly one h1");
    const buttons = Array.from(document.querySelectorAll("button"));
    ok(buttons.every((b) => b.textContent.trim().length > 0 || b.getAttribute("aria-label")), "all buttons have accessible names");
    window.close();
  }
  /* static / single-file checks */
  {
    ok(!/<script[^>]+\bsrc\s*=/i.test(html), "no external <script src>");
    ok(!/<link[^>]+\bhref\s*=/i.test(html), "no external <link href> (no CDN fonts/styles)");
    ok(!/<img[^>]+\bsrc\s*=/i.test(html), "no <img> external files (all inline)");
    ok(!/<iframe/i.test(html), "no iframes");
    ok(!/@import/i.test(html), "no CSS @import");
    ok(!/url\(\s*["']?https?:/i.test(html), "no remote url() resources in CSS");
    ok(/<meta\s+name="viewport"/i.test(html), "viewport meta present");
    ok(/<style>[\s\S]*<\/style>/.test(html), "inline <style> present");
    ok(/<script>[\s\S]*<\/script>/.test(html), "inline <script> present");
    ok(/prefers-color-scheme:\s*dark/.test(html), "dark mode CSS supported");
    ok(/data-theme="dark"/.test(html) && /data-theme="light"/.test(html), "light/dark theme variables defined");
    ok(/@media\s*\(max-width/.test(html), "responsive breakpoints present");
    ok(/AFFILIATE_CONFIG/.test(html) && /discoverCars/.test(html) && /rentalCars/.test(html) && /turo/.test(html) && /gumroad/.test(html), "AFFILIATE_CONFIG exposes DiscoverCars / Rentalcars / Turo / Gumroad");
    const sizeKB = Math.round(Buffer.byteLength(html, "utf8") / 1024);
    ok(sizeKB < 200, `single file size reasonable (${sizeKB} KB)`);
    console.log(`  · index.html size: ${sizeKB} KB; dictionary keys: ${Object.keys(boot().window.__RTC__.I18N.en).length}`);
  }
}

/* ---------------- summary ---------------- */
console.log("\n================================================");
console.log(`PASSED: ${passed}   FAILED: ${failures.length}`);
if (failures.length) {
  console.log("\nFailures:");
  for (const f of failures) console.log(` - ${f.name}${f.detail ? " :: " + f.detail : ""}`);
  process.exit(1);
} else {
  console.log("ALL CHECKS PASSED");
  process.exit(0);
}
