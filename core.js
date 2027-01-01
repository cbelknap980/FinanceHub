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


  // ---------------------------------------------------------------- recommendations
  /** Dollars a year an item stands for: a monthly amount counts as 12 months. */
  function recYearly(item) { return (item.amount || 0) * (item.kind === "month" ? 12 : 1); }
  /** True when an amount moved by more than both "changed a lot" floors. */
  function recChanged(thenYearly, nowYearly, floors) {
    var d = Math.abs((nowYearly || 0) - (thenYearly || 0));
    return d >= floors.changed_year && d >= floors.changed_pct * Math.max(Math.abs(thenYearly || 0), 1);
  }
  /**
   * Where an item stands given the choice saved for it. A choice holds {state, on, amount, kind, event}.
   * A new event (the room empties again, a new late fee) reopens something marked Doing it or Done and says it was handled before.
   * Not interested hides an item until its amount passes the floors, or a new event starts that is worth the dollar floor.
   */
  function recState(item, choice, floors) {
    if (!choice || !choice.state || choice.state === "open") return { state: "open", back: null, again: null };
    var now = recYearly(item), then = (choice.amount || 0) * (choice.kind === "month" ? 12 : 1);
    // fees are dated one by one: new means one that posted after the choice and was not given back
    var rows = item.charges || item.posted;
    var newEvent = rows ? rows.some(function (r) { return r[0] > (choice.event || ""); })
      // rents: one that moved leaves the list, which is what a raise is for. Only a rent that joined it is new
      : item.rooms && choice.rooms ? item.rooms.some(function (r) { return r[2] > rentsLike(choice.rooms, r); }) : (choice.event || "") !== (item.event || "") && (item.event || "") !== "";
    // an item that adds up a year (late fees) carries what posted by month: only what came after the choice says if it is worth asking again
    var since = item.posted ? item.posted.reduce(function (t, r) { return t + (r[0] > (choice.event || "") ? r[1] : 0); }, 0) : null;
    if (newEvent && (choice.state !== "no" || (since === null ? now : since) >= floors.changed_year)) {
      var again = { state: choice.state, on: choice.at ? choice.at.slice(0, 10) : choice.on };
      if (since !== null && choice.state === "no") again.worth = since;
      return { state: "open", back: null, again: again };
    }
    if (choice.state === "no" && now > then && recChanged(then, now, floors)) return { state: "open", back: { then: choice.amount || 0, now: item.amount || 0 }, again: null };
    return { state: choice.state, back: null, again: null };
  }
  /** How many rents of the same amount at the same rental a list of [rental, amount, count] holds. */
  function rentsLike(rooms, r) { return rooms.reduce(function (t, x) { return t + (x[0] === r[0] && x[1] === r[1] ? x[2] : 0); }, 0); }
  /**
   * An item made of dated charges (fees to ask back) that was handled before: only the charges dated after the ones it was marked
   * for, or than the last ones asked for before the item was marked again. Returns the item itself when there is nothing to leave out. item.charges runs in the order of its lines and of its math.
   */
  function recSince(item, choice) {
    if (!item.charges || !choice) return item;
    var last = (choice.earlier || []).slice(-1)[0], from = (choice.state === "done" || choice.state === "no") && choice.event !== item.event ? choice.event : last && last.event;
    if (!from) return item;
    var left = item.charges.map(function (c, i) { return c[0] > from ? i : -1; }).filter(function (i) { return i >= 0; });
    if (!left.length || left.length === item.charges.length) return item;
    var v = {}, pick = function (list) { return left.map(function (i) { return list[i]; }); }, sum = 0;
    Object.keys(item).forEach(function (k) { v[k] = item[k]; });
    left.forEach(function (i) { sum += item.charges[i][1]; });
    v.charges = pick(item.charges); v.items = pick(item.items); v.amount = sum; v.left = left.length;
    v.math = pick(item.math).concat([Object.assign({}, item.math[item.math.length - 1], { v: sum })]);
    return v;
  }
  /** Fill the item's wording and its ranking line again for an amount that counts only what is still open. */
  function reword(v, open, rules, fmt) {
    var vals = { n: String(open), s: open === 1 ? "" : "s", worth: fmt(v.amount) };
    if (v.tpl) ["do", "why", "next"].forEach(function (k) { if (v.tpl[k]) v[k] = v.tpl[k].replace(/\{(\w+)\}/g, function (m, key) { return vals[key] === undefined ? m : vals[key]; }); });
    if (v.score && rules.text && rules.text.rank_why) {
      var N = rules.names, w = { amount: fmt(v.amount), kind: N.kinds[v.kind], counted: N.counted[v.label], label: N.labels[v.label] };
      v.rank_why = rules.text.rank_why.replace(/\{(\w+)\}/g, function (m, key) { return w[key] === undefined ? m : w[key]; });
    }
  }
  /** An item with a list inside (repeat charges) is worth only the parts still open or being done. */
  function recOpenAmount(item, choices, floors) {
    if (!item.parts || !item.parts.length) return item.amount;
    return item.parts.reduce(function (s, p) {
      var st = recState({ amount: p.amount, kind: "year", event: p.event }, choices[p.id], floors).state;
      return s + (st === "open" ? p.amount : 0);
    }, 0);
  }
  /**
   * The list as the page shows it once the saved choices are laid over it: one amount, one score and one wording per item, used by
   * the tab, by the top of Overview and by the order. An item with a list inside counts only the parts still open,
   * says how many those are, and is no longer open once none is left. Returns {items, state}; state holds every item and part.
   */
  function recView(items, choices, rules, fmt) {
    var state = {}, out = items.map(function (it) {
      if (!it.parts || !it.parts.length) {
        var r = recSince(it, choices[it.id]);
        state[it.id] = recState(r, choices[it.id], rules.floors);
        if (r === it || state[it.id].state === "no") return it;
        r.score = it.ranked && !it.stale ? Math.round(recYearly(r) * rules.weights[it.label]) : 0;
        reword(r, r.left, rules, fmt);
        return r;
      }
      var open = 0, live = 0;
      it.parts.forEach(function (p) {
        var s = state[p.id] = recState({ amount: p.amount, kind: "year", event: p.event }, choices[p.id], rules.floors);
        if (s.state === "open") { open += 1; live += p.amount; }
      });
      state[it.id] = { state: open ? "open" : "parts", back: null, again: null };
      var v = {}; Object.keys(it).forEach(function (k) { v[k] = it[k]; });
      v.amount = live; v.open_parts = open;
      v.score = it.ranked && !it.stale ? Math.round(live * rules.weights[it.label]) : 0;
      if (it.tpl && open !== it.parts.length) {
        reword(v, open, rules, fmt);
        var asks = it.parts.filter(function (p) { return p.steady === false && state[p.id].state === "open"; }).map(function (p) { return p.about; });
        if (it.needs && it.tpl.needs) v.needs = asks.length ? it.tpl.needs.replace("{services}", asks.join(", ")) : "";
      }
      return v;
    });
    var best = {};
    out.forEach(function (it) { best[it.slot] = Math.max(best[it.slot] || 0, it.score || 0); });
    out = out.map(function (it, i) { return [it, i]; }).sort(function (a, b) {
      var x = a[0], y = b[0];
      return (best[y.slot] - best[x.slot]) || (x.slot < y.slot ? -1 : x.slot > y.slot ? 1 : 0) || ((y.heading ? 1 : 0) - (x.heading ? 1 : 0)) || ((y.score || 0) - (x.score || 0)) || (a[1] - b[1]);
    }).map(function (r) { return r[0]; });
    return { items: out, state: state };
  }
  /** The first n open, ranked items, at most one per rental or bill, never a heading, a folded or an out-of-date one. */
  function recTop(items, states, n) {
    var seen = {}, out = [];
    items.slice().sort(function (a, b) { return b.score - a.score; }).forEach(function (it) {
      if (out.length >= n || it.heading || it.under || it.stale || !it.ranked || !it.score || it.kind === "once") return;
      if ((states[it.id] || "open") !== "open" || seen[it.slot]) return;
      seen[it.slot] = true; out.push(it);
    });
    return out;
  }
  function addDays(iso, days) { var d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + Math.round(days)); return d.toISOString().slice(0, 10); }
  function daysApart(a, b) { return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000); }
  /** The same day k months on, or that month's last day when it has no such day. */
  function addMonths(iso, k) {
    var y = parseInt(iso.slice(0, 4), 10), m = parseInt(iso.slice(5, 7), 10) - 1 + k, day = parseInt(iso.slice(8, 10), 10);
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10);
  }
  /**
   * The rows of a follow-up that a choice counts. A third value in a row is the account it is for: only the ones the choice was
   * made for count.
   */
  function scoped(f, m) {
    return (f.series || []).filter(function (r) { return !m.accounts || !m.accounts.length || !r[2] || m.accounts.indexOf(r[2]) >= 0; });
  }
  function seriesBefore(follow, on) {
    var month = on.slice(0, 7);
    return ((follow && follow.series) || []).filter(function (r) { return r[0] <= (r[0].length === 7 ? month : on); });
  }
  /**
   * What an item stood at when it was marked: saved with the choice, so the line that says what it really saved still has its
   * starting point after the lines from back then have left the data. {d, v} or null.
   */
  function recBase(follow, on, accounts) {
    var f = follow || {}, b = seriesBefore({ series: scoped(f, { accounts: accounts }) }, on);
    if (!b.length || f.type === "spend" || f.type === "refund" || f.type === "none") return null;
    if (f.type === "raise") return { d: b[b.length - 1][0], v: 0 };      // the rents themselves are saved with the choice
    if (f.type === "fees") return { d: b[b.length - 1][0], v: roundCents(b.reduce(function (t, r) { return t + r[1]; }, 0) / b.length) };
    return { d: b[b.length - 1][0], v: b[b.length - 1][1] };
  }
  /** The date the bank has confirmed the lines behind a follow-up to: the slowest of the accounts a choice was made for, where it names them. */
  function recReach(follow, accounts) {
    var f = follow || {}, dates = (accounts || []).map(function (a) { return (f.reach || {})[a]; }).filter(Boolean).sort();
    return dates[0] || f.through;
  }
  /** The accounts an item stands on, kept with a choice on fees to ask back: a later fee on another card does not change what was asked. */
  function recAccounts(item) {
    var out = (item.scope || []).slice();
    if (item.charges) (item.items || []).forEach(function (l) { if (l.a && out.indexOf(l.a) < 0) out.push(l.a); });
    return out.sort();
  }
  /**
   * The choices an item was marked Done with before it was marked again, oldest first, each counted through the day of the next one.
   * Without them the line that says what an earlier Done really saved would go away when the item comes back.
   */
  function recEarlier(old, reopened, on) {
    var list = ((old || {}).earlier || []).slice();
    if (old && old.state === "done" && reopened) {
      var was = {}; Object.keys(old).forEach(function (k) { if (k !== "earlier") was[k] = old[k]; });
      was.until = on; list.push(was);
    }
    return list.slice(-6);
  }
  /**
   * What a raise brought in. Quicken names no room, so a month at a rental counts only when the lines leave no doubt: as many rents
   * posted as in the month it was marked, every other room still pays the same and none of them the same rent as one of these, and each new amount is near an old one and also
   * posted in the month before or after, in a month that passes the same test. The difference in rent is then the rents the item was
   * about. A rental that did not have a rent for every room in the month it was marked gives nothing to measure against and is not
   * counted at all. Any other month is left out: a room that fills or empties, a rent that is late or in parts, another room that changed.
   * Returns {n: months since, gain, moved: did a rent change, out: [{where, months, then, now, short}] for what was left out}.
   */
  function raised(f, rooms, marked, from, until) {
    var props = {}, months = {}, lines = {}, out = { n: 0, gain: 0, moved: false, counted: 0, out: [] };
    rooms.forEach(function (r) { props[r[0]] = 1; });
    f.series.forEach(function (r) {
      if (!props[r[2]]) return;
      if (r[1] === 0) months[r[0]] = (months[r[0]] || 0) + 1;            // the row of 0 that opens each month
      else (lines[r[0] + "|" + r[2]] = lines[r[0] + "|" + r[2]] || []).push(r[1]);
    });
    var names = Object.keys(props).sort(), list = Object.keys(months).filter(function (m) { return m > from && (!until || m <= until) && months[m] === names.length; }).sort();
    function up(a, b) { return a - b; }
    function count(l, v) { return l.filter(function (x) { return x === v; }).length; }
    function at(m, p) { return (lines[m + "|" + p] || []).slice().sort(up); }
    out.n = list.length;
    names.forEach(function (p) {
      var base = at(marked, p), mine = [], others = base.slice(), whole = true;
      rooms.forEach(function (r) { if (r[0] === p) for (var i = 0; i < r[2]; i += 1) mine.push(r[1]); });
      mine.sort(up).forEach(function (v) { var i = others.indexOf(v); if (i >= 0) others.splice(i, 1); else whole = false; });
      if (f.rooms && f.rooms[p] && base.length !== f.rooms[p]) whole = false;
      var twin = others.some(function (v) { return mine.indexOf(v) >= 0; });      // another room at the same rent: no telling which one changed
      // the rents of the item in that month, or null when the lines leave a doubt
      var seen = list.map(function (m) {
        var left = at(m, p), fits = whole && left.length === base.length;
        others.forEach(function (v) { var i = left.indexOf(v); if (i >= 0) left.splice(i, 1); else fits = false; });
        return fits && left.every(function (v, i) { return Math.min(v, mine[i]) >= (f.near || 0) * Math.max(v, mine[i]); }) ? left : null;
      });
      var skipped = 0;
      seen.forEach(function (now, i) {
        var twice = now && now.every(function (v) {
          if (count(now, v) <= count(mine, v)) return true;
          return !twin && [seen[i - 1], seen[i + 1]].some(function (x) { return x && count(x, v) >= count(now, v); });
        });
        if (!twice) { skipped += 1; return; }
        out.counted += 1;
        now.forEach(function (v, k) { out.gain += v - mine[k]; if (v !== mine[k]) out.moved = true; });
      });
      if (skipped) out.out.push({ where: p, months: skipped, then: base, now: at(list[list.length - 1], p), short: !whole });
    });
    return out;
  }
  /** No charge since: still to come, or past the day it was expected on. */
  function waiting(due, through) {
    return due < through ? { key: "charge_late", vals: { date: due, through: through } } : { key: "charge_wait", vals: { date: due } };
  }
  /**
   * What the lines show since an item was marked Done. Returns {key, vals}: key names a sentence in the rules, vals fills it.
   * on is the date the bank lines reached when it was marked. The series speaks only up to follow.through, the date the bank has
   * confirmed that account to (through is used when the series carries none). base is recBase saved at the time. Amounts stay in cents.
   * mark is the choice itself: a refund counts on the accounts it was made for and not when it gave back a later charge, and nothing
   * counts after mark.until, the date the item was marked again.
   */
  function recFollow(follow, on, through, base, mark) {
    var f = follow || { type: "none" }, month = on.slice(0, 7), grace = f.grace || 0, m = mark || {};
    if (f.type === "raise") {
      if (!m.rooms || !m.rooms.length) return { key: "none", vals: {} };
      var R = raised(f, m.rooms, base ? base.d : month, month, m.until ? m.until.slice(0, 7) : "");
      if (!R.n) return { key: "month_wait", vals: {} };
      var rv = { n: R.n, out: R.out };
      if (R.moved) return { key: "raise", vals: Object.assign({ total: Math.abs(R.gain), dir: R.gain >= 0 ? "up" : "down" }, rv) };
      return { key: R.counted ? "raise_none" : "raise_lost", vals: rv };
    }
    var s = scoped(f, m).filter(function (r) {
      if (m.until && r[0] > (r[0].length === 7 ? m.until.slice(0, 7) : m.until)) return false;
      return f.type !== "refund" || !(m.event && r[3] && r[3] > m.event);
    });
    through = recReach(f, m.accounts) || through;
    if (m.until && m.until < through) through = m.until;
    function total(rows) { return rows.reduce(function (t, r) { return t + r[1]; }, 0); }
    var a = s.filter(function (r) { return r[0] > (r[0].length === 7 ? month : on); }), b = seriesBefore({ series: s }, on);
    var last = b.length ? b[b.length - 1] : base && typeof base.v === "number" ? [base.d, base.v] : null;
    if (f.type === "charge") {
      if (!last) return { key: "none", vals: {} };
      if (!a.length) {
        var due = addDays(s.length ? s[s.length - 1][0] : last[0], f.gap || 30);
        return daysApart(due, through) > (f.gap || 30) + grace ? { key: "charge_stopped", vals: {} } : waiting(due, through);
      }
      var now = a[a.length - 1][1], saved = a.reduce(function (t, r) { return t + (last[1] - r[1]); }, 0);
      if (now === last[1] && saved === 0) return { key: "charge_same", vals: { now: now } };
      // one price since: say it once. More than one, as when the first bill after a call is still at the old price: say how many at each.
      var at = [];
      a.forEach(function (r) { var g = at.filter(function (x) { return x[1] === r[1]; })[0]; if (g) g[0] += 1; else at.push([1, r[1]]); });
      if (at.length === 1) return { key: "charge", vals: { then: last[1], now: now, diff: Math.abs(last[1] - now), dir: last[1] >= now ? "saved" : "more", n: a.length, total: Math.abs(saved) } };
      var prices = at.map(function (x) { return x[1]; }), vals = { then: last[1], now: now, n: a.length, total: Math.abs(saved), dir: saved >= 0 ? "saved" : "more" };
      if (at.length <= 3) { vals.list = at; return { key: "charge_mixed", vals: vals }; }
      vals.low = Math.min.apply(null, prices); vals.high = Math.max.apply(null, prices);
      return { key: "charge_range", vals: vals };
    }
    if (f.type === "month") {
      if (!last || !a.length) return { key: "month_wait", vals: {} };
      var sum = total(a), diff = sum - a.length * last[1];
      return { key: "month", vals: { label: f.label || "It", then: last[1], total: sum, n: a.length, diff: Math.abs(diff), dir: diff >= 0 ? "up" : "down" } };
    }
    if (f.type === "fees") {
      if (a.length < (f.after || 3)) return { key: "fees_wait", vals: {} };
      return { key: "fees", vals: { total: total(a), n: a.length, then: b.length ? roundCents(total(b) / b.length) : base && typeof base.v === "number" ? base.v : 0 } };
    }
    if (f.type === "refund") { return a.length ? { key: "refund", vals: { total: total(a) } } : { key: "refund_none", vals: {} }; }
    if (f.type === "missed") {
      if (!last) return { key: "none", vals: {} };
      // A charge is due on the same day each month. It counts as missed only once the bank lines reach past that day plus the grace.
      var due = 0;
      while (addDays(addMonths(last[0], due + 1), grace) <= through) due += 1;
      var missed = Math.max(0, due - a.length);
      if (missed) return { key: "missed", vals: { n: missed, total: missed * last[1] } };
      // it goes on at a lower price, or one of the parts it was billed in stopped: what it cost when it was marked is the measure
      var was = base && typeof base.v === "number" ? base.v : last[1], less = a.reduce(function (t, r) { return t + was - r[1]; }, 0);
      if (a.length && less > 0 && a[a.length - 1][1] < was * (1 - (f.level || 0))) return { key: "missed_less", vals: { then: was, now: a[a.length - 1][1], n: a.length, total: less } };
      if (a.length) return { key: "missed_none", vals: { n: a.length } };
      return waiting(addMonths(last[0], 1), through);
    }
    if (f.type === "spend") {
      var by = {}; s.forEach(function (r) { by[r[0]] = r[1]; });
      var prior = a.map(function (r) { return by[(parseInt(r[0].slice(0, 4), 10) - 1) + r[0].slice(4)]; });
      if (!a.length || prior.some(function (v) { return v === undefined; })) return { key: "spend_wait", vals: {} };
      return { key: "spend", vals: { total: total(a), n: a.length, then: prior.reduce(function (t, v) { return t + v; }, 0) } };
    }
    return { key: "none", vals: { why: f.why || "" } };
  }
  /**
   * Saved choices: a store of its own, so a window still open on an older version cannot wipe it.
   * A choice taken back is kept as state "open" with its time, so an older goals file cannot bring it back.
   */
  function readChoices(text) {
    var out = {};
    try {
      var raw = JSON.parse(text || "{}"), c = raw && raw.choices;
      var read = function (v, later) {
        if (v && (later ? v.state === "done" && /^\d{4}-\d\d-\d\d$/.test(v.until || "") : v.state === "doing" || v.state === "done" || v.state === "no" || v.state === "open") && /^\d{4}-\d\d-\d\d$/.test(v.on || "")) {
          var got = { state: v.state, on: v.on, amount: typeof v.amount === "number" ? v.amount : null, kind: v.kind || "year", event: String(v.event || ""), at: /^\d{4}-\d\d-\d\d/.test(v.at || "") ? String(v.at) : v.on };
          if (v.base && typeof v.base.v === "number" && /^\d{4}-\d\d(-\d\d)?$/.test(v.base.d || "")) got.base = { d: v.base.d, v: v.base.v };
          if (/^\d{4}-\d\d-\d\d$/.test(v.from || "")) got.from = v.from;
          if (Array.isArray(v.accounts)) got.accounts = v.accounts.filter(function (a) { return typeof a === "string"; });
          var rent = function (r) { return Array.isArray(r) && typeof r[0] === "string" && typeof r[1] === "number" && typeof r[2] === "number" && r[2] > 0; };
          if (Array.isArray(v.rooms) && v.rooms.length && v.rooms.every(rent)) got.rooms = v.rooms.map(function (r) { return r.slice(0, 3); });
          if (later) got.until = v.until;
          else if (Array.isArray(v.earlier)) { got.earlier = v.earlier.map(function (e) { return read(e, true); }).filter(Boolean).slice(-6); if (!got.earlier.length) delete got.earlier; }
          return got;
        }
        return null;
      };
      Object.keys(c || {}).forEach(function (id) { var got = read(c[id]); if (got) out[id] = got; });
    } catch (e) { return {}; }
    return out;
  }
  /** Two sets of choices into one: for the same item the one set later wins. */
  function mergeChoices(mine, theirs) {
    var out = {};
    Object.keys(mine).forEach(function (k) { out[k] = mine[k]; });
    Object.keys(theirs).forEach(function (k) { if (!out[k] || (theirs[k].at || "") > (out[k].at || "")) out[k] = theirs[k]; });
    return out;
  }
  /** Choices made on an item whose id changed (a service renamed in the settings file) move to the new id. */
  function moveChoices(choices, renamed) {
    var out = {};
    Object.keys(choices).forEach(function (k) { out[k] = choices[k]; });
    Object.keys(renamed || {}).forEach(function (old) { if (out[old] && !out[renamed[old]]) { out[renamed[old]] = out[old]; delete out[old]; } });
    return out;
  }

  // ---------------------------------------------------------------- big purchases and the plan for a year
  /** Big purchases as saved in the browser or in a goals file. {schema, items: [{id, what, for, when, year, estimate, paid, at, gone}]}. Never throws; what cannot be read is left out. */
  function readPurchases(text, maxAbsCents) {
    var out = [], raw;
    try { raw = JSON.parse(text || "{}"); } catch (e) { return out; }
    var list = raw && (raw.purchases || raw.items);
    if (!Array.isArray(list)) return out;
    list.forEach(function (p) {
      if (!p || typeof p.id !== "string" || !p.id || !/^\d{4}$/.test(p.year || "") || out.some(function (q) { return q.id === p.id; })) return;
      var est = typeof p.estimate === "number" && Number.isFinite(p.estimate) && !(maxAbsCents && Math.abs(p.estimate) > maxAbsCents) ? Math.abs(roundCents(p.estimate)) : 0, d = p.paid;
      out.push({ id: p.id, year: p.year, what: String(p.what || "").slice(0, 80), "for": String(p["for"] || "").slice(0, 80), when: /^(0[1-9]|1[0-2])$/.test(p.when || "") ? p.when : "", estimate: est,
        paid: d && /^\d{4}-\d\d-\d\d$/.test(d.d || "") && typeof d.v === "number" ? { d: d.d, p: String(d.p || ""), v: d.v, a: String(d.a || "") } : null, at: String(p.at || ""), gone: p.gone === true });
    });
    return out;
  }
  /** Two lists into one: for the same purchase the one changed later wins, a removed one included. */
  function mergePurchases(mine, theirs) {
    var out = mine.slice();
    theirs.forEach(function (t) {
      var i = out.findIndex(function (m) { return m.id === t.id; });
      if (i === -1) out.push(t); else if (t.at > out[i].at) out[i] = t;
    });
    return out;
  }
  /** The bank line a purchase was linked to, found again by its date, payee, amount and account, or null. */
  function findPaid(lines, paid) {
    if (!paid) return null;
    return lines.filter(function (t) { return t.d === paid.d && t.v === paid.v && t.a === paid.a && (t.p || "") === paid.p; })[0] || null;
  }
  /** What the plan says will be saved: its lines added up, less the big purchases. lines: whole cents, spending as a minus. */
  function planSums(lines, purchases) {
    var all = lines.reduce(function (s, v) { return s + (v || 0); }, 0), big = purchases.reduce(function (s, p) { return s + (p.gone ? 0 : p.estimate); }, 0);
    return { lines: all, big: big, planned: all - big };
  }

  // ---------------------------------------------------------------- the year-end estimate, what you add to net worth, and what you marked as handled
  /** An estimate is shown to the nearest hundred dollars: more digits would claim more than anyone knows. */
  function aboutCents(cents) { return Math.round(cents / 10000) * 10000 || 0; }
  /**
   * The year-end estimate with the money you switched on. E: year_end from the data file. count: {id: {on}}.
   * Money you are waiting on is out unless its switch is on, and it is never added once it has come in.
   */
  function estimateOf(E, count) {
    if (!E) return null;
    if (E.state !== "ok") return { state: E.state, from: E.from };
    var on = (E.expected || []).filter(function (x) { return !x.came && count && count[x.id] && count[x.id].on === true; });
    var extra = on.reduce(function (s, x) { return s + x.v; }, 0), exact = E.exact + extra;
    var lines = !E.lines ? null : E.lines.map(function (l) {
      var add = on.filter(function (x) { return x.line === l.key; }), more = add.reduce(function (s, x) { return s + x.v; }, 0);
      return { key: l.key, l: l.l, measures: l.measures, basis: l.basis, parts: l.parts || null, items: l.items, added: add, actual: l.actual, to_come: l.to_come + more, end: l.actual + l.to_come + more };
    });
    return { state: "ok", so_far: E.so_far, exact: exact, about: aboutCents(exact), to_come: exact - E.so_far, extra: extra, on: on, lines: lines };
  }

  /** One row of the math behind an estimate, in words that multiply out: "12 x Water at 70" only when all twelve are 70. */
  function mathLabel(i, fmt) {
    if (!(i.n > 1) || i.counted) return i.l;
    return i.n + " x " + i.l + (i.each * i.n === i.v ? " at " + fmt(Math.abs(i.each)) : ", amounts differ");
  }

  var MORE_SCHEMA = 1;
  function day(text) { return /^\d{4}-\d\d-\d\d$/.test(text || "") ? text : ""; }
  function emptyMore() { return { schema: MORE_SCHEMA, worth: [], loans: {}, handled: {}, count: {}, hide: {} }; }
  /**
   * What you added in the browser: net worth items, loan balances, flags you handled, waiting money you switched on, sections you closed.
   * Reads the browser's copy or the "more" part of a goals file. Never throws; what cannot be read is left out.
   */
  function readMore(text, maxAbsCents) {
    var out = emptyMore(), raw;
    try { raw = JSON.parse(text || "{}"); } catch (e) { return out; }
    raw = raw && typeof raw === "object" ? (raw.more && typeof raw.more === "object" ? raw.more : raw) : {};
    function good(v) { return typeof v === "number" && Number.isFinite(v) && !(maxAbsCents && Math.abs(v) > maxAbsCents); }
    function each(o, fn) { if (o && typeof o === "object" && !Array.isArray(o)) Object.keys(o).forEach(function (k) { if (o[k] && typeof o[k] === "object") fn(k, o[k]); }); }
    (Array.isArray(raw.worth) ? raw.worth : []).forEach(function (w) {
      if (!w || typeof w.id !== "string" || !w.id || !good(w.v) || out.worth.some(function (x) { return x.id === w.id; })) return;
      out.worth.push({ id: w.id, kind: String(w.kind || ""), l: String(w.l || "").slice(0, 60), v: Math.abs(roundCents(w.v)), asof: day(w.asof), at: String(w.at || ""), gone: w.gone === true });
    });
    each(raw.loans, function (k, v) { if (v.v === null || good(v.v)) out.loans[k] = { v: v.v === null ? null : Math.abs(roundCents(v.v)), asof: day(v.asof), at: String(v.at || "") }; });
    ["handled", "count", "hide"].forEach(function (part) { each(raw[part], function (k, v) { out[part][k] = { on: v.on === true, at: String(v.at || "") }; }); });
    return out;
  }
  /** Two copies into one: for the same thing the one changed later wins, a removed one included. */
  function mergeMore(mine, theirs) {
    var out = JSON.parse(JSON.stringify(mine));
    theirs.worth.forEach(function (t) {
      var i = out.worth.findIndex(function (m) { return m.id === t.id; });
      if (i === -1) out.worth.push(t); else if (t.at > out.worth[i].at) out.worth[i] = t;
    });
    ["loans", "handled", "count", "hide"].forEach(function (part) {
      Object.keys(theirs[part]).forEach(function (k) { if (!out[part][k] || theirs[part][k].at > out[part][k].at) out[part][k] = theirs[part][k]; });
    });
    return out;
  }
  function moreCount(m) { return m.worth.filter(function (w) { return !w.gone; }).length + Object.keys(m.loans).length + Object.keys(m.handled).length + Object.keys(m.count).length; }

  /**
   * Net worth with what you typed laid over it. W: worth from the data file. A typed loan counts only on a home that has no loan in
   * the numbers. What is missing stays out of the total and is named, never counted as zero.
   * Gives {label, v, worth, owed, missing, typed, sections: [{key, l, v, rows}], areas: [{key, l, v}], less}.
   */
  function worthView(W, more, today) {
    var missing = W.missing.slice(), kinds = {}, typed = 0;
    (W.kinds || []).forEach(function (k) { kinds[k.key] = k; });
    var rows = W.rows.map(function (r) {
      var o = {}; Object.keys(r).forEach(function (k) { o[k] = r[k]; });
      var loan = more.loans[r.key];
      if (r.needs === "loan" && loan && loan.v !== null) {
        o.owed = loan.v ? -loan.v : 0; o.yours = r.worth - loan.v; o.counted = true; o.loan_asof = loan.asof; o.loan_typed = true; typed += 1;
        o.loan_old = isOld(loan.asof);
        missing = missing.filter(function (n) { return r.l.indexOf(n) !== 0; });
      }
      return o;
    });
    function isOld(asof) { return !!(asof && today && W.typed_old_after_days && ageDays(asof, today) > W.typed_old_after_days); }
    more.worth.forEach(function (w) {
      var k = kinds[w.kind];
      if (w.gone || !k) return;
      typed += 1;
      rows.push({ key: "typed|" + w.id, id: w.id, l: w.l || k.l, kind: k.l, section: k.section, typed: true, counted: true, worth: k.owed ? 0 : w.v, owed: k.owed ? (w.v ? -w.v : 0) : 0, yours: k.owed ? (w.v ? -w.v : 0) : w.v, asof: w.asof, old: isOld(w.asof), needs: null });
    });
    var sections = (W.sections || [{ key: "all", l: "What you own and owe", groups: W.groups.map(function (g) { return g.key; }) }]).map(function (sec) { return { key: sec.key, l: sec.l, v: 0, rows: [] }; }), at = {};
    sections.forEach(function (sec) { at[sec.key] = sec; });
    rows.forEach(function (r) {
      var home = r.section ? at[r.section] : null;
      if (!home) (W.sections || []).forEach(function (sec) { if (!home && sec.rows && sec.rows.indexOf(r.key) !== -1) home = at[sec.key]; });
      if (!home) (W.sections || []).forEach(function (sec) { if (!home && sec.groups.indexOf(r.group) !== -1) home = at[sec.key]; });
      home = home || sections[sections.length - 1];
      home.rows.push(r);
      if (r.counted) home.v += r.yours;
    });
    var counted = rows.filter(function (r) { return r.counted; });
    function total(k) { return counted.reduce(function (s, r) { return s + (r[k] || 0); }, 0); }
    var shown = sections.filter(function (sec) { return sec.rows.length; });
    return { label: missing.length ? (W.headline_without || "Net worth without {names}").replace("{names}", missing.join(" and ")) : W.headline || "Net worth", v: total("yours"), worth: total("worth"), owed: total("owed"), missing: missing, typed: typed, sections: shown,
      areas: shown.filter(function (sec) { return sec.v > 0; }).map(function (sec) { return { key: sec.key, l: sec.l, v: sec.v }; }), less: shown.filter(function (sec) { return sec.v < 0; }).map(function (sec) { return { key: sec.key, l: sec.l, v: sec.v }; }) };
  }
  /** The slices of a ring, as shares of a full turn. Amounts that are zero or less have no slice. */
  function shares(values) {
    var all = values.reduce(function (s, v) { return s + Math.max(0, v); }, 0), run = 0;
    return values.map(function (v) { var part = all ? Math.max(0, v) / all : 0, out = { from: run, to: run + part, share: part }; run += part; return out; });
  }

  // ---------------------------------------------------------------- new in 1.8.0: periods, lumpy budgets, since, data age, search, CSV
  var MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function ordinal(n) { var t = n % 100; return n + (t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); }
  /** The whole months of its year that a last bank line covers. A month counts once its last day is in. */
  function fullMonths(throughIso) {
    if (!throughIso) return 0;
    var y = +throughIso.slice(0, 4), m = +throughIso.slice(5, 7), d = +throughIso.slice(8, 10);
    return m - 1 + (d >= new Date(Date.UTC(y, m, 0)).getUTCDate() ? 1 : 0);
  }
  /** Which pick the Overview card opens on: "last12" while the newest year has fewer full months than the rules say, else "year". */
  function opensOn(periods, throughIso) {
    if (!periods || !periods.last12) return "year";
    return fullMonths(throughIso) < periods.rules.open_on_window_until_full_months ? "last12" : "year";
  }
  /** The label of each month of the window. The newest one says so when it is a part month. */
  function windowLabels(last12, partWords) {
    return last12.months.map(function (ym, i) {
      var name = MONTH_SHORT[+ym.slice(5, 7) - 1];
      return i === last12.months.length - 1 && last12.part_day ? String(partWords || "{month}, to the {day}").replace("{month}", name).replace("{day}", ordinal(last12.part_day)) : name;
    });
  }
  function monthTitle(ym) { return MONTH_LONG[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4); }

  /**
   * Whether a spending category is lumpy for the budget it is held against, as {months} or null. map is years[y].lumpy.
   * With last year's one-offs taken out of the budgets, the test made without them counts, except for a budget typed by hand.
   */
  function lumpyOf(map, name, oneOffsOut, typed) {
    var e = map && map[name];
    if (!e) return null;
    var withAll = !oneOffsOut || !!typed;
    return (withAll ? e["in"] : e.out) ? { months: withAll ? e.months : e.months_out } : null;
  }
  function paceStatus(diff, expected, flag) {
    if (diff > 0) return "ahead";
    if (diff < 0 && Math.abs(diff) > Math.abs(expected) * (flag.behind_by_percent / 100) && Math.abs(diff) > flag.behind_by_amount_cents) return "behind";
    return "on pace";
  }
  /**
   * One category against its budget. Spending is negative and so is its budget. kind: "none" (no budget), "in" (the budget is
   * money in: nothing is judged), "lumpy" (as planned until it passes the budget) or "everyday" (the straight line of pace()).
   * left is what remains of the budget, negative once over it; tick is where expected so far sits on a bar as long as the budget.
   * A category with no budget, or one whose budget is money in, is not judged, but it has a left all the same (what it spent
   * against nothing, or against the money expected), so that the Left column adds up to what is left of the whole budget.
   */
  function budgetRow(budget, spent, fraction, flag, lumpy) {
    if (budget === null || budget === undefined) return { kind: "none", left: spent ? spent : null };
    if (budget > 0) return { kind: "in", left: spent - budget };
    var left = spent - budget, over = left < 0 ? -left : null;
    if (lumpy) return { kind: "lumpy", left: left, over: over, status: over === null ? "as planned" : "over", months: lumpy.months };
    var p = pace(budget, spent, fraction, flag);
    return { kind: "everyday", left: left, over: over, pace: p, tick: p.expected === null || !budget ? null : p.expected / budget };
  }
  /**
   * Pace for all of personal spending when some categories are lumpy. lumpy: [{budget, spent}] for each lumpy category with a
   * spending budget. Expected so far is the straight-line share of the goal less those budgets, plus what is spent so far in
   * each of them up to its budget. With no lumpy category this is pace() exactly.
   */
  function paceWithLumpy(goalCents, actualCents, fraction, flag, lumpy) {
    var p = pace(goalCents, actualCents, fraction, flag);
    if (!lumpy || !lumpy.length || p.expected === null) return p;
    var budgets = 0, paid = 0;
    lumpy.forEach(function (x) { budgets += x.budget; paid += Math.min(0, Math.max(x.spent, x.budget)); });
    // the rest of spending cannot be expected to bring money in: with budgets for these categories larger than the whole goal, it is expected at nothing
    var expected = roundCents(Math.min(0, goalCents - budgets) * fraction) + paid, diff = actualCents - expected;
    return { status: paceStatus(diff, expected, flag), expected: expected, diff: diff, projected: p.projected, lumpy: lumpy.length };
  }
  /** What is left of a spending budget, and what that is a month for the months after the month of the last bank line. */
  function leftOfBudget(goalCents, spentCents, throughIso) {
    if (goalCents === null || goalCents === undefined || !throughIso) return null;
    var left = spentCents - goalCents, months = 12 - parseInt(throughIso.slice(5, 7), 10);
    return { left: left, months: months, a_month: left > 0 && months > 0 ? roundCents(left / months) : null };
  }

  /** The move a chip shows: Savings for "savings", else that measure. null when there is no baseline. */
  function sinceMove(S, key, year) {
    if (!S || !S.by_year) return null;      // no baseline, or numbers without each year's own move: no mark
    return (S.by_year[String(year)] || {})[key] || 0;
  }
  /** The other years whose same number moved since the last update, oldest first: [{ y, move }]. */
  function sinceOthers(S, key, year) {
    if (!S || !S.by_year) return [];
    return Object.keys(S.by_year).sort().filter(function (y) { return y !== String(year) && S.by_year[y][key]; }).map(function (y) { return { y: y, move: S.by_year[y][key] }; });
  }
  /**
   * The rows of the "since" panel: the largest measures, the tab's own measure when it is not among them, and everything else.
   * parts are the measures Savings is made of; a row that is one of them comes out of "everything else", so the rows still add up.
   */
  function sinceRows(S, own, parts) {
    var rows = S.rows.map(function (r) { return { k: r.k, l: r.l, move: r.move }; }), rest = S.rest;
    if (own && !rows.some(function (r) { return r.k === own; })) {
      var move = (S.measures && S.measures[own]) || 0, inSavings = (parts || []).indexOf(own) !== -1;
      rows.push({ k: own, l: null, move: move, beside: !inSavings });
      if (inSavings) rest -= move;
    }
    return { rows: rows, rest: rest };
  }

  /** null, "note" (old enough to say so) or "warn" (too old), from the two values of the rules file. */
  function ageStep(age, rules) {
    if (age === null || age === undefined) return null;
    if (age > rules.warn_after_days) return "warn";
    return rules.show_after_days !== undefined && rules.show_after_days !== null && age >= rules.show_after_days ? "note" : null;
  }
  /** What should have posted before today, and what is still coming. */
  function splitDue(list, todayIso) {
    return { before: list.filter(function (x) { return x.d < todayIso; }), coming: list.filter(function (x) { return x.d >= todayIso; }) };
  }

  /**
   * How many rows of each list a short card shows: all of both when they fit, else each list gets half, and the room one
   * list does not need goes to the other. So a long list of what should have posted never hides what is coming up.
   */
  function dueShown(before, coming, rows) {
    if (before + coming <= rows) return { before: before, coming: coming };
    var b = Math.min(before, Math.floor(rows / 2)), c = Math.min(coming, rows - b);
    return { before: Math.min(before, rows - c), coming: c };
  }
  /** Which budget lines are small enough to fold away: a budget and a spend both under the small amount, and not over its budget. */
  function smallBudgetLine(budgetCents, spentCents, over, smallCents) {
    return Math.abs(budgetCents || 0) < smallCents && Math.abs(spentCents || 0) < smallCents && !over;
  }

  /** What was typed, word by word: an amount ($, a sign, a thousands comma, a point or cents), a word of only digits, or text. */
  function searchWords(query) {
    return String(query || "").trim().split(/\s+/).filter(Boolean).map(function (w) {
      var m = /^[-+]?\$?((?:\d{1,3}(?:,\d{3})+)|\d+)(\.\d{0,2})?$/.exec(w);
      if (m && (/[-+$,]/.test(w) || m[2])) {
        var dollars = parseInt(m[1].replace(/,/g, ""), 10), after = m[2] ? m[2].slice(1) : "";
        // "5.5" is five dollars fifty; "5." says no more than "5"
        return after ? { kind: "amount", cents: dollars * 100 + parseInt(after.length === 1 ? after + "0" : after, 10) } : { kind: "amount", dollars: dollars };
      }
      return /^\d+$/.test(w) ? { kind: "digits", text: w } : { kind: "text", text: w.toLowerCase() };
    });
  }
  function roundsTo(cents, dollars) { return Math.round(Math.abs(cents) / 100) === dollars; }
  function lineHas(t, w, rules) {
    if (w.kind === "amount") return w.cents !== undefined ? Math.abs(t.v) === w.cents : roundsTo(t.v, w.dollars);
    if (w.kind === "digits") return rules.digit_word_fields.some(function (f) { return String(t[f] || "").toLowerCase().split(/[^a-z0-9]+/).indexOf(w.text) !== -1; });
    return rules.text_fields.some(function (f) { return String(t[f] || "").toLowerCase().indexOf(w.text) !== -1; });
  }
  /**
   * The lines that hold every word typed. A single word of only digits also counts the lines that round to that many dollars:
   * they are the result when no text matches (by_amount), and an offer {n, dollars} when some text does.
   */
  function searchLines(lines, query, rules) {
    var words = searchWords(query);
    if (!words.length) return { lines: [], offer: null, by_amount: false };
    var found = lines.filter(function (t) { return words.every(function (w) { return lineHas(t, w, rules); }); });
    if (words.length === 1 && words[0].kind === "digits") {
      var dollars = parseInt(words[0].text, 10), about = lines.filter(function (t) { return roundsTo(t.v, dollars); });
      if (!found.length) return { lines: about, offer: null, by_amount: about.length > 0, dollars: dollars };
      if (about.length) return { lines: found, offer: { n: about.length, dollars: dollars }, by_amount: false };
    }
    return { lines: found, offer: null, by_amount: false };
  }
  /** The calendar months with data in a picked span, as "YYYY-MM". through: {year: last bank line}; pick: a year or "all". */
  function spanMonths(through, pick, lastYear) {
    var out = [];
    Object.keys(through).sort().forEach(function (y) {
      if (pick !== "all" && pick !== y) return;
      var n = y === String(lastYear) ? (through[y] ? parseInt(through[y].slice(5, 7), 10) : 0) : 12;
      for (var m = 1; m <= n; m++) out.push(y + "-" + (m < 10 ? "0" : "") + m);
    });
    return out;
  }
  /** What a list of found lines comes to: total, count, an average a month over the span's months, by tag and by month. */
  function searchSummary(found, months) {
    var total = sumLines(found), tags = {}, by = {};
    months.forEach(function (ym) { by[ym] = 0; });
    found.forEach(function (t) {
      var k = t.t || "";
      tags[k] = tags[k] || { tag: k, total: 0, count: 0 };
      tags[k].total += t.v; tags[k].count += 1;
      by[t.d.slice(0, 7)] = (by[t.d.slice(0, 7)] || 0) + t.v;
    });
    var list = Object.keys(tags).map(function (k) { return tags[k]; }).sort(function (a, b) { return Math.abs(b.total) - Math.abs(a.total) || (a.tag < b.tag ? -1 : 1); });
    var keys = Object.keys(by).sort();
    return { total: total, count: found.length, months: months.length, average: months.length ? roundCents(total / months.length) : null, tags: list, by_month: keys.map(function (k) { return { ym: k, v: by[k] }; }) };
  }

  /** One cell of a CSV file. {cents} is money: an exact number with cents. Anything else is its text, kept from running as a formula. */
  function csvCell(c) {
    if (c !== null && typeof c === "object") {
      if (c.cents === null || c.cents === undefined) return "";
      var a = Math.abs(c.cents), tail = a % 100;
      return (c.cents < 0 ? "-" : "") + Math.floor(a / 100) + "." + (tail < 10 ? "0" : "") + tail;
    }
    var s = c === null || c === undefined ? "" : String(c);
    if (/^[=+\-@\t\r\n]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(rows) { return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"; }


  var api = { addDays: addDays, fullMonths: fullMonths, opensOn: opensOn, windowLabels: windowLabels, monthTitle: monthTitle, ordinal: ordinal, lumpyOf: lumpyOf, budgetRow: budgetRow, dueShown: dueShown, smallBudgetLine: smallBudgetLine, paceWithLumpy: paceWithLumpy, leftOfBudget: leftOfBudget, sinceMove: sinceMove, sinceOthers: sinceOthers, sinceRows: sinceRows, ageStep: ageStep, splitDue: splitDue, searchWords: searchWords, searchLines: searchLines, spanMonths: spanMonths, searchSummary: searchSummary, csvCell: csvCell, csv: csv,
    aboutCents: aboutCents, estimateOf: estimateOf, mathLabel: mathLabel, emptyMore: emptyMore, readMore: readMore, mergeMore: mergeMore, moreCount: moreCount, worthView: worthView, shares: shares, readPurchases: readPurchases, mergePurchases: mergePurchases, findPaid: findPaid, planSums: planSums, recYearly: recYearly, recChanged: recChanged, recState: recState, recSince: recSince, recOpenAmount: recOpenAmount, recView: recView, recTop: recTop, recBase: recBase, recFollow: recFollow, recReach: recReach, recAccounts: recAccounts, recEarlier: recEarlier, readChoices: readChoices, mergeChoices: mergeChoices, moveChoices: moveChoices, walkLines: walkLines, wholeDollars: wholeDollars, walkSums: walkSums, money: money, parseMoney: parseMoney, yearFraction: yearFraction, pace: pace, checkGoal: checkGoal, readStore: readStore, goalFor: goalFor, dollars: dollars, show: show, compact: compact, niceTicks: niceTicks, cumulative: cumulative, sortBy: sortBy, flip: flip, paceLine: paceLine, change: change, axisLabels: axisLabels, notReturned: notReturned, mergeStore: mergeStore, roundCents: roundCents, sourceProblem: sourceProblem, dataProblem: dataProblem, bankSummary: bankSummary,
    groupLines: groupLines, sumLines: sumLines, ageDays: ageDays, search: search, usDate: usDate, percent: percent, STORE_SCHEMA: STORE_SCHEMA };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HubCore = api;
})(typeof window !== "undefined" ? window : globalThis);
