/* Finance Hub: pure functions. No page access here, so every one of these is unit tested (tests/core.test.js). */
(function (root) {
  "use strict";

  /** Whole cents to "1,234.56". null or undefined gives the missing mark. */
  function money(cents, opts) {
    if (cents === null || cents === undefined || Number.isNaN(cents)) return "not on file";
    var neg = cents < 0;
    var abs = Math.abs(Math.round(cents));
    var whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    var frac = (abs % 100).toString().padStart(2, "0");
    var out = whole + "." + frac;
    if (neg) out = "-" + out;
    else if (opts && opts.plus && abs > 0) out = "+" + out;
    return out;
  }

  /** Whole cents shown as whole dollars, "1,235". Halves round away from zero. Done on whole numbers, so no float drift. */
  function dollars(cents, opts) {
    if (cents === null || cents === undefined || Number.isNaN(cents)) return "not on file";
    var abs = Math.abs(Math.round(cents));
    var whole = Math.floor(abs / 100) + (abs % 100 >= 50 ? 1 : 0);
    var out = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (cents < 0 && whole > 0) out = "-" + out;
    else if (opts && opts.plus && whole > 0) out = "+" + out;
    return out;
  }

  /** An amount the way the display rule says: "whole_dollars" or "cents". */
  function show(cents, rule, opts) { return rule === "whole_dollars" ? dollars(cents, opts) : money(cents, opts); }

  /** A short amount for a chart axis: 0, 500, 2,000, 10K, 25K, 1.5M. Whole cents in. */
  function compact(cents) {
    var d = Math.abs(cents) / 100, sign = cents < 0 ? "-" : "";
    if (d < 10000) return sign + Math.round(d).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (d < 1000000) return sign + trimZero(d / 1000) + "K";
    return sign + trimZero(d / 1000000) + "M";
  }
  function trimZero(x) { var t = x.toFixed(1); return t.slice(-2) === ".0" ? t.slice(0, -2) : t; }

  /** Round axis values that cover min..max in about `count` steps and always include zero. Whole cents in and out. */
  function niceTicks(min, max, count) {
    min = Math.min(0, min); max = Math.max(0, max);
    if (min === max) { max = 100; }
    var raw = (max - min) / Math.max(1, count || 4);
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 2.5, 5, 10].map(function (m) { return m * pow; }).filter(function (x) { return x >= raw; })[0] || 10 * pow;
    if (step < 1000) step = [100, 200, 500, 1000].filter(function (x) { return x >= raw; })[0] || 1000;     // whole dollars on a small axis
    step = Math.round(step);
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
    for (var v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v));
    return out;
  }

  /** The labels for one axis, all in one style: in full when the axis stays under 10,000, in K when it reaches it, in M past a million. */
  function axisLabels(ticks) {
    var top = Math.max.apply(null, ticks.map(function (t) { return Math.abs(t); })) / 100;
    return ticks.map(function (t) {
      var d = Math.abs(t) / 100, sign = t < 0 ? "-" : "";
      if (t === 0) return "0";
      if (top >= 1000000) return sign + String(Number((d / 1000000).toFixed(2))) + "M";
      if (top >= 10000) return sign + String(Number((d / 1000).toFixed(1))) + "K";
      return sign + Math.round(d).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    });
  }

  /**
   * The payments in a list that did not come back: a minus is left out when the same category holds a plus of the same size
   * dated within `days` of it. Each plus cancels one payment only. With no `days`, any date counts.
   */
  function notReturned(lines, days) {
    var plus = {}, used = [];
    lines.forEach(function (t, i) { if (t.v > 0) { var k = (t.c || "") + "|" + t.v; (plus[k] = plus[k] || []).push(i); } });
    function apart(a, b) { var n = Math.abs(Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86400000)); return Number.isNaN(n) ? 0 : n; }
    var minus = lines.filter(function (t) { return t.v < 0; }).slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
    var gone = [];
    minus.forEach(function (t) {
      var list = plus[(t.c || "") + "|" + (-t.v)] || [], best = -1, bestGap = Infinity;
      list.forEach(function (i) {
        if (used[i]) return;
        var gap = apart(lines[i].d, t.d);
        if ((days === undefined || days === null || gap <= days) && gap < bestGap) { best = i; bestGap = gap; }
      });
      if (best !== -1) { used[best] = true; gone.push(t); }
    });
    return lines.filter(function (t) { return t.v < 0 && gone.indexOf(t) === -1; });
  }

  /** Running totals of the first `upto` values. */
  function cumulative(values, upto) {
    var out = [], run = 0, n = upto === undefined ? values.length : Math.min(upto, values.length);
    for (var i = 0; i < n; i++) { run += values[i]; out.push(run); }
    return out;
  }

  /**
   * Order for a column of a table. Each key is {n: number or null, s: text}. "big" puts the largest size first (so the
   * biggest spending, a large minus, comes first), "small" the smallest size first, "az" and "za" sort text.
   * Rows with no value go last either way. Returns a new array of the same items.
   */
  function sortBy(items, keyFn, mode) {
    var tagged = items.map(function (item, i) { return { item: item, key: keyFn(item), i: i }; });
    tagged.sort(function (a, b) {
      var an = a.key.n, bn = b.key.n, r;
      if (mode === "big" || mode === "small" || mode === "low" || mode === "high") {
        if (an === null && bn === null) r = 0;
        else if (an === null) return 1;
        else if (bn === null) return -1;
        else if (mode === "low" || mode === "high") r = mode === "low" ? an - bn : bn - an;      // by the number itself, sign and all
        else r = mode === "big" ? Math.abs(bn) - Math.abs(an) : Math.abs(an) - Math.abs(bn);
      } else {
        var as = String(a.key.s === null || a.key.s === undefined ? "" : a.key.s).trim(), bs = String(b.key.s === null || b.key.s === undefined ? "" : b.key.s).trim();
        if (!as && !bs) r = 0;
        else if (!as) return 1;
        else if (!bs) return -1;
        else { r = as.localeCompare(bs, undefined, { numeric: true, sensitivity: "base" }); if (mode === "za") r = -r; }
      }
      return r || a.i - b.i;
    });
    return tagged.map(function (t) { return t.item; });
  }

  /** Each value with its sign turned, so spending (a minus) can be drawn as a height. */
  function flip(values) { return values.map(function (v) { return v ? -v : 0; }); }

  /** Where a year's goal stands at the end of each of `n` even periods: goal/n, 2 goal/n, up to the goal itself. Whole cents. */
  function paceLine(goalCents, n) {
    var out = [];
    for (var i = 1; i <= n; i++) out.push(roundCents(goalCents * i / n));
    return out;
  }

  /** This time against last time. dir is "up", "down" or "same"; null when there is no last time. */
  function change(now, before) {
    if (before === undefined || before === null || now === undefined || now === null) return null;
    var diff = now - before;
    return { diff: diff, dir: diff > 0 ? "up" : diff < 0 ? "down" : "same" };
  }

  /** Text someone typed to whole cents. Returns null when it is not a number. Accepts $, commas, spaces and (1,234.56). */
  function parseMoney(text) {
    if (text === null || text === undefined) return null;
    var s = String(text).trim();
    if (!s) return null;
    var neg = false, paren = false;
    if (/^\(.*\)$/.test(s)) { neg = true; paren = true; s = s.slice(1, -1); }
    s = s.replace(/[$\s]/g, "");
    if (s.charAt(0) === "-") { if (paren) return null; neg = true; s = s.slice(1); } else if (s.charAt(0) === "+") { if (paren) return null; s = s.slice(1); }
    if (s.indexOf(",") !== -1) {                             // commas only as thousands marks: 1,234 or 12,345,678.90
      if (!/^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(s)) return null;
      s = s.replace(/,/g, "");
    }
    if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
    var parts = s.split(".");
    var cents = parseInt(parts[0] || "0", 10) * 100 + parseInt(((parts[1] || "") + "00").slice(0, 2), 10);
    return neg ? -cents : cents;
  }

  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  /** Share of the year that has passed by the given ISO date, counted in days. 0 before the year, 1 after it. */
  function yearFraction(throughIso, year) {
    if (!throughIso) return 0;
    var y = parseInt(throughIso.slice(0, 4), 10);
    if (y < year) return 0;
    if (y > year) return 1;
    var start = Date.UTC(year, 0, 1);
    var d = Date.UTC(year, parseInt(throughIso.slice(5, 7), 10) - 1, parseInt(throughIso.slice(8, 10), 10));
    var day = Math.round((d - start) / 86400000) + 1;
    return day / (isLeap(year) ? 366 : 365);
  }

  /** Round to a whole cent, halves away from zero, so a plus and a minus of the same size round the same way. */
  function roundCents(x) { var r = Math.round(Math.abs(x) + 1e-7); return x < 0 ? -r : r; }

  /**
   * Goal against actual. Every line uses "higher is better" because spending is negative.
   * status: "no goal", "no data", "ahead", "on pace" or "behind".
   */
  function pace(goalCents, actualCents, fraction, flag) {
    if (goalCents === null || goalCents === undefined) return { status: "no goal", expected: null, diff: null, projected: null };
    if (!fraction || fraction <= 0) return { status: "no data", expected: null, diff: null, projected: null };
    var expected = roundCents(goalCents * fraction);
    var diff = actualCents - expected;
    var projected = roundCents(actualCents / fraction);
    var status = "on pace";
    if (diff < 0) {
      var overPercent = Math.abs(diff) > Math.abs(expected) * (flag.behind_by_percent / 100);
      var overAmount = Math.abs(diff) > flag.behind_by_amount_cents;
      if (overPercent && overAmount) status = "behind";
    } else if (diff > 0) {
      status = "ahead";
    }
    return { status: status, expected: expected, diff: diff, projected: projected };
  }

  /** Check a typed goal. Returns {ok, cents, problem, warning}. usualSign is "minus" for lines that are spending. say turns cents into the text shown, cents form when left out. */
  function checkGoal(text, defaultCents, limits, usualSign, say) {
    say = say || money;
    if (String(text === null || text === undefined ? "" : text).trim() === "") return { ok: true, cents: null };
    var cents = parseMoney(text);
    if (cents === null) return { ok: false, problem: "That is not a number. Use digits, like 24,000 or -5,500.50." };
    if (Math.abs(cents) > limits.max_abs_cents) return { ok: false, problem: "That is larger than " + say(limits.max_abs_cents) + ". Check for extra digits." };
    var out = { ok: true, cents: cents };
    // a budget typed the natural way, 8000, is spending: it is saved as a minus unless a sign was typed
    if (usualSign === "minus" && cents > 0 && !/^[\s$]*[+(\-]/.test(String(text))) {
      out.cents = cents = -cents;
      out.note = "Saved as " + say(cents) + ", because spending is a minus. Type +" + say(-cents) + " if you mean money coming in.";
    }
    if (defaultCents !== null && defaultCents !== undefined && defaultCents !== 0) {
      if ((cents < 0) !== (defaultCents < 0) && cents !== 0) {
        out.warning = "Last year's number was " + say(defaultCents) + ". This one has the opposite sign." + (usualSign === "minus" ? " Spending is entered as a minus." : "");
      } else if (Math.abs(cents - defaultCents) > Math.abs(defaultCents) * (limits.warn_if_changes_default_by_percent / 100)) {
        out.warning = "This is more than " + limits.warn_if_changes_default_by_percent + " percent away from last year's " + say(defaultCents) + ".";
      }
    } else if (usualSign === "minus" && cents > 0) {
      out.warning = "Spending is entered as a minus. " + say(cents) + " as a plus means money coming in on this line.";
    }
    return out;
  }

  var STORE_SCHEMA = 1;

  /**
   * Read whatever is in storage or in a goals file into a safe shape. Never throws: bad data gives an empty store plus a note.
   * maxAbsCents drops any goal larger than the limit for typed numbers. unreadable is true when the text was not a store at all.
   */
  function readStore(text, maxAbsCents) {
    var empty = { schema: STORE_SCHEMA, goals: {}, notes: [], note: "", unreadable: false, count: 0, dropped: 0 };
    if (!text) return empty;
    var raw;
    try { raw = JSON.parse(text); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { empty.note = "Saved goals could not be read and were set aside."; empty.unreadable = true; return empty; }
    var out = { schema: STORE_SCHEMA, goals: {}, notes: [], note: "", unreadable: false, count: 0, dropped: 0 };
    var goals = raw.goals && typeof raw.goals === "object" && !Array.isArray(raw.goals) ? raw.goals : {};
    Object.keys(goals).forEach(function (year) {
      if (!/^\d{4}$/.test(year) || !goals[year] || typeof goals[year] !== "object") return;
      var clean = {};
      Object.keys(goals[year]).forEach(function (k) {
        var v = goals[year][k];
        if (v === null) { clean[k] = null; out.count += 1; }   // cleared on purpose
        else if (typeof v === "number" && Number.isFinite(v) && !(maxAbsCents && Math.abs(v) > maxAbsCents)) { clean[k] = roundCents(v); out.count += 1; }
        else out.dropped += 1;
      });
      if (Object.keys(clean).length) out.goals[year] = clean;
    });
    if (out.dropped) out.note = out.dropped + (out.dropped === 1 ? " saved goal was" : " saved goals were") + " not a usable number and " + (out.dropped === 1 ? "was" : "were") + " left out.";
    if (Array.isArray(raw.notes)) {
      out.notes = raw.notes.filter(function (n) { return n && typeof n.text === "string" && n.text.trim(); })
        .map(function (n) { return { text: n.text, at: typeof n.at === "string" ? n.at : "", tab: typeof n.tab === "string" ? n.tab : "" }; });
    }
    return out;
  }

  /**
   * Bring a goals file into the store. Years in the file replace the same years in the store, other years stay,
   * and notes not already there are added. Returns a new {goals, notes}.
   */
  function mergeStore(store, incoming) {
    var goals = JSON.parse(JSON.stringify(store.goals)), notes = store.notes.slice();
    Object.keys(incoming.goals).forEach(function (year) { goals[year] = incoming.goals[year]; });
    incoming.notes.forEach(function (n) {
      if (!notes.some(function (m) { return m.text === n.text && m.at === n.at; })) notes.push(n);
    });
    return { goals: goals, notes: notes };
  }

  /** The goal in force for a line: what was typed, else the starting value from the year before, else none. */
  function goalFor(store, year, key, defaults) {
    var saved = store.goals[year];
    if (saved && Object.prototype.hasOwnProperty.call(saved, key)) return { cents: saved[key], source: saved[key] === null ? "cleared" : "typed" };
    if (defaults && Object.prototype.hasOwnProperty.call(defaults, key)) return { cents: defaults[key], source: "last year" };
    return { cents: null, source: "none" };
  }

  /** Group lines and total them. keyFn gives the group name. Sorted by size, largest first. */
  function groupLines(lines, keyFn) {
    var map = new Map();
    lines.forEach(function (t) {
      var k = keyFn(t);
      var g = map.get(k);
      if (!g) { g = { key: k, total: 0, count: 0 }; map.set(k, g); }
      g.total += t.v; g.count += 1;
    });
    return Array.from(map.values()).sort(function (a, b) { return Math.abs(b.total) - Math.abs(a.total) || String(a.key).localeCompare(String(b.key)); });
  }

  function sumLines(lines) { return lines.reduce(function (s, t) { return s + t.v; }, 0); }

  /** Days between the last bank line and today. */
  function ageDays(lastIso, todayIso) {
    if (!lastIso || !todayIso) return null;
    var a = Date.UTC(+lastIso.slice(0, 4), +lastIso.slice(5, 7) - 1, +lastIso.slice(8, 10));
    var b = Date.UTC(+todayIso.slice(0, 4), +todayIso.slice(5, 7) - 1, +todayIso.slice(8, 10));
    return Math.round((b - a) / 86400000);
  }

  /** Every entry whose term or text holds all the words typed. */
  function search(entries, query) {
    var words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return entries.slice();
    return entries.filter(function (e) {
      var hay = (e.term + " " + e.text).toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) !== -1; });
    });
  }

  function usDate(iso) {
    if (!iso) return "";
    return parseInt(iso.slice(5, 7), 10) + "/" + parseInt(iso.slice(8, 10), 10) + "/" + iso.slice(0, 4);
  }

  function percent(fraction, digits) {
    if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return "not on file";
    return (fraction * 100).toFixed(digits === undefined ? 1 : digits) + "%";
  }

  /** Why the published page could not get its numbers, in plain words. status: the HTTP status, 0 when GitHub could not be reached. */
  function sourceProblem(status, repo) {
    if (status === 0) return "GitHub could not be reached. Check the internet connection and try again.";
    if (status === 401) return "GitHub did not accept the access key. It may have expired or been deleted. Paste a new one.";
    if (status === 403) return "GitHub refused the access key for " + repo + ". Check that the key has Contents set to Read-only on that repo, or wait a few minutes if GitHub is limiting requests.";
    if (status === 404) return "The access key cannot see " + repo + ", or no numbers have been published there yet. Check that the key covers that repo.";
    return "GitHub answered with an error (" + status + "). Try again in a few minutes.";
  }

  /** Why a loaded data file cannot be shown, or an empty string when it can. */
  function dataProblem(data, schema) {
    if (!data || typeof data !== "object" || !data.meta || !data.years) return "The published numbers could not be read. Tell Claude so they are published again.";
    if (data.schema !== schema) return "The published numbers were made for a different version of the app (data layout " + data.schema + ", app expects " + schema + ").";
    return "";
  }

  /** The bank comparison in one line. off: accounts that never matched the latest pull. moved: accounts that matched it and have
   *  moved since, with the lines that came in (since) and earlier lines changed or removed (changed). missing: accounts the pull leaves out. */
  function bankSummary(accounts) {
    var out = { off: 0, matched: 0, moved: 0, since: 0, compared: 0, missing: 0 };
    (accounts || []).forEach(function (s) {
      var has = s.pull !== null && s.pull !== undefined;
      if (has) out.compared += 1; else out.missing += 1;        // not in the pull, whether left out of this one or never part of any
      var state = s.matched || (has ? (s.diff ? "never" : "now") : null);     // data made before 1.2.0 does not say, so the difference decides
      if (state === "never" || state === "changed") out.off += 1;        // changed: it matched, then a line the bank had confirmed was changed or removed
      if (state === "now" || state === "earlier") out.matched += 1;
      if (state === "earlier") { out.moved += 1; out.since += s.since || 0; }
    });
    return out;
  }

  /** The bank lines behind one line of the walk between two views: in any measure it adds, and in none it leaves out. */
  function walkLines(lines, step) {
    return lines.filter(function (t) {
      return step.add.some(function (k) { return t.k.indexOf(k) !== -1; }) && !(step.less || []).some(function (k) { return t.k.indexOf(k) !== -1; });
    });
  }
  /** Whole cents as the whole dollars shown on screen, as a number. Halves round away from zero, like dollars(). */
  function wholeDollars(cents) {
    var abs = Math.abs(Math.round(cents)), whole = Math.floor(abs / 100) + (abs % 100 >= 50 ? 1 : 0);
    return cents < 0 ? -whole : whole;
  }
  /** The walk in cents: whether its lines lead from the start to the end exactly, and whether the whole dollars on screen
   *  also add up by themselves (they can be a dollar apart while the cents are exact). */
  function walkSums(walk) {
    var cents = walk.start, shown = wholeDollars(walk.start);
    walk.lines.forEach(function (l) { cents += l.total; shown += wholeDollars(l.total); });
    return { exact: cents === walk.end, roundsClean: shown === wholeDollars(walk.end), gap: walk.end - cents };
  }

  var api = { walkLines: walkLines, wholeDollars: wholeDollars, walkSums: walkSums, money: money, parseMoney: parseMoney, yearFraction: yearFraction, pace: pace, checkGoal: checkGoal, readStore: readStore, goalFor: goalFor, dollars: dollars, show: show, compact: compact, niceTicks: niceTicks, cumulative: cumulative, sortBy: sortBy, flip: flip, paceLine: paceLine, change: change, axisLabels: axisLabels, notReturned: notReturned, mergeStore: mergeStore, roundCents: roundCents, sourceProblem: sourceProblem, dataProblem: dataProblem, bankSummary: bankSummary,
    groupLines: groupLines, sumLines: sumLines, ageDays: ageDays, search: search, usDate: usDate, percent: percent, STORE_SCHEMA: STORE_SCHEMA };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HubCore = api;
})(typeof window !== "undefined" ? window : globalThis);
