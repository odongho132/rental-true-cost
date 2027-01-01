/**
 * Rental True Cost — automated verification suite (Node + jsdom)
 *
 * Run:
 *   /workspace/.tools/node/bin/node products/rental-true-cost/tests/run-tests.mjs
 *
 * Checks:
 *   1. 5-language dictionary completeness, placeholder parity, static/dynamic key usage
 *   2. Language auto-detection + persistence + switching UI
 *   3. Region presets (concession / CFC / sales tax / state rental tax) and hand-computed totals
 *   4. Date range → rental days, weekend & holiday demand pricing, manual rate override
 *   5. Toll modes (pay per toll day / state unlimited pass), young-driver waivers, Turo
 *   6. Invariant sweep over presets and inputs
 *   7. DOM interactions, shareable URL, quote summary copy, live-price deep links
 *   8. Affiliate CTAs, theme, checklist, accessibility, single-file + SEO checks
 *   9. Static HTML defaults: 17-row assumption table + no-commission notice before JS runs
 *  12. Footer cross-links (UTM), browser-only privacy notice, visible FAQ + FAQPage JSON-LD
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

const ROOT = path.join(__dirname, "..");
const HTML_PATH = path.join(ROOT, "index.html");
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

/* Fixed dates keep every rendered number independent of the day the suite runs. */
const FIXED_QUERY = "?p=avg&pd=2026-03-02&rd=2026-03-07&r=59&k=airport&a=25plus&w=none&i=card_cdw&t=none&td=2&x=0&dm=0";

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
    url: opts.url || ("https://rental-true-cost.test/" + FIXED_QUERY),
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
function setValue(doc, win, id, value, type = "input") {
  const el = doc.getElementById(id);
  el.value = String(value);
  el.dispatchEvent(new win.Event(type, { bubbles: true }));
}
function pick(doc, win, name, value) {
  const all = Array.from(doc.querySelectorAll(`input[name="${name}"]`));
  for (const r of all) r.checked = r.value === String(value);
  const chosen = all.find((r) => r.value === String(value));
  if (chosen) chosen.dispatchEvent(new win.Event("change", { bubbles: true }));
  return chosen;
}
function text(doc, sel) {
  const n = doc.querySelector(sel);
  return n ? n.textContent.trim() : "";
}
const tick = () => new Promise((r) => setTimeout(r, 0));

/* Base state used for model checks (no demand pricing, weekday dates). */
const BASE = {
  days: 5, baseRate: 59, pickup: "airport", preset: "avg", age: "25plus", youngWaiver: "none",
  insurance: "card_cdw", toll: "none", tollDays: 0, extraDrivers: 0, demandPricing: false,
  pickupDate: "2026-03-02", returnDate: "2026-03-07"
};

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
  ok(baseKeys.length >= 210, `dictionary size reasonable (${baseKeys.length} keys)`);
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
  const phBad = [];
  for (const k of baseKeys) {
    for (const l of LANGS) {
      if (ph(I18N.en[k]) !== ph(I18N[l][k])) phBad.push(`${l}.${k}: ${ph(I18N[l][k])} vs en ${ph(I18N.en[k])}`);
    }
  }
  ok(phBad.length === 0, "placeholders match across all languages", phBad.slice(0, 5).join(" | "));
  const badPh = baseKeys.filter((k) => /\{[^A-Za-z0-9_{}]+\}/.test(I18N.en[k]));
  ok(badPh.length === 0, "no malformed placeholders", badPh.join(","));

  /* every data-i18n attribute in the source exists in all languages */
  const attrs = [...html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)].map((m) => m[1]);
  const unknownAttrs = [...new Set(attrs)].filter((k) => !(k in I18N.en));
  ok(unknownAttrs.length === 0, "all data-i18n attributes resolve to keys", unknownAttrs.join(","));
  ok(attrs.length > 70, `static i18n bindings present (${attrs.length})`);

  /* every static t("key") call exists */
  const directCalls = [...new Set([...html.matchAll(/\bt\("([A-Za-z0-9_]+)"/g)].map((m) => m[1]))];
  const badCalls = directCalls.filter((k) => !(k in I18N.en));
  ok(badCalls.length === 0, "every t(\"key\") call resolves to a key", badCalls.join(","));
  ok(directCalls.length >= 30, `dynamic t() calls found (${directCalls.length})`);

  /* keys referenced from data structures (SCRIPTS / PATH_META / PRESETS) */
  const dsKeys = [
    ...window.__RTC__.SCRIPTS.flatMap((s) => [s.sit, s.quote, s.mean]),
    ...window.__RTC__.PRESETS.map((p) => p.labelKey),
    "pathAirportName", "pathAirportDesc", "pathAirportTag",
    "pathCityName", "pathCityDesc", "pathCityTag",
    "pathMembershipName", "pathMembershipDesc", "pathMembershipTag",
    "pathTuroName", "pathTuroDesc", "pathTuroTag",
    "pathDiscountName", "pathDiscountDesc", "pathDiscountTag"
  ];
  const badDs = [...new Set(dsKeys)].filter((k) => !(k in I18N.en));
  ok(badDs.length === 0, "script/path/preset metadata keys resolve", badDs.join(","));
  eq(window.__RTC__.PRESETS.length, 9, "nine region presets defined");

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
  {
    const { window } = boot({ language: "en-US", storage: { rtc_lang: "ja" } });
    eq(window.__RTC__.getLang(), "ja", "saved rtc_lang preference overrides browser language");
    window.close();
  }
  {
    /* a shared link's l= parameter wins over the saved language */
    const { window } = boot({ language: "en-US", storage: { rtc_lang: "ja" }, url: "https://rental-true-cost.test/?l=vi&pd=2026-03-02&rd=2026-03-07" });
    eq(window.__RTC__.getLang(), "vi", "URL l= parameter overrides saved language");
    window.close();
  }
}

/* ================================================================
   3. Region presets — hand-computed totals
   ================================================================ */
section("3. Region presets (hand-computed totals)");
{
  const { window, errors } = boot();
  const R = window.__RTC__;

  const expected = {
    avg: 470.48, lax: 488.17, sfo: 468.50, las: 505.33, mco: 487.13,
    jfk: 494.84, ewr: 509.45, mia: 467.10, hnl: 488.67
  };
  for (const [id, total] of Object.entries(expected)) {
    const core = R.computeCore({ ...BASE, preset: id });
    close(core.total, total, `preset ${id} airport total = ${total}`);
    const sum = Math.round(core.lines.reduce((a, l) => a + l.amount, 0) * 100) / 100;
    eq(sum, core.total, `preset ${id} lines sum to total`);
  }

  const lineOf = (id, key) => R.computeCore({ ...BASE, preset: id }).lines.find((l) => l.key === key).amount;
  close(lineOf("avg", "bdConcession"), 39.05, "US average concession = 11.0% of subtotal");
  close(lineOf("lax", "bdCfc"), 45, "LAX CFC = $9.00 × 5 days");
  close(R.computeCore({ ...BASE, preset: "lax", days: 7, returnDate: "2026-03-09" }).lines.find((l) => l.key === "bdCfc").amount, 45, "LAX CFC capped at 5 days");
  close(lineOf("sfo", "bdCfc"), 10, "SFO CFC = $10 per rental contract");
  close(lineOf("sfo", "bdAirportFlat"), 18, "SFO transportation & facility fee = $18 per contract");
  close(lineOf("las", "bdRentalTax"), 42.6, "Las Vegas state rental tax = 12% of subtotal");
  close(lineOf("jfk", "bdCfc"), 0, "JFK has no customer facility charge");
  close(lineOf("jfk", "bdConcession"), 50.73, "JFK concession = 14.29% of subtotal");
  close(lineOf("ewr", "bdCfc"), 40.2, "EWR CFC = $8.04 × 5 days");
  close(lineOf("ewr", "bdRentalTax"), 25, "EWR state rental tax = NJ $5/day security fee");
  close(lineOf("mco", "bdRentalTax"), 10, "Orlando rental surcharge = FL $2/day");
  close(lineOf("hnl", "bdRentalTax"), 40, "Honolulu rental surcharge = HI $8.00/day (HRS 251-2(a), effective 2027-01-01)");
  close(lineOf("hnl", "bdSalesTax"), 16.73, "Honolulu GET 4.712% of subtotal");

  /* city pickup removes airport fees but keeps taxes */
  const cityLax = R.computeCore({ ...BASE, preset: "lax", pickup: "city" });
  close(cityLax.lines.find((l) => l.key === "bdConcession").amount, 0, "city pickup: no concession fee");
  close(cityLax.lines.find((l) => l.key === "bdCfc").amount, 0, "city pickup: no CFC");
  close(cityLax.total, 403.73, "LAX city pickup total = 403.73");

  /* 5 booking paths at the US average preset */
  const p = Object.fromEntries(R.getPathways(BASE).map((x) => [x.id, x.total]));
  close(p.airport, 470.48, "path airport = 470.48");
  close(p.city, 435.18, "path city = 435.18 (400.18 + 35 transfer)");
  close(p.membership, 428.18, "path membership = 428.18");
  close(p.turo, 437.13, "path turo = 437.13 (card CDW)");
  close(p.discount, 424.65, "path discount = 424.65");
  eq(R.getPathways(BASE).length, 5, "exactly 5 booking paths");
  eq(R.getPathways(BASE).reduce((a, b) => (b.total < a.total ? b : a)).id, "discount", "cheapest path = discount");

  /* insurance */
  const insNone = R.computeCore({ ...BASE, insurance: "none" });
  close(insNone.total, 589.98, "no insurance total = 589.98");
  close(insNone.lines.find((l) => l.key === "bdLdw").amount, 100, "no insurance LDW = 100");
  close(R.computeCore({ ...BASE, insurance: "personal_us" }).total, 398.78, "US personal insurance total = 398.78");

  /* Turo stays on its own model (state sales tax only) */
  close(R.computeTuro(BASE).total, 437.13, "Turo with card CDW = 437.13");
  close(R.computeTuro({ ...BASE, insurance: "personal_us" }).total, 384.68, "Turo with personal insurance = 384.68");

  ok(errors.length === 0, "no errors during preset tests", errors.join(" | "));
  window.close();
}

/* ================================================================
   4. Dates & demand pricing
   ================================================================ */
section("4. Date range & demand pricing");
{
  const { window, errors } = boot();
  const R = window.__RTC__;

  /* day count comes from the dates */
  const s = R.normalizeState({ ...BASE, pickupDate: "2026-07-01", returnDate: "2026-07-08" });
  eq(s.days, 7, "7-day date range → 7 rental days");
  const fixed = R.normalizeState({ ...BASE, pickupDate: "2026-07-01", returnDate: "2026-07-01" });
  eq(fixed.days, 1, "same-day return is repaired to 1 day");
  eq(fixed.returnDate, "2026-07-02", "return pushed to the next day");
  const capped = R.normalizeState({ ...BASE, pickupDate: "2026-07-01", returnDate: "2026-09-30" });
  eq(capped.days, 30, "long range capped at 30 days");
  eq(capped.returnDate, "2026-07-31", "return clamped to pickup + 30");

  /* default dates: a few days out, five days long */
  const def = R.defaultDates();
  eq(R.normalizeState({ ...BASE, pickupDate: def.pickupDate, returnDate: def.returnDate }).days, 5, "default range is 5 days");
  ok(def.pickupDate > new Date().toISOString().slice(0, 10), "default pickup date is in the future");

  /* weekday-only range has a small premium (Thursday/Friday), holidays more */
  close(R.demandFactor({ ...BASE, demandPricing: true }), 1.032, "Mon–Fri range demand factor = 1.032");
  close(R.demandFactor({ ...BASE, demandPricing: true, pickupDate: "2026-03-02", returnDate: "2026-03-07" }), 1.032, "weekday range factor is stable");
  const holiday = R.demandFactor({ ...BASE, demandPricing: true, pickupDate: "2026-12-24", returnDate: "2026-12-29" });
  close(holiday, 1.2864, "Christmas range demand factor = 1.2864");
  const summer = R.demandFactor({ ...BASE, demandPricing: true, pickupDate: "2026-07-06", returnDate: "2026-07-11" });
  ok(summer > 1.0 && summer < 1.3, "summer weekday range carries a premium", summer);
  eq(R.demandFactor({ ...BASE, demandPricing: false }), 1, "demand pricing off → factor 1");
  eq(R.demandFactor({ ...BASE, demandPricing: true, pickupDate: "", returnDate: "" }), 1, "no dates → factor 1");

  /* effective rate drives the base line */
  const paused = R.computeCore({ ...BASE, demandPricing: false });
  close(paused.rate, 59, "demand off keeps the advertised rate");
  const holidayCore = R.computeCore({ ...BASE, demandPricing: true, pickupDate: "2026-12-24", returnDate: "2026-12-29" });
  close(holidayCore.rate, 75.9, "Christmas rate = 59 × 1.2864 rounded");
  close(holidayCore.lines[0].amount, 379.5, "base line uses the demand-adjusted rate");
  ok(holidayCore.total > paused.total, "holiday total exceeds the flat-rate total");

  /* manual override: the typed rate is the base the weighting starts from */
  const manual = R.computeCore({ ...BASE, baseRate: 120, demandPricing: false });
  close(manual.rate, 120, "typed rate is used when weighting is off");
  close(manual.lines[0].amount, 600, "typed rate × 5 days");

  ok(errors.length === 0, "no errors during date tests", errors.join(" | "));
  window.close();
}

/* ================================================================
   5. Toll modes and young-driver waivers
   ================================================================ */
section("5. Toll modes & young-driver waivers");
{
  const { window } = boot();
  const R = window.__RTC__;

  close(R.tollCharge({ ...BASE, toll: "none" }, R.getPreset("lax")), 0, "no toll option → 0");
  close(R.tollCharge({ ...BASE, toll: "usage", tollDays: 2 }, R.getPreset("lax")), 9.9, "2 toll days × $4.95");
  close(R.tollCharge({ ...BASE, toll: "usage", tollDays: 20, days: 5 }, R.getPreset("lax")), 24.75, "toll days capped at rental days");
  close(R.tollCharge({ ...BASE, toll: "usage", tollDays: 7, days: 7 }, R.getPreset("lax")), 34.65, "usage fee capped at $34.65");
  close(R.tollCharge({ ...BASE, days: 8, returnDate: "2026-03-10", toll: "usage", tollDays: 8 }, R.getPreset("lax")), 34.65, "8 toll days still capped at $34.65");
  close(R.tollCharge({ ...BASE, toll: "pass" }, R.getPreset("lax")), 79.95, "LAX unlimited pass = $15.99 × 5");
  close(R.tollCharge({ ...BASE, toll: "pass" }, R.getPreset("jfk")), 169.95, "JFK unlimited pass = $33.99 × 5");
  close(R.tollCharge({ ...BASE, toll: "pass" }, R.getPreset("hnl")), 0, "Hawaii has no toll pass");
  close(R.computeCore({ ...BASE, toll: "usage", tollDays: 2 }).total, 482.31, "toll usage total = 482.31");

  const young = R.computeCore({ ...BASE, age: "young" });
  close(young.total, 631.8, "21–24 without waiver = 631.80");
  close(young.lines.find((l) => l.key === "bdYoung").amount, 135, "young-driver surcharge = $27 × 5");
  close(R.computeCore({ ...BASE, age: "young", youngWaiver: "aaa" }).total, 470.48, "AAA + Hertz waiver removes the surcharge");
  close(R.computeCore({ ...BASE, age: "young", youngWaiver: "usaa" }).total, 470.48, "USAA waiver removes the surcharge");
  close(R.computeCore({ ...BASE, age: "young", youngWaiver: "gov" }).total, 470.48, "official travel removes the surcharge");
  const aaaDriver = R.computeCore({ ...BASE, age: "young", youngWaiver: "aaa", extraDrivers: 1 });
  close(aaaDriver.lines.find((l) => l.key === "bdExtra").amount, 0, "AAA + Hertz frees one additional driver");
  const paidDriver = R.computeCore({ ...BASE, age: "young", extraDrivers: 1 });
  close(paidDriver.lines.find((l) => l.key === "bdExtra").amount, 70, "additional driver = $14 × 5 without a waiver");
  close(R.computeTuro({ ...BASE, age: "young" }).lines.find((l) => l.key === "bdYoung").amount, 100, "Turo keeps its own $20/day young-driver fee");
  window.close();
}

/* ================================================================
   6. Invariant sweep over presets and inputs
   ================================================================ */
section("6. Invariant sweep (presets × inputs)");
{
  const { window } = boot();
  const R = window.__RTC__;
  const daysArr = [1, 3, 7];
  const rateArr = [19, 59, 199];
  const pickups = ["airport", "city"];
  const ages = ["25plus", "young"];
  const waivers = ["none", "aaa"];
  const insArr = ["card_cdw", "personal_us", "none"];
  const tolls = ["none", "usage", "pass"];
  const extras = [0, 1, 2];
  const presetIds = R.PRESETS.map((p) => p.id);
  let count = 0;
  const bad = [];
  for (const preset of presetIds) for (const days of daysArr) for (const baseRate of rateArr)
    for (const pickup of pickups) for (const age of ages) for (const youngWaiver of waivers)
      for (const insurance of insArr) for (const toll of tolls) for (const extraDrivers of extras) {
        const s = {
          ...BASE, preset, days, baseRate, pickup, age, youngWaiver, insurance, toll, extraDrivers,
          tollDays: Math.min(2, days), returnDate: s0(days)
        };
        const core = R.computeCore(s);
        const p = R.getPreset(preset);
        count++;
        const fail = (msg) => { if (bad.length < 10) bad.push(`${JSON.stringify({ preset, days, baseRate, pickup, age, youngWaiver, insurance, toll, extraDrivers })}: ${msg}`); };

        if (!Number.isFinite(core.total) || core.total <= 0) fail("invalid core total");
        const sum = Math.round(core.lines.reduce((a, l) => a + l.amount, 0) * 100) / 100;
        if (sum !== core.total) fail(`core lines ${sum} != total ${core.total}`);
        if (core.lines.some((l) => !Number.isFinite(l.amount) || l.amount < 0)) fail("negative/NaN line");
        const m = Object.fromEntries(core.lines.map((l) => [l.key, l.amount]));

        /* preset rules */
        const expectedCfc = pickup === "airport"
          ? Math.round((p.cfcFlat + p.cfcPerDay * (p.cfcCapDays ? Math.min(days, p.cfcCapDays) : days)) * 100) / 100
          : 0;
        if (Math.abs(m.bdCfc - expectedCfc) > 0.011) fail(`CFC ${m.bdCfc} != ${expectedCfc}`);
        if (pickup === "airport" && Math.abs(m.bdConcession - Math.round(core.subtotal * p.conc * 100) / 100) > 0.011) fail("concession rate");
        if (pickup === "city" && (m.bdConcession !== 0 || m.bdAirportFlat !== 0)) fail("city pickup keeps airport fees");
        if (pickup === "airport" && Math.abs(m.bdAirportFlat - p.airportFlat) > 0.011) fail("airport flat fee");
        if (Math.abs(m.bdRentalTax - Math.round((core.subtotal * p.rentalTaxPct + p.rentalTaxPerDay * days) * 100) / 100) > 0.011) fail("rental tax");
        if (Math.abs(m.bdSalesTax - Math.round(core.subtotal * p.salesTax * 100) / 100) > 0.011) fail("sales tax");

        /* waiver / young driver */
        if (age === "young" && youngWaiver === "none" && Math.abs(m.bdYoung - 27 * days) > 0.011) fail("young driver fee");
        if (age === "young" && youngWaiver !== "none" && m.bdYoung !== 0) fail("young driver waiver ignored");
        if (age !== "young" && m.bdYoung !== 0) fail("young fee charged to an adult");
        if (youngWaiver === "aaa" && extraDrivers === 1 && m.bdExtra !== 0) fail("AAA free driver ignored");

        /* tolls */
        if (toll === "none" && m.bdToll !== 0) fail("toll none");
        if (toll === "usage" && m.bdToll > 34.65) fail("usage toll above cap");
        if (toll === "pass" && Math.abs(m.bdToll - p.tollPass * days) > 0.011) fail("state pass rate");

        /* paths */
        const paths = R.getPathways(s);
        if (paths.length !== 5) fail("paths length != 5");
        const totals = paths.map((x) => x.total);
        const best = paths.reduce((a, b) => (b.total < a.total ? b : a));
        if (best.total !== Math.min(...totals)) fail("best is not the minimum");
        for (const item of paths) {
          const ps = Math.round(item.lines.reduce((a, l) => a + l.amount, 0) * 100) / 100;
          if (ps !== item.total) fail(`${item.id} lines ${ps} != total ${item.total}`);
          if (!Number.isFinite(item.total) || item.total <= 0) fail(`invalid ${item.id} total`);
          if (item.total < days * baseRate * 0.5) fail(`${item.id} suspiciously low`);
        }
        if (pickup === "airport" && Math.abs(paths[0].total - core.total) > 0.011) fail("airport path != core");
        if (pickup === "city") {
          const cityCore = R.computeRental(s, { airportFees: false });
          if (Math.abs(paths[1].total - (cityCore.total + 35)) > 0.011) fail("city path != city core + 35");
          if (Math.abs(core.total - cityCore.total) > 0.011) fail("core(city) != city core");
        }
        if (paths[3].lines.some((l) => l.key === "bdExtra" && l.amount !== 0)) fail("Turo charges an extra driver");
        const discBase = paths[4].lines.find((l) => l.key === "bdBase").amount;
        if (Math.abs(discBase - Math.round(core.rate * days * 0.87 * 100) / 100) > 0.011) fail("discount base factor");
        const memberBase = paths[2].lines.find((l) => l.key === "bdBase").amount;
        if (Math.abs(memberBase - Math.round(core.rate * days * 0.88 * 100) / 100) > 0.011) fail("membership base factor");
        const cityBase = paths[1].lines.find((l) => l.key === "bdBase").amount;
        if (Math.abs(cityBase - Math.round(core.rate * days * 100) / 100) > 0.011) fail("city base factor");
      }
  function s0(days) {
    const d = new Date(Date.UTC(2026, 2, 2 + days));
    return d.toISOString().slice(0, 10);
  }
  eq(count, 9 * 3 * 3 * 2 * 2 * 2 * 3 * 3 * 3, "all preset/input combinations evaluated");
  ok(bad.length === 0, "all invariants hold", bad.join(" | "));
  window.close();
}

/* ================================================================
   7. UI: defaults, dates, presets, share, live links
   ================================================================ */
section("7. UI rendering & interactions");
{
  const { window, document, errors } = boot();
  const R = window.__RTC__;
  eq(R.getLang(), "en", "default language en");
  eq(document.querySelectorAll("h1").length, 1, "single h1");
  eq(document.querySelectorAll(".lang-btn").length, 5, "5 language buttons");
  eq(document.querySelectorAll("#presetGrid input").length, 9, "9 preset radios rendered");
  eq(document.querySelector("#presetGrid input:checked").value, "avg", "US average preset selected by default");

  /* fixed query: 5 days, $59, US average, no demand pricing */
  ok(text(document, "#outTotal").includes("470.48"), "default total shown = $470.48", text(document, "#outTotal"));
  ok(text(document, "#outBase").includes("295.00"), "displayed base = $295.00", text(document, "#outBase"));
  ok(text(document, "#outExtra").includes("175.48"), "extra = +$175.48", text(document, "#outExtra"));
  ok(text(document, "#outPct").includes("59.5"), "extra pct = +59.5%", text(document, "#outPct"));
  ok(text(document, "#outFormula").includes("5") && text(document, "#outFormula").includes("59.00"), "formula '5 days × $59.00/day'");
  eq(document.querySelectorAll("#bdBody tr").length, 13, "13 breakdown rows");
  ok(text(document, "#bdBody").includes("Airport concession recovery fee (11%)"), "concession row shows the regional rate");
  ok(text(document, "#bdBody").includes("Sales tax (8.5%)"), "sales tax row shows the regional rate");
  ok(document.getElementById("cityMemo").hidden === true, "city memo hidden at airport pickup");
  eq(text(document, "#daysSummary"), "5 rental days", "days summary reflects the date range");
  ok(document.getElementById("demandNote").hidden === true, "demand note hidden when weighting is off (dm=0)");

  /* date inputs drive the rental length */
  eq(document.getElementById("pickupDate").value, "2026-03-02", "pickup date restored from the link");
  eq(document.getElementById("returnDate").value, "2026-03-07", "return date restored from the link");
  setValue(document, window, "returnDate", "2026-03-09");
  eq(R.getState().days, 7, "changing the return date recalculates days");
  eq(text(document, "#daysSummary"), "7 rental days", "days summary follows the new range");
  /* invalid range is repaired and warned about */
  setValue(document, window, "returnDate", "2026-03-01");
  eq(R.getState().days, 1, "return before pickup → 1 day");
  eq(document.getElementById("returnDate").value, "2026-03-03", "return field repaired to pickup + 1");
  ok(document.getElementById("dateWarn").hidden === false, "date warning shown");
  /* cap at 30 days */
  setValue(document, window, "returnDate", "2026-06-30");
  eq(R.getState().days, 30, "range longer than 30 days capped");
  setValue(document, window, "returnDate", "2026-03-07");
  eq(R.getState().days, 5, "range restored to 5 days");

  /* preset switching recalculates with the regional rates */
  pick(document, window, "preset", "lax");
  ok(text(document, "#outTotal").includes("488.17"), "LAX preset → $488.17", text(document, "#outTotal"));
  ok(text(document, "#bdBody").includes("Customer facility charge (CFC)"), "CFC row present");
  ok(text(document, "#bdBody").includes("45.00"), "LAX CFC $45.00 shown");
  ok(text(document, "#drvNote").includes("California"), "California additional-driver rule shown for LAX");
  const live = Array.from(document.querySelectorAll("#liveActions a")).map((a) => a.href);
  eq(live.length, 2, "two live-price links rendered");
  eq(live[0], "https://www.kayak.com/cars/LAX/2026-03-02/2026-03-07", "Kayak deep link carries airport code and dates");
  eq(live[1], "https://turo.com/us/en/search?country=US&searchType=city&location=Los%20Angeles%2C%20CA&startDate=2026-03-02&endDate=2026-03-07", "Turo deep link carries city and dates");
  ok(text(document, "#liveSection").includes("Live prices on Kayak"), "live link labelled honestly");

  pick(document, window, "preset", "las");
  ok(text(document, "#outTotal").includes("505.33"), "Las Vegas preset → $505.33", text(document, "#outTotal"));
  ok(text(document, "#bdBody").includes("State rental car tax (12%)"), "Las Vegas rental tax row shows 12%");
  pick(document, window, "preset", "sfo");
  ok(text(document, "#outTotal").includes("468.50"), "SFO preset → $468.50", text(document, "#outTotal"));
  ok(text(document, "#bdBody").includes("Airport transportation & facility fee"), "SFO facility fee row present");
  pick(document, window, "preset", "jfk");
  ok(text(document, "#outTotal").includes("494.84"), "JFK preset → $494.84", text(document, "#outTotal"));
  ok(text(document, "#drvNote").includes("New York"), "New York additional-driver rule shown for JFK");
  pick(document, window, "preset", "avg");
  ok(text(document, "#outTotal").includes("470.48"), "back to US average → $470.48");

  /* demand pricing toggle */
  const demandBox = document.getElementById("demandPricing");
  demandBox.checked = true;
  demandBox.dispatchEvent(new window.Event("change", { bubbles: true }));
  ok(R.getState().demandPricing === true, "demand pricing enabled from the checkbox");
  ok(document.getElementById("demandNote").hidden === false, "demand note visible when enabled");
  ok(text(document, "#demandNote").includes("%"), "demand note shows a percentage");
  ok(!text(document, "#outTotal").includes("470.48"), "total changes with demand pricing");
  demandBox.checked = false;
  demandBox.dispatchEvent(new window.Event("change", { bubbles: true }));
  ok(document.getElementById("demandNote").hidden === true, "demand note hidden when switched off");
  ok(text(document, "#outTotal").includes("470.48"), "flat rate restores $470.48");

  /* toll modes and the toll-day input */
  pick(document, window, "toll", "usage");
  ok(document.getElementById("tollDaysWrap").hidden === false, "toll-day input shown for pay-per-toll-day");
  setValue(document, window, "tollDays", 3);
  eq(R.getState().tollDays, 3, "toll days stored");
  ok(text(document, "#outTotal").includes("488.22"), "3 toll days → $488.22", text(document, "#outTotal"));
  pick(document, window, "toll", "pass");
  ok(document.getElementById("tollDaysWrap").hidden === true, "toll-day input hidden for the pass");
  ok(text(document, "#outTotal").includes("566.01"), "US-average pass $15.99/day → $566.01", text(document, "#outTotal"));
  ok(text(document, "#tollPassHint").includes("15.99"), "pass hint shows the state rate");
  pick(document, window, "preset", "hnl");
  ok(text(document, "#tollPassHint").includes("No toll roads"), "Hawaii pass hint explains there are no toll roads", text(document, "#tollPassHint"));
  pick(document, window, "preset", "avg");
  pick(document, window, "toll", "none");

  /* young-driver waiver field */
  pick(document, window, "age", "young");
  ok(text(document, "#outTotal").includes("631.80"), "young driver → $631.80", text(document, "#outTotal"));
  pick(document, window, "youngWaiver", "aaa");
  ok(text(document, "#outTotal").includes("470.48"), "AAA + Hertz waiver → $470.48", text(document, "#outTotal"));
  pick(document, window, "youngWaiver", "none");
  pick(document, window, "age", "25plus");

  /* city pickup */
  pick(document, window, "pickup", "city");
  ok(text(document, "#outTotal").includes("400.18"), "city pickup counter total → $400.18", text(document, "#outTotal"));
  ok(document.querySelector("#cityMemo").hidden === false, "city memo visible");
  ok(text(document, "#cityMemo").includes("435.18"), "city memo shows the total with transfer");
  pick(document, window, "pickup", "airport");

  /* 5 path cards + badges */
  const cards = Array.from(document.querySelectorAll("#pathCards .path-card"));
  eq(cards.length, 5, "5 path cards rendered");
  eq(cards.map((c) => c.getAttribute("data-path")).join(","), "airport,city,membership,turo,discount", "path card order fixed ①–⑤");
  eq(document.querySelectorAll("#pathCards .is-best").length, 1, "exactly one best card");
  eq(document.querySelector("#pathCards .is-best").getAttribute("data-path"), "discount", "best badge on discount card");
  eq(document.querySelector("#pathCards .is-pick").getAttribute("data-path"), "airport", "your-pick badge on airport card");
  ok(text(document, "#bestBanner").includes("424.65") && text(document, "#bestBanner").includes("45.83"), "best banner shows amount and saving");
  for (const c of cards) {
    ok(c.querySelector("details.path-details summary") != null, `${c.getAttribute("data-path")} has breakdown details`);
    ok(c.querySelector(".cta") != null, `${c.getAttribute("data-path")} has a CTA`);
  }

  /* shareable URL */
  const url = R.buildShareUrl();
  ok(url.includes("p=avg"), "share URL carries the preset", url);
  ok(url.includes("pd=2026-03-02") && url.includes("rd=2026-03-07"), "share URL carries both dates", url);
  ok(url.includes("l=en"), "share URL carries the language", url);
  ok(window.location.search.includes("pd=2026-03-02"), "address bar kept in sync with the estimate", window.location.search);
  const parsed = R.parseQuery("?p=hnl&pd=2026-06-01&rd=2026-06-08&r=75&k=city&a=young&w=usaa&i=none&t=usage&td=2&x=1&dm=0&l=ko");
  eq(parsed.preset, "hnl", "query parser reads the preset");
  eq(parsed.pickupDate, "2026-06-01", "query parser reads the pickup date");
  eq(parsed.baseRate, 75, "query parser reads the rate");
  eq(parsed.youngWaiver, "usaa", "query parser reads the waiver");
  eq(parsed.demandPricing, false, "query parser reads the demand flag");
  eq(parsed.lang, "ko", "query parser reads the language");

  /* copy buttons */
  let copied = "";
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText: (txt) => { copied = txt; return Promise.resolve(); } },
    configurable: true
  });
  document.getElementById("shareSummaryBtn").click();
  await tick();
  ok(copied.includes("Rental True Cost — quote summary"), "summary copy has a title", copied.slice(0, 60));
  ok(copied.includes("$470.48"), "summary copy includes the counter total");
  ok(copied.includes("https://rental-true-cost.test/"), "summary copy includes the share link");
  ok(document.getElementById("toast").classList.contains("show"), "copy shows a toast");
  copied = "";
  document.getElementById("shareLinkBtn").click();
  await tick();
  ok(copied.includes("p=avg") && copied.includes("rd=2026-03-07"), "link copy contains the quote parameters", copied);

  /* script copy still works */
  copied = "";
  document.getElementById("copyScriptsBtn").click();
  await tick();
  ok(R.SCRIPTS.every((s) => copied.includes(R.I18N.en[s.quote])), "copy button copies all 6 English script lines");

  /* reset returns to today-based defaults */
  document.getElementById("resetBtn").click();
  const rs = R.getState();
  eq(rs.days, 5, "reset restores a 5-day range");
  eq(rs.preset, "avg", "reset restores the US average preset");
  eq(rs.demandPricing, true, "reset re-enables demand pricing");
  ok(document.getElementById("demandNote").hidden === false, "demand note visible after reset");

  ok(errors.length === 0, "no runtime errors during interaction tests", errors.join(" | "));
  window.close();
}

/* ================================================================
   8. Language switching across the UI
   ================================================================ */
section("8. Language switching across the UI");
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
    const nodes = Array.from(document.querySelectorAll("[data-i18n]"));
    const mismatched = nodes.filter((n) => n.textContent !== R.I18N[l][n.getAttribute("data-i18n")]);
    ok(mismatched.length === 0, `[${l}] all ${nodes.length} static i18n nodes translated`, mismatched.slice(0, 3).map((n) => n.getAttribute("data-i18n")).join(","));
    const ariaNodes = Array.from(document.querySelectorAll("[data-i18n-aria]"));
    const ariaBad = ariaNodes.filter((n) => n.getAttribute("aria-label") !== R.I18N[l][n.getAttribute("data-i18n-aria")]);
    ok(ariaBad.length === 0, `[${l}] aria labels translated`);
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll("script,style").forEach((n) => n.remove());
    const bodyText = clone.textContent;
    ok(!/\{[A-Za-z0-9_]+\}/.test(bodyText), `[${l}] no unresolved {placeholders} in rendered text`);
    ok(!/undefined|NaN|\[object Object\]/.test(bodyText), `[${l}] no undefined/NaN rendered`);
    eq(text(document, "#daysSummary"), R.I18N[l].daysCount.replace("{days}", "5"), `[${l}] days summary localized`);
    ok(text(document, "#demandNote") === "", `[${l}] demand note stays hidden when weighting is off`);
    const presetLabels = Array.from(document.querySelectorAll("#presetGrid strong")).map((n) => n.textContent);
    ok(presetLabels[0] === R.I18N[l].presetAvg, `[${l}] preset labels localized`, presetLabels[0]);
    ok(text(document, "#bestBanner") === R.t("bestSummary", { name: R.I18N[l].pathDiscountName, amount: R.fmtUSD(424.65), saving: R.fmtUSD(45.83) }), `[${l}] best banner fully localized`, text(document, "#bestBanner"));
    eq(document.querySelectorAll("#scriptCards .script-card").length, 6, `[${l}] 6 script cards`);
    ok(Array.from(document.querySelectorAll("#liveActions a")).every((a) => a.textContent === R.I18N[l].liveOpen.replace("{partner}", a.textContent.includes("Turo") ? "Turo" : "Kayak")), `[${l}] live link labels localized`);
    const leak = ["pathAirportName", "bdConcession", "bestSummary", "extraPct", "demandNote"].filter((k) => bodyText.includes(k));
    ok(leak.length === 0, `[${l}] no raw i18n key names leak into rendered text`);
  }
  ok(errors.length === 0, "no runtime errors during language switching", errors.join(" | "));
  window.close();
}

/* ================================================================
   9. Affiliate CTAs
   ================================================================ */
section("9. Affiliate CTAs (empty state → configured)");
{
  const { window, document, errors } = boot();
  const R = window.__RTC__;
  const emptyPath = document.querySelectorAll("#pathCards .cta.is-empty");
  eq(emptyPath.length, 5, "all 5 path CTAs are empty-state buttons when URLs are blank");
  eq(document.querySelectorAll("#pathCards a.cta").length, 0, "no anchors while unconfigured");
  eq(text(document, "#guideCta .cta.is-empty"), R.t("ctaEmpty"), "guide CTA empty-state label");
  emptyPath[0].click();
  ok(document.getElementById("toast").classList.contains("show") && text(document, "#toast") === R.t("ctaEmptyToast"), "clicking empty CTA shows guidance toast");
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
  ok(byPath("city").href.includes("a_aid=TESTID") && byPath("city").href.includes("utm_medium=affiliate"), "existing query kept and utm_medium added");
  eq(byPath("city").target, "_blank", "configured CTA opens new tab");
  ok(byPath("city").rel.includes("sponsored") && byPath("city").rel.includes("noopener"), "configured CTA rel=sponsored noopener");
  const guide = document.querySelector("#guideCta a.cta");
  ok(guide != null && guide.href.includes("example.gumroad.com") && guide.target === "_blank", "Gumroad guide CTA becomes a link");
  ok(errors.length === 0, "no errors in CTA tests", errors.join(" | "));
  window.close();
}

/* ================================================================
   9b. AFFILIATE_CONFIG readiness — clean defaults, no invented URLs
   ================================================================ */
section("9b. AFFILIATE_CONFIG readiness");
{
  const { window, document, errors } = boot();
  const R = window.__RTC__;
  const cfg = R.AFFILIATE_CONFIG;
  ok(window.AFFILIATE_CONFIG === cfg, "AFFILIATE_CONFIG is exposed on window for quick editing/verification");
  ["discoverCars", "rentalCars", "turo", "gumroad"].forEach((key) => {
    ok(typeof cfg[key] === "string" && cfg[key] === "", key + " starts as a clean empty string (no invented URL)");
  });
  ok(Object.keys(cfg.pathPartner || {}).length === 5, "pathPartner maps all 5 booking paths");
  const pathIds = R.getPathways(R.getState()).map((p) => p.id);
  ok(pathIds.every((id) => ["discoverCars", "rentalCars", "turo", "gumroad"].indexOf(cfg.pathPartner[id]) !== -1), "every pathPartner target is a real AFFILIATE_CONFIG key");
  ok(cfg.utm && cfg.utm.source === "rental_true_cost" && cfg.utm.medium === "affiliate", "UTM defaults are ready (source=rental_true_cost, medium=affiliate)");
  eq(document.querySelectorAll("#pathCards a.cta").length, 0, "no affiliate anchors render while AFFILIATE_CONFIG is blank");
  const liveBoot = boot({ url: "https://rental-true-cost.test/?p=lax&pd=2026-03-02&rd=2026-03-07&l=en" });
  const liveAnchors = Array.from(liveBoot.document.querySelectorAll("#liveActions a"));
  eq(liveAnchors.length, 2, "the 2 honest Kayak/Turo deep links remain available without affiliate URLs");
  ok(liveAnchors.every((a) => !/\bsponsored\b/.test(a.rel)), "unaffiliated deep links are not marked sponsored");
  liveBoot.window.close();
  ok(errors.length === 0, "no errors in AFFILIATE_CONFIG readiness checks", errors.join(" | "));
  window.close();
}

/* ================================================================
   10. Theme, checklist, persistence, accessibility, static + SEO
   ================================================================ */
section("10. Theme, checklist, persistence, a11y, static & SEO");
{
  const { window, document, errors } = boot();
  eq(document.documentElement.getAttribute("data-theme"), "light", "default theme light when OS is light");
  const themeBtn = document.getElementById("themeBtn");
  eq(themeBtn.getAttribute("aria-pressed"), "false", "theme toggle aria-pressed=false in light mode");
  eq(document.getElementById("themeColor").getAttribute("content"), "#0d9488", "theme-color meta is teal in light mode");
  document.getElementById("themeBtn").click();
  eq(document.documentElement.getAttribute("data-theme"), "dark", "theme toggles to dark");
  eq(themeBtn.getAttribute("aria-pressed"), "true", "theme toggle aria-pressed=true in dark mode");
  eq(document.getElementById("themeColor").getAttribute("content"), "#080f1c", "theme-color meta is dark in dark mode");
  eq(window.localStorage.getItem("rtc_theme"), "dark", "theme persisted");
  document.getElementById("themeBtn").click();
  eq(document.documentElement.getAttribute("data-theme"), "light", "theme toggles back to light");
  eq(themeBtn.getAttribute("aria-pressed"), "false", "theme toggle aria-pressed returns to false");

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

  {
    const b = boot({ dark: true, language: "ko-KR" });
    eq(b.document.documentElement.getAttribute("data-theme"), "dark", "OS dark preference respected on first load");
    eq(b.window.__RTC__.getLang(), "ko", "OS Korean language detected");
    b.window.close();
  }
  {
    const b = boot({
      url: "https://rental-true-cost.test/",
      storage: {
        rtc_theme: "dark",
        rtc_checklist_v1: JSON.stringify([true, true, false, false, true, false, false, false]),
        rtc_state_v1: JSON.stringify({
          days: 7, baseRate: 80, pickup: "city", preset: "lax", age: "young", youngWaiver: "none",
          insurance: "none", toll: "pass", tollDays: 2, extraDrivers: 1, demandPricing: false,
          pickupDate: "2026-05-04", returnDate: "2026-05-11"
        }),
        rtc_lang: "ja"
      }
    });
    const d = b.document;
    eq(d.documentElement.getAttribute("data-theme"), "dark", "saved dark theme restored");
    eq(b.window.__RTC__.getLang(), "ja", "saved Japanese restored");
    eq(d.getElementById("pickupDate").value, "2026-05-04", "saved pickup date restored");
    eq(d.getElementById("returnDate").value, "2026-05-11", "saved return date restored");
    eq(b.window.__RTC__.getState().days, 7, "restored dates give 7 days");
    eq(d.getElementById("rate").value, "80", "saved rate restored");
    ok(d.querySelector('input[name="preset"][value="lax"]').checked, "saved preset restored");
    ok(d.querySelector('input[name="pickup"][value="city"]').checked, "saved pickup radio restored");
    ok(d.querySelector('input[name="insurance"][value="none"]').checked, "saved insurance radio restored");
    ok(d.querySelector('input[name="toll"][value="pass"]').checked, "saved toll radio restored");
    ok(d.querySelector('input[name="extraDrivers"][value="1"]').checked, "saved extra drivers radio restored");
    eq(d.querySelector("#pathCards .is-pick").getAttribute("data-path"), "city", "restored city pickup highlights city card");
    eq(text(d, "#ckProgress"), "3/8 確認済み", "saved checklist restored in Japanese");
    const state = b.window.__RTC__.getState();
    const expected = b.window.__RTC__.computeCore(state).total;
    eq(text(d, "#outTotal"), b.window.__RTC__.fmtUSD(expected), "restored state total rendered");
    ok(d.getElementById("cityMemo").hidden === false, "city memo shown for restored city pickup");
    b.window.close();
  }
  /* accessibility basics */
  {
    const { window, document } = boot();
    ok(!!document.querySelector('label[for="pickupDate"]'), "label for #pickupDate exists");
    ok(!!document.querySelector('label[for="returnDate"]'), "label for #returnDate exists");
    ok(!!document.querySelector('label[for="rate"]'), "label for #rate exists");
    const fieldsets = Array.from(document.querySelectorAll("fieldset"));
    ok(fieldsets.length === 7, `7 radio groups wrapped in fieldsets (${fieldsets.length})`);
    ok(fieldsets.every((f) => f.querySelector("legend") != null), "each fieldset has a legend");
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'));
    ok(radios.every((r) => r.closest("label") != null), "every radio has a wrapping label");
    ok(radios.every((r) => Array.from(document.querySelectorAll(`input[name="${r.name}"]`)).filter((x) => x.checked).length === 1), "one checked radio per group");
    const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    ok(checkboxes.every((c) => c.closest("label") != null), "every checkbox has a wrapping label");
    const ids = Array.from(document.querySelectorAll("[id]")).map((n) => n.id);
    ok(new Set(ids).size === ids.length, "no duplicate ids", ids.filter((x, i) => ids.indexOf(x) !== i).join(","));
    const blankTargets = Array.from(document.querySelectorAll('a[target="_blank"]'));
    ok(blankTargets.every((a) => /\bnoopener\b/.test(a.rel)), "all target=_blank links have rel=noopener");
    eq(document.querySelectorAll("h1").length, 1, "exactly one h1");
    const buttons = Array.from(document.querySelectorAll("button"));
    ok(buttons.every((b) => b.textContent.trim().length > 0 || b.getAttribute("aria-label")), "all buttons have accessible names");
    const dateType = document.querySelectorAll('input[type="date"]');
    eq(dateType.length, 2, "two native date inputs");
    ok(document.querySelector(".table-scroll").getAttribute("tabindex") === "0", "horizontal scroll table wrapper is keyboard-focusable");
    window.close();
  }
  /* static / single-file / SEO checks */
  {
    ok(!/<script[^>]+\bsrc\s*=/i.test(html), "no external <script src>");
    ok(!/<link[^>]+rel="stylesheet"[^>]*href=/i.test(html), "no external stylesheet link");
    ok(!/<img[^>]+\bsrc\s*=/i.test(html), "no <img> external files (all inline)");
    ok(!/<iframe/i.test(html), "no iframes");
    ok(!/@import/i.test(html), "no CSS @import");
    ok(!/url\(\s*["']?https?:/i.test(html), "no remote url() resources in CSS");
    ok(/<meta\s+name="viewport"/i.test(html), "viewport meta present");
    ok(/<style>[\s\S]*<\/style>/.test(html), "inline <style> present");
    ok(/<script>[\s\S]*<\/script>/.test(html), "inline <script> present");
    ok(/prefers-color-scheme:\s*dark/.test(html), "dark mode CSS supported");
    ok(/@media\s*\(max-width/.test(html), "responsive breakpoints present");
    ok(/AFFILIATE_CONFIG/.test(html) && /discoverCars/.test(html) && /rentalCars/.test(html) && /turo/.test(html) && /gumroad/.test(html), "AFFILIATE_CONFIG exposes DiscoverCars / Rentalcars / Turo / Gumroad");

    /* SEO */
    ok(/<link rel="canonical" href="https:\/\/odongho132\.github\.io\/rental-true-cost\/">/.test(html), "canonical URL present");
    const staticDesc = (html.match(/<meta name="description" id="metaDesc" content="([^"]*)">/) || [])[1] || "";
    ok(staticDesc.length >= 80 && staticDesc.length <= 170, "static meta description is filled before JS runs", staticDesc.length);
    eq(staticDesc, boot().window.__RTC__.I18N.en.metaDesc, "static meta description matches the EN dictionary value");
    const hreflangTags = Array.from(html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)).map((m) => [m[1], m[2]]);
    const hreflangMap = Object.fromEntries(hreflangTags);
    eq(Object.keys(hreflangMap).length, 6, "head declares 6 hreflang alternates (x-default + 5 languages)");
    ["x-default", "en", "ko", "zh-CN", "vi", "ja"].forEach((code) => {
      ok(!!hreflangMap[code], "head hreflang " + code + " present");
    });
    eq(hreflangMap["ko"], "https://odongho132.github.io/rental-true-cost/?l=ko", "ko hreflang points at the ?l=ko URL");
    ok(/<meta property="og:title"/.test(html), "Open Graph title present");
    ok(/<meta property="og:description"/.test(html), "Open Graph description present");
    ok(/<meta property="og:image" content="https:\/\/odongho132\.github\.io\/rental-true-cost\/og\.png">/.test(html), "Open Graph image present");
    ok(/<meta property="og:image:type" content="image\/png">/.test(html), "Open Graph image type present");
    ok(/<meta name="twitter:image:alt" content="[^"]+">/.test(html), "Twitter image alt text present");
    ok(/<meta property="og:url"/.test(html), "Open Graph url present");
    ok(/<meta property="og:locale" content="en_US">/.test(html) && /og:locale:alternate/.test(html), "Open Graph locales present");
    ok(/<meta name="twitter:card" content="summary_large_image">/.test(html), "Twitter card meta present");
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    ok(!!ld, "JSON-LD block present");
    let ldOk = false;
    let ldData = null;
    try { ldData = JSON.parse(ld[1]); ldOk = true; } catch (e) {}
    ok(ldOk, "JSON-LD parses as JSON", ldOk ? "" : "invalid JSON");
    if (ldData) {
      eq(ldData["@type"], "WebApplication", "JSON-LD is a WebApplication");
      eq(ldData.url, "https://odongho132.github.io/rental-true-cost/", "JSON-LD url matches the live site");
      eq(ldData.offers.price, "0", "JSON-LD marks the app free");
      ok(Array.isArray(ldData.inLanguage) && ldData.inLanguage.length === 5, "JSON-LD lists all 5 languages");
      eq(ldData.image, "https://odongho132.github.io/rental-true-cost/og.png", "JSON-LD declares the share image");
      ok(/^\d{4}-\d{2}-\d{2}$/.test(ldData.dateModified || ""), "JSON-LD carries an ISO dateModified");
    }
    ok(/<meta name="robots" content="index,follow/.test(html), "robots meta allows indexing");

    /* robots.txt and sitemap.xml */
    const robotsPath = path.join(ROOT, "robots.txt");
    const sitemapPath = path.join(ROOT, "sitemap.xml");
    ok(fs.existsSync(robotsPath), "robots.txt exists");
    ok(fs.existsSync(sitemapPath), "sitemap.xml exists");
    if (fs.existsSync(robotsPath)) {
      const robots = fs.readFileSync(robotsPath, "utf8");
      ok(/User-agent:\s*\*/i.test(robots), "robots.txt has a user-agent rule");
      ok(/Sitemap:\s*https:\/\/odongho132\.github\.io\/rental-true-cost\/sitemap\.xml/i.test(robots), "robots.txt points at the sitemap");
      for (const ua of ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "Bingbot", "Yeti", "kakaotalk-scrap", "Daumoa"]) {
        ok(new RegExp("User-agent:\\s*" + ua + "\\s*\\nAllow: /", "i").test(robots), "robots.txt explicitly allows " + ua);
      }
    }
    if (fs.existsSync(sitemapPath)) {
      const sm = fs.readFileSync(sitemapPath, "utf8");
      ok(/<urlset[^>]+sitemap/.test(sm), "sitemap has a urlset");
      ok(sm.includes("https://odongho132.github.io/rental-true-cost/"), "sitemap lists the live URL");
      ok(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sm), "sitemap entry has a lastmod date");
      const smHreflang = {};
      for (const m of sm.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)) smHreflang[m[1]] = m[2];
      eq(Object.keys(smHreflang).length, 6, "sitemap declares 6 hreflang alternates");
      let allMatch = true;
      for (const code of ["x-default", "en", "ko", "zh-CN", "vi", "ja"]) {
        if (smHreflang[code] !== hreflangMap[code]) allMatch = false;
      }
      ok(allMatch, "sitemap hreflang URLs match the head link alternates", JSON.stringify(smHreflang));
    }

    /* llms.txt — must exist and agree with the page it describes */
    const llmsPath = path.join(ROOT, "llms.txt");
    ok(fs.existsSync(llmsPath), "llms.txt exists");
    if (fs.existsSync(llmsPath)) {
      const llms = fs.readFileSync(llmsPath, "utf8");
      ok(/^# \S/.test(llms), "llms.txt opens with an H1 title");
      ok(/^> \S/m.test(llms), "llms.txt has a one-line summary blockquote");
      ok(llms.includes("https://odongho132.github.io/rental-true-cost/\n"), "llms.txt carries the live tool URL");
      for (const lang of ["English", "Korean", "Chinese (Simplified)", "Vietnamese", "Japanese"]) {
        ok(llms.includes(lang), "llms.txt lists " + lang);
      }
      ok(llms.includes("Links open the booking site directly. We earn no commission from them, and the estimates do not depend on which link you use."), "llms.txt no-commission line matches the page notice verbatim");
      ok(/not live prices/i.test(llms), "llms.txt says the estimates are not live prices");
      ok(/No savings are guaranteed/i.test(llms), "llms.txt says no savings are guaranteed");
      for (const url of ["https://odongho132.github.io/", "https://odongho132.github.io/aeo-checker/", "https://odongho132.github.io/creator-tax-hub/"]) {
        ok(llms.includes("](" + url + ")"), "llms.txt cross-links " + url);
      }
      ok(llms.includes("https://odongho132.github.io/rental-true-cost/robots.txt"), "llms.txt links robots.txt");
      ok(llms.includes("https://odongho132.github.io/rental-true-cost/sitemap.xml"), "llms.txt links sitemap.xml");
      for (const code of ["ko", "zh", "vi", "ja"]) {
        ok(llms.includes("https://odongho132.github.io/rental-true-cost/?l=" + code), "llms.txt links the " + code + " language version");
      }
      /* numbers claimed in llms.txt must match the page itself */
      const methodTable = (html.match(/<table class="method-table">([\s\S]*?)<\/table>/) || [])[1] || "";
      const assumptionRows = (methodTable.match(/<tr>/g) || []).length - 1; /* minus the header row */
      ok(assumptionRows > 0 && new RegExp("\\b" + assumptionRows + "-row").test(llms), "llms.txt assumption-table row count matches the page", assumptionRows);
      const sourcesBlock = (html.match(/<ul class="sources">([\s\S]*?)<\/ul>/) || [])[1] || "";
      const sourceCount = (sourcesBlock.match(/<li>/g) || []).length;
      ok(sourceCount > 0 && llms.includes(sourceCount + " sources"), "llms.txt source count matches the page", sourceCount);
      ok(/5 booking paths|five booking paths/i.test(llms) && /PRESETS/.test(html), "llms.txt keeps the five-path comparison framing");
      for (const iata of ["LAX", "SFO", "LAS", "MCO", "JFK", "EWR", "MIA", "HNL"]) {
        ok(llms.includes(iata), "llms.txt lists the " + iata + " region preset");
      }
    }

    /* mobile UX + contrast guards */
    const mobileBlock = (html.match(/@media \(max-width:700px\)\{[\s\S]*?\n\}/) || [""])[0];
    ok(/input\[type="date"\]\{font-size:16px\}/.test(mobileBlock), "mobile media query keeps date inputs at 16px (no iOS zoom)");
    ok(/\.cta\{[^}]*background:var\(--accent-strong\)/.test(html), "CTA buttons use the higher-contrast accent-strong fill");
    ok(/\.lang-btn\[aria-pressed="true"\]\{background:var\(--accent-strong\)/.test(html), "pressed language button uses the higher-contrast accent-strong fill");
    ok(/\.live-btn\{[^}]*background:var\(--accent-strong\)/.test(html), "live-price buttons use the higher-contrast accent-strong fill");
    const relLum = (hex) => {
      const c = hex.replace("#", "").match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const contrast = (a, b) => { const la = relLum(a), lb = relLum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
    ok(contrast("#0f766e", "#ffffff") >= 4.5, "light theme accent-strong button text meets WCAG AA 4.5:1", contrast("#0f766e", "#ffffff").toFixed(2));
    ok(contrast("#04221f", "#5eead4") >= 4.5, "dark theme accent-strong button text meets WCAG AA 4.5:1", contrast("#04221f", "#5eead4").toFixed(2));

    const sizeKB = Math.round(Buffer.byteLength(html, "utf8") / 1024);
    ok(sizeKB < 260, `single file size reasonable (${sizeKB} KB)`);
    console.log(`  · index.html size: ${sizeKB} KB; dictionary keys: ${Object.keys(boot().window.__RTC__.I18N.en).length}; presets: ${boot().window.__RTC__.PRESETS.length}`);
  }
}

/* ================================================================
   11. Static HTML defaults — assumption table + no-commission notice
   (crawlers/AI extractors must see the text before any JS runs)
   ================================================================ */
section("11. Static HTML defaults (assumption table & no-commission notice)");
{
  const { window } = boot();
  const R = window.__RTC__;
  const EN = R.I18N.en;
  window.close();

  /* Raw source parsed with scripts off = what a no-JS crawler extracts. */
  const raw = new JSDOM(html, { url: "https://rental-true-cost.test/" });
  const rawDoc = raw.window.document;
  const rawRows = Array.from(rawDoc.querySelectorAll(".method-table tbody tr"));
  eq(rawRows.length, 17, "assumption table has 17 data rows in static HTML");
  const rawCells = rawRows.flatMap((tr) => Array.from(tr.querySelectorAll("td")));
  eq(rawCells.length, 34, "17 rows × 2 cells present in static HTML");
  const emptyCells = rawCells.filter((td) => td.textContent.trim() === "");
  ok(emptyCells.length === 0, "no empty assumption cell in static HTML", emptyCells.length + " empty");
  const unknownKeys = rawCells.filter((td) => !(td.getAttribute("data-i18n") in EN));
  ok(unknownKeys.length === 0, "every static assumption cell carries a dictionary key");
  const cellMismatch = rawCells.filter((td) => td.textContent.trim() !== EN[td.getAttribute("data-i18n")]);
  ok(cellMismatch.length === 0, "static assumption cells hold the English default text", cellMismatch.slice(0, 3).map((td) => td.getAttribute("data-i18n")).join(","));
  const staleStatic = Array.from(rawDoc.querySelectorAll("[data-i18n]"))
    .filter((n) => n.textContent.trim() !== "" && n.textContent.trim() !== EN[n.getAttribute("data-i18n")])
    .map((n) => n.getAttribute("data-i18n"));
  ok(staleStatic.length === 0, "every static default text matches the English dictionary (no stale pre-JS copy)", staleStatic.join(","));
  const rawIntro = rawDoc.querySelector('[data-i18n="methodIntro"]');
  ok(rawIntro && rawIntro.textContent.trim() === EN.methodIntro, "static method intro is filled with the English default");
  const rawCap = rawDoc.querySelector('[data-i18n="mCapNote"]');
  ok(rawCap && rawCap.textContent.trim() !== "" && rawCap.textContent.trim() === EN.mCapNote, "static CFC/Turo cap note is filled");

  /* Non-affiliate / no-commission disclosure must be static too. */
  const rawNotice = rawDoc.querySelector('[data-i18n="liveDisclosure"]');
  ok(rawNotice != null, "non-affiliate disclosure element exists in static HTML");
  ok(rawNotice && rawNotice.textContent.trim() === EN.liveDisclosure, "static disclosure matches the English dictionary value");
  ok(rawNotice && /no commission/i.test(rawNotice.textContent) && !/may earn a commission/i.test(rawNotice.textContent), "static disclosure states no commission (matches the empty AFFILIATE_CONFIG)");
  ok(rawNotice != null && !rawNotice.closest("#liveActions"), "disclosure sits outside the rendered live links so it cannot disappear");
  const rawBodyClone = rawDoc.body.cloneNode(true);
  rawBodyClone.querySelectorAll("script,style").forEach((n) => n.remove());
  const rawBody = rawBodyClone.textContent;
  ok(!/\{[A-Za-z0-9_]+\}/.test(rawBody), "static HTML carries no unresolved {placeholders}");
  ok(!/undefined|NaN|\[object Object\]/.test(rawBody), "static HTML carries no undefined/NaN artifacts");

  /* The copy must not call an unaffiliated booking site a "partner" / "affiliate". */
  const affiliateWords = /제휴|affiliate|提携|đối tác|合作/i;
  for (const l of R.LANGS) {
    const copy = R.I18N[l].liveNote + " " + R.I18N[l].liveDisclosure;
    ok(!affiliateWords.test(copy), `[${l}] live-price copy does not call the booking site a partner/affiliate`, copy.slice(0, 60));
    ok(!affiliateWords.test(R.I18N[l].liveAria), `[${l}] live link aria label does not call the site a partner/affiliate`, R.I18N[l].liveAria);
  }

  /* After JS boots, defaults stay in place and language switching overwrites them. */
  const live = boot({ language: "en-US", url: "https://rental-true-cost.test/?p=lax&pd=2026-03-02&rd=2026-03-07&l=en" });
  const doc = live.document;
  const renderedCells = Array.from(doc.querySelectorAll(".method-table tbody td"));
  eq(renderedCells.length, 34, "rendered assumption table keeps all 34 cells");
  ok(renderedCells.every((td) => td.textContent.trim() !== ""), "rendered assumption table has no empty cell");
  ok(text(doc, '[data-i18n="liveDisclosure"]') === live.window.__RTC__.I18N.en.liveDisclosure, "rendered disclosure shows the English default");
  for (const l of live.window.__RTC__.LANGS) {
    doc.querySelector(`.lang-btn[data-lang="${l}"]`).click();
    const D = live.window.__RTC__.I18N[l];
    const bad = Array.from(doc.querySelectorAll(".method-table tbody td")).filter((td) => td.textContent !== D[td.getAttribute("data-i18n")]);
    ok(bad.length === 0, `[${l}] assumption table cells all translated`, bad.slice(0, 3).map((td) => td.getAttribute("data-i18n")).join(","));
    ok(text(doc, '[data-i18n="liveDisclosure"]') === D.liveDisclosure, `[${l}] disclosure translated`);
    ok(D.liveDisclosure.trim() !== "" && text(doc, '[data-i18n="liveDisclosure"]').trim() !== "", `[${l}] disclosure is not empty`);
    const liveAria = Array.from(doc.querySelectorAll("#liveActions a")).map((a) => a.getAttribute("aria-label") || "");
    ok(liveAria.length > 0 && liveAria.every((label) => label.includes(D.liveAria)), `[${l}] live deep links announce the neutral aria label`, liveAria.join(" | "));
  }
  ok(live.errors.length === 0, "no runtime errors in static-default checks", live.errors.join(" | "));
  live.window.close();
}

/* ================================================================
   12. Footer cross-links, privacy notice, FAQ + FAQPage JSON-LD
   (Muse row 197 / Gemini row 198 QA — crawlers must see it before JS runs)
   ================================================================ */
section("12. Footer cross-links, privacy notice & FAQ schema");
{
  const { window } = boot();
  const R = window.__RTC__;
  const EN = R.I18N.en;
  window.close();

  const raw = new JSDOM(html, { url: "https://rental-true-cost.test/" });
  const rawDoc = raw.window.document;

  /* --- footer: More free tools cross-links with UTM --- */
  const toolsP = rawDoc.querySelector("footer .footer-tools");
  ok(toolsP != null, "footer has a .footer-tools paragraph in static HTML");
  const toolsLinks = toolsP ? Array.from(toolsP.querySelectorAll("a")) : [];
  eq(toolsLinks.length, 4, "footer tools paragraph has exactly 4 cross-links");
  const hrefs = toolsLinks.map((a) => a.getAttribute("href"));
  ok(hrefs.includes("https://odongho132.github.io/?utm_source=rental_true_cost&utm_medium=footer"), "footer links to the root hub", hrefs.join(" | "));
  ok(hrefs.includes("https://odongho132.github.io/aeo-checker/?utm_source=rental_true_cost&utm_medium=footer"), "footer links to the AEO checker with rental_true_cost/footer UTM", hrefs.join(" | "));
  ok(hrefs.includes("https://odongho132.github.io/creator-tax-hub/?utm_source=rental_true_cost&utm_medium=footer"), "footer links to the tax hub with rental_true_cost/footer UTM", hrefs.join(" | "));
  ok(hrefs.includes("https://odongho132.github.io/ca-apostille-precheck/?utm_source=rental_true_cost&utm_medium=footer"), "footer links the apostille precheck with rental_true_cost/footer UTM (round 10)", hrefs.join(" | "));
  ok(toolsP && /precheck only/i.test(toolsP.textContent) && /not open yet/i.test(toolsP.textContent), "footer keeps the apostille precheck-only gate notice");
  ok(toolsP && /More free tools/i.test(toolsP.textContent), "footer carries the 'More free tools' label");
  ok(toolsLinks.every((a) => (a.getAttribute("href") || "").startsWith("https://odongho132.github.io/")), "every footer tool link is an absolute https link");
  ok(toolsLinks.every((a) => a.getAttribute("target") == null || a.getAttribute("rel") != null), "any target=_blank footer link carries rel");
  eq(toolsLinks[0] && toolsLinks[0].textContent.trim(), EN.footerToolsLead, "static footer lead text matches the EN dictionary");

  /* --- footer: browser-only privacy notice --- */
  const privacy = rawDoc.querySelector('footer [data-i18n="footerPrivacy"]');
  ok(privacy != null, "footer privacy notice element exists in static HTML");
  ok(privacy && privacy.textContent.trim() === EN.footerPrivacy, "static privacy notice matches the EN dictionary value");
  ok(privacy && /browser/i.test(privacy.textContent) && /server/i.test(privacy.textContent), "EN privacy notice says inputs stay in the browser and are not sent to a server");
  ok(privacy && privacy.textContent.trim() !== "" && !/\{[A-Za-z0-9_]+\}/.test(privacy.textContent), "static privacy notice has no unresolved placeholders");
  ok(privacy && !/umami|cookie|analytics/i.test(privacy.textContent), "privacy notice makes no analytics claim the page does not implement");

  /* --- FAQ section: visible, static, 4 questions --- */
  const faqSec = rawDoc.querySelector("section#faq");
  ok(faqSec != null, "FAQ section exists in static HTML");
  const faqTitle = faqSec ? faqSec.querySelector("h2") : null;
  ok(faqTitle != null && faqTitle.getAttribute("data-i18n") === "faqTitle", "FAQ has a translated h2 heading");
  eq(faqTitle && faqTitle.textContent.trim(), EN.faqTitle, "FAQ heading static text matches the EN dictionary");
  const faqItems = faqSec ? Array.from(faqSec.querySelectorAll("details.faq")) : [];
  eq(faqItems.length, 12, "FAQ has 12 visible question entries (11 EN + 1 Korean-only, round 10)");
  for (let i = 0; i < 11; i++) {
    const n = i + 1;
    const item = faqItems[i];
    const sum = item ? item.querySelector("summary") : null;
    const ans = item ? item.querySelector("p") : null;
    ok(sum != null && sum.getAttribute("data-i18n") === "faqQ" + n, `FAQ Q${n} summary bound to faqQ${n}`);
    ok(ans != null && ans.getAttribute("data-i18n") === "faqA" + n, `FAQ A${n} bound to faqA${n}`);
    eq(sum && sum.textContent.trim(), EN["faqQ" + n], `FAQ Q${n} static text matches the EN dictionary`);
    eq(ans && ans.textContent.trim(), EN["faqA" + n], `FAQ A${n} static text matches the EN dictionary`);
    ok(ans && ans.textContent.trim().length >= 80, `FAQ A${n} is a substantive answer`, ans ? ans.textContent.trim().length : 0);
  }
  const faqText = faqSec ? faqSec.textContent : "";
  ok(/hidden fees/i.test(EN.faqQ1), "FAQ covers the 'rental hidden fees' topic");
  ok(/airport vs off-airport/i.test(EN.faqQ2), "FAQ covers the 'airport vs off-airport car rental' topic");
  ok(/not a quote/i.test(EN.faqA1) && /no savings are guaranteed/i.test(EN.faqA2), "FAQ keeps no-quote / no-guarantee wording");
  ok(!/guarantee[sd]?\s+(the\s+)?(lowest|cheapest|savings|price|quote)/i.test(faqText), "FAQ makes no price or savings guarantee");
  ok(!/best price|lowest price guaranteed/i.test(faqText), "FAQ makes no superlative price claim");

  /* --- FAQPage JSON-LD matches the visible English FAQ --- */
  const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  eq(ldBlocks.length, 2, "page has two JSON-LD blocks (WebApplication + FAQPage)");
  let faqLd = null;
  try { faqLd = JSON.parse(ldBlocks[1]); } catch (e) {}
  ok(faqLd != null, "FAQPage JSON-LD parses as JSON");
  if (faqLd) {
    eq(faqLd["@context"], "https://schema.org", "FAQPage JSON-LD has schema.org context");
    eq(faqLd["@type"], "FAQPage", "second JSON-LD block is FAQPage");
    eq(faqLd["@id"], "https://odongho132.github.io/rental-true-cost/#faq", "FAQPage @id targets the live FAQ section");
    eq(faqLd.inLanguage, "en", "FAQPage inLanguage is en (matches the static HTML language)");
    const qs = Array.isArray(faqLd.mainEntity) ? faqLd.mainEntity : [];
    eq(qs.length, 11, "FAQPage lists 11 questions");
    for (let i = 0; i < qs.length; i++) {
      const n = i + 1;
      eq(qs[i]["@type"], "Question", `FAQPage entry ${n} is a Question`);
      eq(qs[i].name, EN["faqQ" + n], `FAQPage Q${n} matches the visible EN dictionary question`);
      eq(qs[i].acceptedAnswer && qs[i].acceptedAnswer["@type"], "Answer", `FAQPage entry ${n} has an Answer`);
      eq(qs[i].acceptedAnswer && qs[i].acceptedAnswer.text, EN["faqA" + n], `FAQPage A${n} matches the visible EN dictionary answer`);
    }
    const seenQ = new Set(qs.map((q) => q.name));
    eq(seenQ.size, qs.length, "FAQPage questions are unique");
    ok(!/guarantee[sd]?\s+(the\s+)?(lowest|cheapest|savings|price|quote)/i.test(JSON.stringify(faqLd)), "FAQPage schema makes no price or savings guarantee");
  }

  /* --- every language: footer links keep UTM, privacy + FAQ translate --- */
  const live = boot({ language: "en-US", url: "https://rental-true-cost.test/?p=lax&pd=2026-03-02&rd=2026-03-07&l=en" });
  const doc = live.document;
  const lan = live.window.__RTC__.LANGS;
  eq(lan.join(","), "en,ko,zh,vi,ja", "same 5 languages cover footer, privacy and FAQ");
  for (const l of lan) {
    doc.querySelector(`.lang-btn[data-lang="${l}"]`).click();
    const D = live.window.__RTC__.I18N[l];
    const hrefAfter = Array.from(doc.querySelectorAll("footer .footer-tools a")).map((a) => a.getAttribute("href"));
    ok(hrefAfter.includes("https://odongho132.github.io/aeo-checker/?utm_source=rental_true_cost&utm_medium=footer") && hrefAfter.includes("https://odongho132.github.io/creator-tax-hub/?utm_source=rental_true_cost&utm_medium=footer"), `[${l}] footer cross-links keep UTM after language switch`, hrefAfter.join(" | "));
    eq(text(doc, 'footer [data-i18n="footerPrivacy"]'), D.footerPrivacy, `[${l}] privacy notice translated`);
    eq(text(doc, "#faq h2"), D.faqTitle, `[${l}] FAQ heading translated`);
    for (let i = 1; i <= 11; i++) {
      const q = doc.querySelector(`#faq details.faq:nth-child(${i}) summary`);
      const a = doc.querySelector(`#faq details.faq:nth-child(${i}) p`);
      eq(q && q.textContent, D["faqQ" + i], `[${l}] FAQ Q${i} translated`);
      eq(a && a.textContent, D["faqA" + i], `[${l}] FAQ A${i} translated`);
    }
    const faqShown = doc.querySelector("#faq");
    ok(faqShown && faqShown.offsetParent !== undefined, `[${l}] FAQ section is present in the rendered DOM`);
  }
  ok(live.errors.length === 0, "no runtime errors in footer/privacy/FAQ checks", live.errors.join(" | "));
  live.window.close();
  raw.window.close();
}

/* ---------------- favicon pack links (2026-12-17) ---------------- */
section("12b. Favicon pack links");
{
  const ICON_LINKS = [
    '<link rel="icon" href="https://odongho132.github.io/favicon.ico" sizes="any" />',
    '<link rel="icon" href="https://odongho132.github.io/logo.svg" type="image/svg+xml" />',
    '<link rel="apple-touch-icon" href="https://odongho132.github.io/apple-touch-icon.png" />',
    '<link rel="manifest" href="https://odongho132.github.io/site.webmanifest" />',
  ];
  for (const line of ICON_LINKS) {
    ok(html.indexOf(line) !== -1, "head carries " + line.replace(/^.*href="([^"]+)".*$/, "$1"));
  }
  ok(html.indexOf("data:image/svg+xml,%3Csvg") === -1, "head uses the shared absolute favicon links, not an inline data-URI icon");

  /* GitHub Pages serves the user site's 404.html only from the root repo; a project repo needs its own
     copy for /rental-true-cost/<missing> to show the custom page (measured 2026-12-17). */
  const p404Path = path.join(ROOT, "404.html");
  const p404 = fs.existsSync(p404Path) ? fs.readFileSync(p404Path, "utf8") : "";
  ok(p404.length > 0, "404.html ships in this repo so missing sub-paths get the custom page");
  ok(p404.indexOf("<title>Page not found — Dongho Digital</title>") !== -1, "404 title matches the shared manuscript");
  ok(p404.indexOf('name="robots" content="noindex"') !== -1, "404 is noindex");
  ok(p404.indexOf('rel="canonical"') === -1, "404 has no canonical");
  for (const href of [
    "https://odongho132.github.io/",
    "https://odongho132.github.io/aeo-checker/",
    "https://odongho132.github.io/creator-tax-hub/",
    "https://odongho132.github.io/rental-true-cost/",
    "https://payhip.com/odongho",
  ]) {
    ok(p404.indexOf('href="' + href + '"') !== -1, "404 links to " + href);
  }
}

/* =========================================================
   2026-12-26 round 8: FAQ 4 new topics, CFC cap / FL 30-day / toll / CA 1939.19 wording, Updated date, HI 2027 note
   ========================================================= */
section("13. 2026-12-26 round 8 FAQ, fee wording and Updated date");
{
  const EN8 = boot().window.__RTC__.I18N.en;
  const rawDom = new JSDOM(html, { url: "https://odongho132.github.io/rental-true-cost/" });
  const rdoc = rawDom.window.document;
  const faqSec = rdoc.querySelector("section#faq");
  const faqText = faqSec ? faqSec.textContent : "";
  ok(/LDW/i.test(EN8.faqQ8) && /supplemental liability/i.test(EN8.faqQ8), "FAQ Q8 covers LDW and SLI cost");
  ok(/vehicle license fee/i.test(EN8.faqQ9) && /energy recovery fee/i.test(EN8.faqQ9), "FAQ Q9 covers license fee and energy recovery fee");
  ok(/concession/i.test(EN8.faqQ10) && /customer facility charge/i.test(EN8.faqQ10), "FAQ Q10 covers airport concession and CFC");
  ok(/state rental car tax/i.test(EN8.faqQ11), "FAQ Q11 covers the state rental car tax");
  ok(/PlatePass/i.test(EN8.faqA3) && /\$9\.99/.test(EN8.faqA3) && /Avis/i.test(EN8.faqA3) && /\$6\.95/.test(EN8.faqA3), "toll-pass FAQ carries the PlatePass $9.99 lower bound and Avis $6.95");
  ok(!/\$11\.99–\$33\.99/.test(EN8.faqA3), "old $11.99–$33.99 toll-pass range removed");
  ok(!/11\.99/.test(EN8.tip9 + " " + EN8.mTollV) && /\$9\.99–\$33\.99/.test(EN8.tip9) && /\$9\.99–\$33\.99/.test(EN8.mTollV), "tips and method table carry the PlatePass $9.99 lower bound");
  for (const a of [EN8.faqA1, EN8.faqA10]) {
    ok(/14 at LAS/.test(a) && /MIA and HNL/.test(a), "CFC cap wording names LAS 14 days and MIA/HNL");
  }
  ok(/14 at LAS/.test(EN8.faqA10) && /no cap/.test(EN8.faqA10), "CFC FAQ names LAS 14 days and MIA/HNL with no cap");
  ok(!/capped at 5–7 days/.test(EN8.faqA1 + " " + EN8.mCapNote), "old generic 5–7 day CFC cap wording removed");
  ok(/first 30 days/.test(EN8.faqA1) && /first 30 days/.test(EN8.faqA11) && /first 30 days/.test(EN8.mRentalTaxV), "FL $2/day carries the first-30-days cap");
  ok(/1939\.19/.test(EN8.faqA7) && /spouse/i.test(EN8.faqA7) && /coworker/i.test(EN8.faqA7) && /sibling/i.test(EN8.faqA7), "CA Civil Code 1939.19 exemption names spouse, child, sibling, parent or grandparent, employer or coworker");
  ok(/\$8\.00/.test(EN8.faqA11) && /HRS 251-2\(a\)/.test(EN8.faqA11) && !/\$7\.50/.test(EN8.faqA11), "HI $8.00/day surcharge in effect (HRS 251-2(a)) and the old $7.50 wording is gone");
  ok(/\$8\.00\/day rental surcharge \(HRS 251-2\(a\)\)/.test(EN8.mCapNote) && !/January 1, 2027/.test(EN8.mCapNote), "method cap note carries the HI $8.00/day surcharge without the old scheduled-increase note");
  ok(/not a quote/i.test(EN8.faqA8) && /not a quote/i.test(EN8.faqA9) && /not a quote/i.test(EN8.faqA10) && /not a quote/i.test(EN8.faqA11), "new FAQ answers keep the not-a-quote wording");
  ok(faqSec && faqSec.querySelectorAll("details.faq").length === 12, "static FAQ renders 12 entries (11 EN + 1 Korean-only)");

  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const appLd = JSON.parse(ld[0]);
  eq(appLd.dateModified, "2027-01-01", "WebApplication dateModified updated to 2027-01-01");
  const faqLd = JSON.parse(ld[1]);
  eq(faqLd.mainEntity.length, 11, "FAQPage JSON-LD carries 11 questions");
  ok(faqLd.mainEntity.some((q) => q.name === EN8.faqQ10 && /14 at LAS/.test(q.acceptedAnswer.text)), "FAQPage JSON-LD includes the CFC cap question with LAS 14-day cap");
  ok(faqLd.mainEntity.some((q) => q.name === EN8.faqQ11 && /Hawaii adds \$8\.00 per day \(HRS 251-2\(a\)\)/.test(q.acceptedAnswer.text)), "FAQPage JSON-LD includes the state tax question with the HI $8.00/day figure");

  const upd = rdoc.querySelector("footer .footer-updated");
  ok(!!upd && upd.getAttribute("data-i18n") === "updatedLabel" && upd.textContent.trim() === "Updated: 2027-01-01", "footer shows Updated: 2027-01-01", upd && upd.textContent);
  for (const l of ["en", "ko", "zh", "vi", "ja"]) {
    ok(typeof (boot().window.__RTC__.I18N[l].updatedLabel) === "string" && /2027-01-01/.test(boot().window.__RTC__.I18N[l].updatedLabel), `[${l}] updatedLabel carries 2027-01-01`);
    ok(/PlatePass|Avis/.test(boot().window.__RTC__.I18N[l].faqA3), `[${l}] toll-pass answer updated`);
    ok(/1939\.19/.test(boot().window.__RTC__.I18N[l].faqA7), `[${l}] additional-driver answer cites Civil Code 1939.19`);
    ok(/14|LAX/.test(boot().window.__RTC__.I18N[l].faqA10), `[${l}] CFC answer updated`);
  }
}

/* =========================================================
   2026-12-28 round 10: Korean hidden-fee FAQ, KakaoBot robots, apostille footer UTM
   ========================================================= */
section("14. 2026-12-28 round 10 Korean FAQ, KakaoBot, apostille footer UTM");
{
  const rawDom10 = new JSDOM(html, { url: "https://odongho132.github.io/rental-true-cost/" });
  const rdoc10 = rawDom10.window.document;
  const koItem = rdoc10.querySelector("#faq #faq-ko-hiddenfee");
  ok(koItem != null, "Korean hidden-fee FAQ item exists in the static FAQ");
  const KO_Q = "미국 렌터카 숨은 비용은 왜 이렇게 많이 붙나요?";
  const KO_A = "공항 픽업에는 공항 시설 사용료(concession recovery fee, 보통 임대료의 10~14.29%)와 고객 시설 요금(CFC, 하루 $0~$9)이 붙고, 여기에 판매세와 주 렌터카 세금이 더해집니다. 25세 미만 운전자 요금, 추가 운전자 요금, 보험(LDW·SLI), 톨패스 요금까지 더하면 최종 결제액이 일일 요금 표시보다 크게 늘 수 있습니다. 이 계산기는 예약 전에 공항 픽업과 시내 픽업 등 5가지 예약 경로의 총액을 같은 조건으로 비교해 보여 줍니다. 수치는 공개 요금표 기준의 비교용 추정치이며 실제 견적이 아니고, 절약을 보장하지 않습니다.";
  ok(koItem && koItem.querySelector("summary").textContent.trim() === KO_Q, "Korean FAQ question matches the manuscript verbatim");
  ok(koItem && koItem.querySelector("p").textContent.trim() === KO_A, "Korean FAQ answer matches the manuscript verbatim");
  ok(koItem && koItem.getAttribute("lang") === "ko" && koItem.hasAttribute("data-ko-only"), "Korean FAQ item is marked lang=ko data-ko-only");
  ok(/보장하지 않습니다/.test(koItem ? koItem.textContent : ""), "Korean FAQ keeps the no-guarantee wording");
  ok(!/보장(됩니다|드립니다|합니다)/.test(koItem ? koItem.textContent : ""), "Korean FAQ makes no guarantee claim");
  ok(html.indexOf('node.hidden = (lang !== "ko")') !== -1, "applyStaticTexts toggles data-ko-only items by language");
  ok(html.indexOf("details.faq:nth-child(12)") === -1, "no brittle nth-child reference added");
  const robots10 = fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
  ok(/User-agent:\s*KakaoBot\s*\nAllow: \//i.test(robots10), "robots.txt explicitly allows KakaoBot (consistent with checker and root)");
  const upd10 = rdoc10.querySelector("footer .footer-updated");
  ok(!!upd10 && upd10.textContent.trim() === "Updated: 2027-01-01", "footer shows Updated: 2027-01-01");
  ok(/<lastmod>2027-01-01<\/lastmod>/.test(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8")), "sitemap lastmod is 2027-01-01");
  ok(/Last updated 2027-01-01\./.test(fs.readFileSync(path.join(ROOT, "llms.txt"), "utf8")), "llms.txt Last updated is 2027-01-01");
  ok(/\$8\.00 per day \(HRS 251-2\(a\)\)/.test(rdoc10.querySelector("#faq details:nth-of-type(11)") ? rdoc10.querySelector("#faq details:nth-of-type(11)").textContent : html) && !/7\.50/.test(html), "Hawaii surcharge is $8.00/day and no $7.50 wording remains");
}

/* =========================================================
   2027-01-01 round 14: Hawaii rental surcharge $7.50 -> $8.00/day (HRS 251-2(a)) in effect
   ========================================================= */
section("15. 2027-01-01 round 14 Hawaii $8.00/day surcharge in effect");
{
  ok(!/7\.50|7,50/.test(html), "index.html no longer carries any $7.50 Hawaii wording");
  const llms14 = fs.readFileSync(path.join(ROOT, "llms.txt"), "utf8");
  ok(!/7\.50|7,50/.test(llms14), "llms.txt no longer carries any $7.50 Hawaii wording");
  ok(/Hawaii's \$8\.00\/day rental surcharge \(HRS 251-2\(a\), in effect from January 1, 2027\)/.test(llms14), "llms.txt states the $8.00/day surcharge in effect from 2027-01-01");
  const RTC14 = boot().window.__RTC__;
  const lines14 = RTC14.computeCore({ ...BASE, preset: "hnl" }).lines;
  close(lines14.find((l) => l.key === "bdRentalTax").amount, 40, "HNL preset charges $8.00/day × 5 days = $40");
  const d14 = new JSDOM(html, { url: "https://odongho132.github.io/rental-true-cost/" }).window.document;
  const src14 = Array.from(d14.querySelectorAll("a")).find((a) => /honesthawaii\.com/.test(a.getAttribute("href") || ""));
  ok(!!src14 && /\$8\.00\/day rental surcharge \(HRS 251-2\(a\)\)/.test(src14.textContent), "Hawaii source line shows the $8.00/day surcharge with HRS 251-2(a)");
  ok(!/until then|scheduled/i.test(d14.body.textContent.replace(/scheduled pickup|scheduled return/gi, "")), "no 'until then' / scheduled-increase wording left for Hawaii");
  for (const l of ["en", "ko", "zh", "vi", "ja"]) {
    const D = RTC14.I18N[l];
    ok(/\$8[.,]00/.test(D.mRentalTaxV) && /HI /.test(D.mRentalTaxV), `[${l}] mRentalTaxV shows HI $8.00/day`);
    ok(/\$8[.,]00/.test(D.faqA11) && /HRS 251-2\(a\)/.test(D.faqA11), `[${l}] faqA11 states $8.00/day with HRS 251-2(a)`);
    ok(/\$8[.,]00/.test(D.mCapNote) && /HRS 251-2\(a\)/.test(D.mCapNote), `[${l}] mCapNote states the $8.00/day surcharge with HRS 251-2(a)`);
    ok(/\$8[.,]00/.test(D.faqA1), `[${l}] faqA1 shows the Hawaii $8.00/day figure`);
    ok(!/7[.,]50/.test(D.mRentalTaxV + D.faqA11 + D.mCapNote + D.faqA1), `[${l}] Hawaii strings carry no $7.50 wording`);
  }
  ok(/"dateModified": "2027-01-01"/.test(html), "WebApplication dateModified is 2027-01-01");
  ok(/<lastmod>2027-01-01<\/lastmod>/.test(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8")), "sitemap lastmod is 2027-01-01");
  ok(/Last updated 2027-01-01\./.test(llms14), "llms.txt Last updated is 2027-01-01");
  ok(!/umami|data-website-id/i.test(html), "page includes no analytics script (no-tracking privacy notice stays accurate)");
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
