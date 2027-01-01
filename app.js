/* Finance Hub: screens. All arithmetic on money happens in the builder or in core.js. This file only lays numbers out. */
(function () {
  "use strict";
  var C = window.HubCore;
  var X = window.HubCharts;
  var DATA = window.HUB_DATA;
  var START = window.HubStart || { local: true, where: function () { return "The file data/hub-data.js on this computer"; }, lastCheck: function () { return null; } };
  var STORE_KEY = "finance-hub-store";
  var CHOICE_KEY = "finance-hub-choices";      // a key of its own: a window still open on an older version saves goals without touching it
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var BUY_KEY = "finance-hub-purchases";       // the same for big purchases
  var MORE_KEY = "finance-hub-more";           // net worth items, loan balances, handled flags and switches you set
  var TABS = [["overview", "Overview"], ["savings", "Savings"], ["goals", "Goals"], ["spending", "Spending"], ["worth", "Net worth"], ["investment", "Investments"], ["realestate", "Real estate"], ["actions", "Action items"], ["how", "How it works"]];
  // where the tabs of version 1.6.0 went, so an old link still opens the right page
  var MOVED = { total: ["savings"], rental: ["realestate", "rental"], development: ["realestate", "development"], fix: ["actions"], save: ["actions"], status: ["how", "status"] };
  var app = document.getElementById("app");
  var startup = document.getElementById("startup");

  function fail(why) {
    if (window.HubFail) return window.HubFail(why);
    document.getElementById("startup-why").textContent = why;
    startup.hidden = false; app.hidden = true;
  }
  if (!C) return fail("The file app/core.js did not load.");
  if (!X) return fail("The file app/charts.js did not load.");
  if (!DATA) return fail("The numbers were not found or could not be read. They are made from each Quicken export.");
  if (DATA.schema !== 1) return fail("The data file was made for a different version of the app (data layout " + DATA.schema + ", app expects 1).");

  // ---------------------------------------------------------------- state
  var RULE = (DATA.display && DATA.display.amounts) || "cents";
  var store = loadStore();
  var state = { tab: "overview", year: String(DATA.meta.last_year), drill: null, byMonth: false, howQuery: "", undo: null, said: "", open: {}, sort: {}, chart: {}, goalYear: null, re: "rental", how: "words", win: false, card12: null, cardKey: null, search: { q: "", year: "all", account: "", all: false } };
  readHash();

  function loadStore() {
    var text = null;
    try { text = window.localStorage.getItem(STORE_KEY); } catch (e) { /* storage blocked: goals last for this visit only */ }
    var read = C.readStore(text, DATA.goal_rules.typed_number_limits.max_abs_cents);
    if (read.unreadable) {
      // keep the text that could not be read, so the next save does not destroy it
      try { window.localStorage.setItem(STORE_KEY + "-unreadable", text); } catch (e) { read.note = "Saved goals could not be read."; }
    }
    return read;
  }
  var REC = DATA.recommendations || null;
  var choices = loadChoices();
  if (REC && REC.renamed && Object.keys(REC.renamed).some(function (old) { return choices[old]; })) { choices = C.moveChoices(choices, REC.renamed); saveChoices(); }
  function loadChoices() {
    try { return C.readChoices(window.localStorage.getItem(CHOICE_KEY)); } catch (e) { return {}; }
  }
  function saveChoices() {
    try { window.localStorage.setItem(CHOICE_KEY, JSON.stringify({ schema: 1, choices: choices })); saveProblem = ""; return true; }
    catch (e) { saveProblem = "This browser would not save your last choice. It will be lost when this window closes. Use Save a goals file on the Goals tab to keep it."; return false; }
  }
  var buys = loadBuys();
  function loadBuys() {
    try { return C.readPurchases(window.localStorage.getItem(BUY_KEY), DATA.goal_rules.typed_number_limits.max_abs_cents); } catch (e) { return []; }
  }
  function saveBuys() {
    try { window.localStorage.setItem(BUY_KEY, JSON.stringify({ schema: 1, items: buys })); saveProblem = ""; return true; }
    catch (e) { saveProblem = "This browser would not save your last change. It will be lost when this window closes. Use Save a goals file on the Goals tab to keep it."; return false; }
  }
  var extra = loadMore();
  function loadMore() {
    try { return C.readMore(window.localStorage.getItem(MORE_KEY), DATA.goal_rules.typed_number_limits.max_abs_cents); } catch (e) { return C.emptyMore(); }
  }
  function saveMore() {
    try { window.localStorage.setItem(MORE_KEY, JSON.stringify(extra)); saveProblem = ""; return true; }
    catch (e) { saveProblem = "This browser would not save your last change. It will be lost when this window closes. Use Save a goals file on the Goals tab to keep it."; return false; }
  }
  var saveProblem = "";
  function saveStore() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify({ schema: store.schema, goals: store.goals, notes: store.notes })); saveProblem = ""; return true; }
    catch (e) { saveProblem = "This browser would not save your last change. It will be lost when this window closes. Use Save a goals file on the Goals tab to keep it."; return false; }
  }
  // A click that follows a typed change must still land, so the redraw waits until the click is over.
  var pointerDown = false, pendingRender = false;
  function renderKeepingFocus() {
    var a = document.activeElement, label = a && a.getAttribute ? a.getAttribute("aria-label") : null;
    render();
    if (!label) return;
    var again = Array.prototype.filter.call(document.querySelectorAll("[aria-label]"), function (n) { return n.getAttribute("aria-label") === label; })[0];
    if (again && again !== document.activeElement) { again.focus(); if (again.select && again.type === "text") again.select(); }
  }
  function scheduleRender() {
    if (pointerDown) { pendingRender = true; return; }
    setTimeout(renderKeepingFocus, 0);
  }
  document.addEventListener("mousedown", function () { pointerDown = true; }, true);
  document.addEventListener("mouseup", function () {
    pointerDown = false;
    if (pendingRender) setTimeout(function () { if (pendingRender) renderKeepingFocus(); }, 0);
  }, true);
  // Another window of the hub saved: take its goals so this window does not overwrite them.
  window.addEventListener("storage", function (e) {
    if (e.key === CHOICE_KEY) { choices = loadChoices(); state.undo = null; return scheduleRender(); }
    if (e.key === BUY_KEY) { buys = loadBuys(); state.undo = null; return scheduleRender(); }
    if (e.key === MORE_KEY) { extra = loadMore(); state.undo = null; return scheduleRender(); }
    if (e.key !== STORE_KEY) return;
    store = loadStore(); state.undo = null; state.said = "Goals were changed in another window and are now shown here."; scheduleRender();
  });
  function readHash() {
    var parts = (location.hash || "").replace(/^#/, "").split("/");
    var moved = MOVED[parts[0]];
    if (moved) { state.tab = moved[0]; if (moved[0] === "realestate") state.re = moved[1]; if (moved[0] === "how") state.how = moved[1]; }
    else if (TABS.some(function (t) { return t[0] === parts[0]; })) { state.tab = parts[0]; if (state.tab === "how") state.how = "words"; if (state.tab === "realestate") state.re = "rental"; }
    if (parts[1] && years().indexOf(parts[1]) !== -1) { if (state.tab === "goals") state.goalYear = parts[1]; if (state.tab !== "goals" || DATA.years[parts[1]]) state.year = parts[1]; }
    else if (parts[1]) history.replaceState(null, "", "#" + address() + "/" + state.year);     // a year that is not there
  }
  function go(tab, year) {
    var before = state.tab;
    if (tab) { state.search.q = ""; state.search.all = false; state.search.year = "all"; state.search.account = ""; }      // a click on a tab closes the search, and its year and account picks go with it
    if (year) state.goalYear = null;
    state.tab = tab || state.tab; state.year = year || state.year; state.drill = null; state.said = "";
    if (year && !DATA.years[state.year] && ["goals", "how", "savings"].indexOf(state.tab) === -1) state.tab = "goals";      // a year with no data yet has only its plan to show
    if (state.tab !== before) { state.undo = null; state.goalMsg = null; }
    writeHash();
    render();
  }
  function writeHash() { history.replaceState(null, "", "#" + address() + "/" + (state.tab === "goals" ? goalYear() : state.year)); }
  /** The name of what is open, for the address bar: a tab with two halves says which half, so a reload comes back to it. */
  function address() { return state.tab === "how" && state.how === "status" ? "status" : state.tab === "realestate" && state.re === "development" ? "development" : state.tab; }
  function years() { return Object.keys(DATA.years).concat(DATA.plan.offer === false ? [] : [DATA.plan.year]); }
  function yd() { return DATA.years[state.year] || null; }
  /** A year that is over has no "so far". */
  function soFar() { return state.year < String(DATA.meta.last_year) ? "" : " so far"; }
  function yearLines() { var y = parseInt(state.year, 10); return DATA.tx.filter(function (t) { return t.y === y; }); }
  /** Where each line of a year's plan starts, or null: {key: {l, now, start, about}}. */
  function planStart(year) { return (DATA.years[year] ? DATA.years[year].plan_start : year === DATA.plan.year ? DATA.plan.start : null) || null; }
  function oneOffsOf(year) { var before = DATA.years[String(parseInt(year, 10) - 1)]; return (before && before.blocks && before.blocks.one_by_category) || {}; }
  var ONE_OFFS_OUT = "plan:one_offs_out";       // kept with the year's goals: 1 when last year's one-offs are taken out of the lines nobody typed in
  function oneOffsOut(year) { return !!(store.goals[year] && store.goals[year][ONE_OFFS_OUT]); }
  function defaultsFor(year) {
    var base = DATA.years[year] ? DATA.years[year].goal_defaults : (year === DATA.plan.year ? DATA.plan.goal_defaults : null), start = planStart(year), out = {};
    if (!base || !start) return base;
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    Object.keys(start).forEach(function (k) { out[k] = start[k].start; });
    if (oneOffsOut(year)) { var one = oneOffsOf(year); Object.keys(one).forEach(function (n) { if (("spend:" + n) in out) out["spend:" + n] += one[n]; }); }
    return out;
  }
  function prevView(key) { var p = DATA.previous; return p && p.views[state.year] ? p.views[state.year][key] : undefined; }
  // ---------------------------------------------------------------- new in 1.8.0: the last 12 months and this time last year
  var PER = DATA.periods || null, WIN = (PER && PER.last12) || null;
  /** The 12-month picks are for the newest year only, and only when the builder could make the window. */
  function hasWindow() { return !!WIN && isLatest(); }
  function winOn() { return state.win && hasWindow(); }
  function winLabels() { return C.windowLabels(WIN, PER.rules.words.part_month); }
  /** The window's column headers. A part month says so on a second line, so the column stays as narrow as the others. */
  function winHead() {
    return winLabels().map(function (m) {
      var cut = m.indexOf(", ");
      if (cut === -1) return th(m, true);
      return el("th", { class: "num part", "data-k": m, title: m }, m.slice(0, cut), el("span", { class: "part-day", text: m.slice(cut + 2) }));
    });
  }
  function winWord() { return ", " + PER.rules.words.pick.toLowerCase(); }
  /** The lines of the window, or of one of its months. */
  function winLines(test, slot) {
    var at = {};
    WIN.months.forEach(function (m, i) { at[m] = i; });
    return DATA.tx.filter(function (t) { var i = at[t.d.slice(0, 7)]; return i !== undefined && (slot === undefined || i === slot) && (!test || test(t)); });
  }
  /** One of the six numbers that carry "this time last year". Missing, never zero, when last year is not loaded. */
  function lastYearNote(kind, key, flip) {
    var S = PER && PER.same_time, v = S && isLatest() ? S[kind][key] : undefined;
    if (v === undefined || v === null) return null;
    return el("span", { class: "delta lastyear", "data-ly": key, "data-v": flip ? -v : v, title: C.usDate(S.from) + " to " + C.usDate(S.to) + ": " + C.money(flip ? -v : v) }, amt(flip ? -v : v) + " " + PER.rules.words.same_time);
  }
  function prevMeasure(key) { var p = DATA.previous; return p && p.measures && p.measures[state.year] ? p.measures[state.year][key] : undefined; }

  // ---------------------------------------------------------------- small builders
  function el(tag, props) {
    var node = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) add(node, arguments[i]);
    return node;
  }
  function add(node, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) return kid.forEach(function (k) { add(node, k); });
    node.appendChild(typeof kid === "string" || typeof kid === "number" ? document.createTextNode(String(kid)) : kid);
  }
  /** An amount as the display rule says. Whole dollars on screen, with the cents kept for anyone who points at it. */
  function amt(cents, opts) { return C.show(cents, RULE, opts); }
  function exact(cents) { return RULE === "whole_dollars" && cents !== null && cents !== undefined ? C.money(cents) : null; }
  function num(cents, opts) {
    var missing = cents === null || cents === undefined;
    return el("td", { class: "num" + (missing ? " missing" : ""), "data-v": missing ? null : cents, "data-m": missing ? null : "1", title: exact(cents) }, missing ? (opts && opts.blank ? "" : "not on file") : amt(cents, opts));
  }
  function cnt(n, text) { return el("td", { class: "num", "data-v": n, text: text === undefined ? String(n) : text }); }
  function dateTd(iso) { return el("td", { "data-s": iso, class: "date", text: C.usDate(iso) }); }
  /** A column header. key names the column for sorting when its words change with the year or the view. */
  function th(text, isNum, key) { return el("th", { class: isNum ? "num" : null, "data-k": key || null, text: text }); }
  function card(title, sub) {
    var c = el("div", { class: "card" }, title ? el("h3", { text: title }) : null, sub ? el("p", { class: "sub", text: sub }) : null);
    for (var i = 2; i < arguments.length; i++) add(c, arguments[i]);
    return c;
  }
  /** A card with a name the tests and the saved tables can find it by. */
  function named(name, c) { c.setAttribute("data-card", name); return c; }
  function flatten(list) { var out = []; (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x) out.push(x); })(list); return out; }

  /**
   * A table. With a sortId, a click on a column header sorts by that column: numbers largest first, then smallest first,
   * then back to the starting order; words A to Z, then Z to A. Total rows stay at the bottom and a row's sub-rows stay under it.
   */
  function table(cls, head, rows, sortId) {
    var heads = flatten(head), body = flatten(rows), chosen = sortId ? state.sort[sortId] : null;
    // the sort is remembered by the column's name, so it stays on the same column when a table gains or loses one
    var names = heads.map(function (h) { return h.textContent ? h.getAttribute("data-k") || h.textContent : ""; }), chosenCol = chosen ? names.indexOf(chosen.name) : -1;
    if (sortId) heads.forEach(function (h, col) {
      if (!names[col]) return;
      var mode = chosenCol === col ? chosen.mode : null;
      var steps = h.classList.contains("signed") ? ["low", "high"] : h.classList.contains("num") ? ["big", "small"] : ["az", "za"];
      var says = { big: "largest first", small: "smallest first", az: "A to Z", za: "Z to A", low: "furthest behind first", high: "furthest ahead first" };
      function click() { var next = steps[steps.indexOf(mode) + 1] || null; state.sort[sortId] = next ? { name: names[col], mode: next } : null; render(); }
      h.classList.add("sortable"); h.tabIndex = 0; h.setAttribute("role", "button");
      h.setAttribute("aria-sort", mode === "big" || mode === "za" || mode === "high" ? "descending" : mode ? "ascending" : "none");
      h.title = mode ? "Sorted " + says[mode] + ". Click to change." : "Click to sort, " + says[steps[0]];
      h.appendChild(el("span", { class: "arrow" + (mode ? " on" : ""), "aria-hidden": "true", text: mode === "big" || mode === "za" || mode === "high" ? "▼" : mode ? "▲" : "↕" }));
      h.addEventListener("click", click);
      h.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); click(); } });
    });
    if (chosenCol !== -1) {
      var units = [], pinned = [];
      body.forEach(function (tr) {
        if (tr.classList.contains("total") || tr.classList.contains("fixed")) pinned.push(tr);
        else if (tr.classList.contains("child") && units.length) units[units.length - 1].push(tr);
        else units.push([tr]);
      });
      var sorted = C.sortBy(units, function (u) {
        var td = u[0].children[chosenCol], v = td ? td.getAttribute("data-v") : null;
        return { n: v === null || v === "" ? null : Number(v), s: cellText(td) };
      }, chosen.mode);
      body = flatten(sorted).concat(pinned);
    }
    return el("table", { class: cls || null }, names.some(Boolean) ? el("thead", null, el("tr", null, heads)) : null, el("tbody", null, body));
  }
  /** The words in a cell, for sorting: without the open mark, the arrow or the small count beside a name. */
  function cellText(td) {
    if (!td) return "";
    if (td.getAttribute("data-s") !== null) return td.getAttribute("data-s");
    var out = "";
    td.childNodes.forEach(function (n) { if (n.nodeType === 3) out += n.nodeValue; else if (!/chev|caret|sub-count/.test(n.className || "")) out += n.textContent; });
    return out.trim();
  }
  function more() { return el("span", { class: "chev", "aria-hidden": "true", text: "›" }); }
  function caret(open) { return el("span", { class: "caret", "aria-hidden": "true", text: open ? "▾" : "▸" }); }
  function pct(x) { return (Math.max(0, Math.min(1, x)) * 100).toFixed(2) + "%"; }

  /** A bar inside a table row, from one amount to another on a scale shared by the whole table. */
  function barTd(from, to, lo, hi, kind, mark) {
    var span = (hi - lo) || 1, a = Math.min(from, to), b = Math.max(from, to);
    var cls = "fill " + (kind || (to >= from ? "in" : "out")) + (to >= from ? " up" : " down");
    return el("td", { class: "barcell" }, el("div", { class: "track" },
      lo < 0 && hi > 0 ? el("div", { class: "zero", style: "left:" + pct((0 - lo) / span) }) : null,
      b > a ? el("div", { class: cls, style: "left:" + pct((a - lo) / span) + ";width:" + pct((b - a) / span) }) : null,
      mark === undefined || mark === null ? null : el("div", { class: "bmark", title: "Budget for the year", style: "left:" + pct((mark - lo) / span) })));
  }
  function monthNames(list) { return list.map(function (m) { return MONTHS[m - 1]; }).join(", "); }
  function swatches(list) { return el("div", { class: "legend" }, list.map(function (x) { return el("span", { class: "legend-item" }, el("span", { class: "legend-key sq " + x[0] }), x[1]); })); }

  function deltaChip(now, prev) {
    var ch = C.change(now, prev);
    if (!ch) return null;
    if (ch.dir === "same" || amt(Math.abs(ch.diff)) === amt(0)) return el("span", { class: "delta", title: "At last update: " + C.money(prev), text: "No change since last update" });
    return el("span", { class: "delta " + ch.dir, title: "At last update: " + C.money(prev) }, el("span", { class: "tri", "aria-hidden": "true", text: ch.dir === "up" ? "▲" : "▼" }),
      (ch.dir === "up" ? "Up " : "Down ") + amt(Math.abs(ch.diff)) + " since last update");
  }
  /**
   * What moved since the last update that brought new bank days. A click opens what is behind it. Numbers built before 1.8.0
   * have no such block and keep the chip they had.
   */
  function sinceChip(key, now, prev) {
    var S = DATA.since, W = DATA.since_words;
    if (S === undefined) return deltaChip(now, prev);
    if (!S || !isLatest()) return null;
    // this year's own move, then any other year whose same number moved, each named with its own amount
    var move = C.sinceMove(S, key, state.year);
    if (move === null) return null;
    var same = amt(Math.abs(move)) === amt(0), vals = { amount: amt(Math.abs(move)), date: shortDate(S.from) };
    var others = C.sinceOthers(S, key, state.year).filter(function (o) { return amt(Math.abs(o.move)) !== amt(0); }).map(function (o) { return fill(o.move > 0 ? W.chip_other_up : W.chip_other_down, { year: o.y, amount: amt(Math.abs(o.move)) }); }).join("");
    return el("button", { type: "button", class: "delta sincechip" + (same ? "" : move > 0 ? " up" : " down"), "data-since": key, "data-v": move, title: W.title, onclick: function () { state.drill = { since: key }; render(); } },
      same ? null : el("span", { class: "tri", "aria-hidden": "true", text: move > 0 ? "▲" : "▼" }), fill(same ? W.chip_same : move > 0 ? W.chip_up : W.chip_down, vals) + others);
  }
  function pacePill(p, short) {
    if (!p || p.status === "no goal") return el("span", { class: "pill plain", text: p && p.budget ? "No budget set" : "No goal set" });
    if (p.status === "no data") return el("span", { class: "pill plain", text: "No data yet" });
    // past the whole year's number: a budget that is used up, or a goal that is already met
    if (p.past !== undefined && p.past !== null && p.spend) return el("span", { class: "pill bad", title: "More has been spent than the budget for the whole year", text: (short ? "Over budget by " : "Over the year's budget by ") + amt(p.past) });
    if (p.past !== undefined && p.past !== null) return el("span", { class: "pill good", title: "The goal for the whole year is already met", text: (short ? "Past goal by " : "Past the year's goal by ") + amt(p.past) });
    var cls = p.status === "behind" ? "bad" : p.status === "ahead" ? "good" : "plain";
    var words = p.spend ? ["Over pace by ", "Under pace by ", " over)"] : ["Behind by ", "Ahead by ", " short)"];
    var text = p.status === "behind" ? words[0] + amt(-p.diff) : p.status === "ahead" ? words[1] + amt(p.diff) : (p.diff < 0 && amt(-p.diff) !== amt(0) ? "On pace (" + amt(-p.diff) + words[2] : "On pace");
    return el("span", { class: "pill " + cls, text: text });
  }
  function toggle(options, current, pick) {
    return el("div", { class: "toggle", role: "group" }, options.map(function (o) {
      return el("button", { type: "button", class: o[0] === current ? "on" : null, "aria-pressed": o[0] === current ? "true" : "false", onclick: function () { pick(o[0]); } }, o[1]);
    }));
  }
  function monthToggle() {
    var picks = [["y", "Year"], ["m", "By month"]].concat(hasWindow() ? [["w", PER.rules.words.pick]] : []);
    return toggle(picks, winOn() ? "w" : state.byMonth ? "m" : "y", function (v) { state.byMonth = v === "m"; state.win = v === "w"; render(); });
  }
  function monthHead() { return MONTHS.map(function (m) { return th(m, true); }); }
  /** One cell per month. With quiet, a month where nothing happened is left empty instead of showing a column of zeros. */
  function monthCells(arr, quiet) { return arr.map(function (v) { var td = num(v, { blank: false }); if (quiet && v === 0) { td.textContent = ""; td.classList.add("nothing"); } return td; }); }
  function monthsOf(lines) { var out = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; lines.forEach(function (t) { out[Number(t.d.slice(5, 7)) - 1] += t.v; }); return out; }
  function monthsWithData(y) { return parseInt(y.through.slice(5, 7), 10); }
  function sum(arr) { return C.cumulative(arr).pop() || 0; }

  /**
   * A card with a graph of one or more lines by month, and the same numbers as a table.
   * o: series [{name, color, values}], goal (cents for the year, or null), goalWord ("Goal" or "Budget"), modes, note
   */
  function trendCard(id, title, y, o) {
    var modes = o.modes || ["run", "month", "table"], mode = modes.indexOf(state.chart[id]) !== -1 ? state.chart[id] : (o.first || modes[0]), upto = monthsWithData(y);
    // a line dated after the last bank line's month still counts in the totals, so the graph runs on to it
    o.series.forEach(function (sr) { sr.values.forEach(function (v, i) { if (v && i + 1 > upto) upto = i + 1; }); });
    var names = { run: "Running total", month: "Each month", table: "Table" }, word = o.goalWord || "Goal", body;
    var last = new Date(Number(y.through.slice(0, 4)), Number(y.through.slice(5, 7)), 0).getDate(), day = Number(y.through.slice(8, 10));
    var partial = upto === monthsWithData(y) && day < last ? "(through " + Number(y.through.slice(5, 7)) + "/" + day + ")" : "";
    var hasGoal = o.goal !== null && o.goal !== undefined;
    if (mode === "table") {
      var one = o.series.length === 1, runs = o.series.map(function (sr) { return C.cumulative(sr.values, upto); });
      var rows = MONTHS.slice(0, upto).map(function (m, i) {
        return el("tr", null, el("td", { text: m }), o.series.map(function (sr) { return num(sr.values[i]); }), one ? num(runs[0][i]) : null);
      });
      rows.push(el("tr", { class: "total" }, el("td", { text: "Year so far" }), o.series.map(function (sr, si) { return num(runs[si][upto - 1] || 0); }), one ? el("td") : null));
      body = el("div", { class: "chart-table" }, table("tight", [th("Month")].concat(o.series.map(function (sr) { return th(sr.name, true); }), one ? [th("Running total", true)] : []), rows));
    } else {
      body = X.chart({ kind: mode === "run" ? "lines" : "columns", labels: MONTHS, upto: upto, fmt: amt, title: title + ", " + state.year, period: state.year, partial: partial, height: (o.height || 210) - (window.innerHeight < 860 ? 40 : 0),
        series: o.series.map(function (sr) { return { name: sr.name, color: sr.color, signed: o.series.length === 1 && mode !== "run" && !o.heights, values: mode === "run" ? C.cumulative(sr.values, upto) : sr.values }; }),
        ref: !hasGoal ? null : mode === "run" ? { label: word + " pace", values: C.paceLine(o.goal, 12) } : { label: word + " per month", value: C.paceLine(o.goal, 12)[0] } });
    }
    return card(null, null, el("div", { class: "bar" }, el("h3", { text: title }), el("span", { class: "spacer" }),
      toggle(modes.map(function (m) { return [m, names[m]]; }), mode, function (m) { state.chart[id] = m; render(); })), body,
      partial && mode !== "run" ? el("p", { class: "note", text: MONTHS[upto - 1] + " is not a full month yet: through " + C.usDate(y.through) + "." }) : null, o.note ? el("p", { class: "note", text: o.note }) : null);
  }

  // ---------------------------------------------------------------- drill-down
  function openLines(title, lines, groupBy, crumb) {
    state.drill = { title: title, lines: lines, groupBy: groupBy || "category", picked: null, crumb: crumb || null };
    render();
  }
  var FROM_QUICKEN = "Lines from Quicken";
  function openMeasure(key, inWindow) {
    var lines = (inWindow ? winLines() : yearLines()).filter(function (t) { return t.k.indexOf(key) !== -1; });
    openLines(DATA.labels.measures[key] + (inWindow ? winWord() : ""), lines, key === "investment_income" || key === "capital_gain_distributions" ? "account" : "category", inWindow ? FROM_QUICKEN : null);
  }
  function lineTable(lines, sortId) {
    var sorted = lines.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
    return table("tight", [th("Date"), th("Account"), th("Payee"), th("Category"), th("Tag"), th("Amount", true)],
      sorted.map(function (t) {
        return el("tr", null, dateTd(t.d), el("td", { class: "clip", title: t.a, text: t.a }), el("td", { text: t.p || t.m || "" }), el("td", { class: "clip", title: t.c || "", text: t.c || "No category" }), el("td", { class: "clip", title: t.t || "", text: t.t || "" }), num(t.v));
      }).concat([el("tr", { class: "total" }, el("td", { colspan: "5", text: plural(sorted.length, "line", "lines") }), num(C.sumLines(sorted)))]), sortId);
  }
  function drillPanel() {
    var d = state.drill;
    if (!d) return null;
    if (d.since) return sincePanel(d.since);
    var keyFn = d.groupBy === "account" ? function (t) { return t.a; } : function (t) { return t.c || "No category"; };
    var groups = C.groupLines(d.lines, keyFn);
    var shown = d.picked === null ? d.lines : d.lines.filter(function (t) { return keyFn(t) === d.picked; });
    var crumbs = el("div", { class: "crumbs" });
    if (d.picked !== null) {
      add(crumbs, el("button", { type: "button", onclick: function () { d.picked = null; render(); } }, "‹ " + d.title));
    } else add(crumbs, d.crumb || state.year + ", lines from Quicken");
    var body;
    if (d.picked === null && groups.length > 1) {
      body = [table(null, [th(d.groupBy === "account" ? "Account" : "Category"), th("Lines", true), th("Amount", true)],
        groups.map(function (g) {
          return el("tr", { class: "click", onclick: function () { d.picked = g.key; render(); } }, el("td", null, g.key, more()), cnt(g.count), num(g.total));
        }).concat([el("tr", { class: "total" }, el("td", { text: "Total" }), cnt(d.lines.length), num(C.sumLines(d.lines)))]), "drill-groups"),
        null];
    } else body = lineTable(shown, "drill-lines");
    var total = C.sumLines(shown);
    if (d.math) return el("aside", { class: "drill" },
      el("header", null, el("button", { type: "button", class: "close", onclick: function () { state.drill = null; render(); } }, "Close"),
        el("div", { class: "crumbs", text: "The math, then the lines from Quicken behind it" }), el("h2", { text: d.title })),
      el("div", { class: "scroll" }, d.math, d.lines.length ? [el("h4", { text: plural(d.lines.length, "line", "lines") + " from Quicken" }), lineTable(d.lines, "drill-lines")] : el("p", { class: "note", text: "No Quicken lines are behind this one." })));
    return el("aside", { class: "drill" },
      el("header", null, el("button", { type: "button", class: "close", onclick: function () { state.drill = null; render(); } }, "Close"),
        el("button", { type: "button", class: "close save", "data-save": "lines", onclick: function () { saveLines(shown, "lines"); } }, "Save as CSV"), crumbs,
        el("h2", { text: d.picked === null ? d.title : d.picked }), el("div", { class: "sum", "data-v": total, title: exact(total), text: amt(total) })),
      el("div", { class: "scroll" }, body));
  }

  // ---------------------------------------------------------------- goal helpers
  function goalLine(key, label, actual, year) {
    var g = planGoal(year, key) || C.goalFor(store, year, key, defaultsFor(year));
    if (g.source === "last year" && (key === "savings" || key === "personal")) g = { cents: null, source: "none" };      // these two follow the plan, never last year's number
    var data = DATA.years[year];
    var fraction = data ? C.yearFraction(data.through, parseInt(year, 10)) : 0;
    var p = C.pace(g.cents, actual === undefined || actual === null ? 0 : actual, fraction, DATA.goal_rules.flag);
    var rule = DATA.goal_rules.lines.filter(function (r) { return r.key === key; })[0] || (key.indexOf("spend:") === 0 ? DATA.goal_rules.budget_lines : {});
    p.spend = rule.usual_sign === "minus"; p.budget = key.indexOf("spend:") === 0;
    var a = actual === undefined || actual === null ? 0 : actual;
    p.past = !data || g.cents === null || g.cents === 0 || p.status === "no data" ? null : p.spend && g.cents < 0 && a < g.cents ? g.cents - a : !p.spend && g.cents > 0 && a > g.cents ? a - g.cents : null;      // a budget used up, or a goal already met
    return { key: key, label: label, goal: g, actual: data ? actual : null, pace: p, fraction: fraction };
  }
  function paceCell(p, short) { return el("td", { "data-v": p && typeof p.diff === "number" ? p.diff : null }, pacePill(p, short)); }
  /** How far along a goal is. The mark shows where the year says it should be by now. */
  function meter(line) {
    var g = line.goal.cents, a = line.actual;
    if (g === null || g === 0 || a === null || a === undefined || (a < 0) !== (g < 0) && a !== 0) return el("div", { class: "meter none" });
    var share = a / g, over = line.pace.spend && line.pace.past !== null && line.pace.past !== undefined, behind = line.pace.status === "behind" || over;
    return el("div", { class: "meter" + (behind ? " behind" : "") + (over ? " over" : ""), title: (share > 9.99 ? "More than 999%" : C.percent(share, 0)) + " of the " + (line.pace.spend ? "budget" : "goal") + " for the year. Expected so far: " + amt(line.pace.expected) + "." },
      el("div", { class: "fill", style: "width:" + pct(share) }), el("div", { class: "mark", style: "left:" + pct(line.fraction) }));
  }

  // ---------------------------------------------------------------- tabs
  function noData(what) {
    return card(null, null, el("p", { text: "No " + state.year + " data yet. You can plan the year now." }),
      el("div", { class: "bar" }, el("button", { type: "button", onclick: function () { go("goals"); } }, "Open Goals")));
  }
  function incomeOf(M) { return sum([M.net_pay.total, M.other_income.total, M.rental_net.total, M.investment_income.total]); }
  /** Something explained only when it is picked. body: a function that gives what opens. */
  function fold(id, label, body) {
    var open = !!state.open[id];
    return el("div", { class: "foldbox" + (open ? " open" : "") }, el("button", { type: "button", class: "fold", "data-fold": id, "aria-expanded": open ? "true" : "false", onclick: function () { state.open[id] = !open; render(); } }, caret(open), label),
      open ? el("div", { class: "foldbody" }, body()) : null);
  }
  function para(text) { return text ? el("p", { text: text }) : null; }
  function linesOf(ix) { return ix.map(function (i) { return DATA.tx[i]; }); }
  /** A row that opens its bank lines. */
  function lineRow(cells, title, lines, cls) {
    if (!lines || !lines.length) return el("tr", { class: cls || null }, cells);
    var o = opener(function () { openLines(title, lines, "category"); });
    o.class = "click" + (cls ? " " + cls : "");
    return el("tr", o, cells);
  }
  // ---------------------------------------------------------------- the pieces every tab is built from
  /** The same, with the cards of one row made equally tall. */
  function row() { var g = grid.apply(null, arguments); g.classList.add("fit"); return g; }
  function grid() { var g = el("div", { class: "grid" }); for (var i = 0; i < arguments.length; i++) add(g, arguments[i]); return g; }
  /** A column of a grid, n of 12 wide. */
  function col(n) { var c = el("div", { class: "col s" + n }); for (var i = 1; i < arguments.length; i++) add(c, arguments[i]); return c; }
  /** A grid whose columns go one under the other on a screen too narrow for them side by side (the budget table needs the room). */
  function stackNarrow(g, on) { if (on) g.classList.add("stack-narrow"); return g; }
  function signed(cents) { return (cents > 0 && amt(cents) !== amt(0) ? "+" : "") + amt(cents); }
  function shortDate(iso) { return C.usDate(iso).replace(/\/\d{4}$/, ""); }
  function goBtn(text, tab, set) { return el("button", { type: "button", class: "linkbtn golink", onclick: function () { if (set) set(); go(tab); } }, text); }
  function cardHead(title, extra) { return el("div", { class: "bar cardhead" }, el("h3", { text: title }), el("span", { class: "spacer" }), extra || null); }
  /** The key numbers at the top of a tab: the one that matters most, then the ones beside it. */
  function keyRow(main, others) {
    var missing = main.v === null || main.v === undefined;
    return el("div", { class: "headline keys" }, el("div", { class: "key-main" }, el("h2", { text: main.l }),
      el("div", { class: "hl-row" }, el("span", { class: "hero" + (missing ? " missing" : ""), title: main.raw ? null : exact(main.v), text: missing ? main.none || "not on file" : main.raw || amt(main.v) }), main.side ? el("span", { class: "hero-side" }, main.side) : null),
      main.pills && flatten(main.pills).length ? el("div", { class: "hl-row pills" }, main.pills) : null), others || null);
  }
  function tileBox(label, value, foot, open, title, cls) {
    return el(open ? "button" : "div", { type: open ? "button" : null, class: "tile" + (open ? "" : " still") + (cls ? " " + cls : ""), onclick: open || null }, el("span", { class: "tile-label" }, label), el("span", { class: "tile-value", title: title || null, text: value }), foot ? el("span", { class: "tile-foot" }, typeof foot === "string" ? el("span", { class: "delta", text: foot }) : foot) : null);
  }
  /** The year-end estimate with the waiting money that is switched on. Every tab reads it from here, so no two can disagree. */
  function estimate(y) { return y ? C.estimateOf(y.year_end, extra.count) : null; }
  function endText(y) {
    var E = estimate(y);
    return !E ? null : E.state === "ok" ? "about " + amt(E.about) + " by 12/31" + (E.on.length ? ", with waiting money" : "") : "year-end estimate from " + shortDate(E.from);
  }
  /** What savings is held against: the goal you typed, or else the plan on the Goals tab once every line of it is set. */
  function savingsPill(y, g) {
    var E = estimate(y), goal = g.goal.cents;
    if (goal === null) return null;
    if (!E || E.state !== "ok") return pacePill(g.pace);
    var off = C.aboutCents(E.about - goal), word = g.goal.source === "plan" ? " your plan" : " your goal";
    return el("span", { class: "pill " + (off < 0 ? "bad" : "good"), text: off < 0 ? "Heading for about " + amt(-off) + " under" + word : off ? "Heading for about " + amt(off) + " over" + word : "Heading for" + word });
  }
  function insightCards() {
    var list = (DATA.insights && DATA.insights.items) || [];
    if (!list.length) return null;
    return el("div", { class: "tiles three insights" }, list.map(function (it) {
      return el("div", { class: "card insight", "data-insight": it.id }, el("h3", { text: it.title }), el("div", { class: "insight-big", text: it.big }), fold("insight:" + it.id, "Why", function () { return it.why.map(para); }));
    }));
  }
  var ONE_VIEW = ["goals", "worth", "actions", "how"];      // tabs that are not about the year picked at the top: Goals has a switch of its own
  function isLatest() { return state.year === String(DATA.meta.last_year); }
  /** Short, tagged lines on what a tab is made of: from Quicken, from outside, an estimate, Claude's reading, or typed. */
  function aboutTab() {
    var T = DATA.tabs, lines = T && T.tabs[state.tab], id = "about:" + state.tab;
    if (!lines || !state.open[id]) return null;
    return el("div", { class: "card about", "data-about": state.tab }, lines.map(function (x) { return el("div", { class: "about-line" }, tagPill(x.t), el("span", { text: x.text })); }));
  }
  function tagPill(t) { var g = DATA.tabs.tags[t]; return el("span", { class: "tag " + t, title: g.means, text: g.l }); }

  /** The steps of an update, so nobody has to remember them. */
  function processStrip() {
    var P = DATA.tabs && DATA.tabs.process, m = DATA.meta;
    if (!P) return null;
    var shut = !!(extra.hide.process && extra.hide.process.on);
    var last = { pull: m.pull_as_of ? "Last one " + shortDate(m.pull_as_of) : "", update: "Quicken through " + shortDate(m.export_last_date), approve: "", hub: "Last built " + shortDate(m.built_at.slice(0, 10)) };
    // each step says what to type and where, in one line; what Claude does with it shows when the mouse rests on it
    var head = el("button", { type: "button", class: "fold", "data-fold": "process", "aria-expanded": shut ? "false" : "true", onclick: function () { setMore("hide", "process", { on: !shut }); render(); } }, caret(!shut), P.title);
    return el("div", { class: "card process" + (shut ? " shut" : "") }, head, shut ? null : el("ol", { class: "steps" }, P.steps.map(function (s, i) {
      return el("li", { class: "step", title: s.then }, el("span", { class: "step-n", text: String(i + 1) }), el("div", null, el("div", null, el("b", { text: s.l }), s.say ? el("span", { class: "say", text: "\u201c" + s.say + "\u201d" }) : null, last[s.key] ? el("span", { class: "step-last", text: last[s.key] }) : null), el("div", { class: "step-where", text: s.where })));
    })));
  }

  // ---------------------------------------------------------------- overview
  function tabOverview() {
    var y = yd();
    if (!y) return noData("The overview");
    var V = y.views, M = y.measures, B = y.blocks, latest = isLatest(), W = latest ? worthNow() : null, E = estimate(y), one = B ? blockOf(B, "one").v : null;
    var sg = goalLine("savings", "Savings", V.savings.total, state.year), F = flagList(), acts = F.act.length, asks = F.ask.length;
    var other = M.investment_income.total + (M.investment_costs ? M.investment_costs.total : 0) + M.business_other.total;
    var steps = [{ label: "Pay and other", v: M.net_pay.total + M.other_income.total }, { label: "Rentals", v: M.rental_net.total }, { label: "Net dividends", v: other }, { label: "Spending", v: M.personal.total }, { label: "Home", v: M.holding_costs.total }, { label: "Savings", to: V.savings.total }];
    if (E && E.state === "ok") steps.push({ label: "To come", v: E.to_come }, { label: "At 12/31", to: E.exact, text: "about " + amt(E.about) });
    return [latest ? processStrip() : null,
      keyRow({ l: DATA.labels.views.savings.label + ", " + state.year + soFar(), v: V.savings.total, side: endText(y), pills: [savingsPill(y, sg), sinceChip("savings", V.savings.total, prevView("savings")), lastYearNote("views", "savings")] }, [
        !W ? null : tileBox(W.label, amt(W.v), "own " + amt(W.worth) + ", owe " + amt(-W.owed), function () { go("worth"); }, exact(W.v)),
        tileBox("Personal spending", amt(-M.personal.total), [one === null ? null : el("span", { class: "delta", text: amt(one) + " of it one-offs" }), lastYearNote("measures", "personal", true)], function () { go("spending"); }, exact(-M.personal.total)),
        tileBox("Rentals, after mortgages", amt(M.rental_net.total), [el("span", { class: "delta", text: "before mortgages " + amt(sum(y.rental.before_mortgage)) }), lastYearNote("measures", "rental_net")], function () { go("realestate"); }, exact(M.rental_net.total)),
        !latest || !DATA.flags ? null : tileBox("To act on", String(acts), asks ? plural(asks, "question", "questions") + " for you" : "nothing to answer", function () { go("actions"); }, null, acts ? "alert" : "")]),
      row(col(W ? 5 : 7, flowCard(y, steps)),
        !W ? null : col(4, card(null, null, cardHead("Net worth by area", goBtn("Open", "worth")), worthRing(W, 176))),
        col(W ? 3 : 5, needsCard(F))),
      row(col(4, spendingCard(y)), col(4, realCard(y)), col(4, latest ? comingCard() : trendCard("overview", "Savings through the year", y, { series: [{ name: "Savings", color: X.colors.blue, values: V.savings.months }], goal: sg.goal.cents }))),
      latest ? insightCards() : null
    ];
  }
  /**
   * The Overview's main graph. With two years loaded it has a pick: the year from pay to year end, or a bar for each of the
   * last 12 months. A click on a bar opens that month's lines.
   */
  function flowCard(y, steps) {
    var flow = function () { return X.steps({ title: "From pay to savings, " + state.year, steps: steps, fmt: amt, height: 224 }); };
    if (!hasWindow()) return card(null, null, cardHead("Savings: from pay to year end", goBtn("Open", "savings")), flow());
    var words = PER.rules.words, pick = state.card12 || C.opensOn(PER, y.through);
    var head = cardHead(pick === "last12" ? words.pick : "Savings", [toggle([["year", words.year_pick], ["last12", words.pick]], pick, function (v) { state.card12 = v; render(); }), goBtn("Open", "savings")]);
    head.setAttribute("data-card12", pick);
    if (pick !== "last12") return named("flow", card(null, null, head, flow()));
    var keys = words.measures, key = keys.some(function (k) { return k[0] === state.cardKey; }) ? state.cardKey : keys[0][0], name = keys.filter(function (k) { return k[0] === key; })[0][1];
    var isView = !!WIN.views[key], src = (isView ? WIN.views : WIN.measures)[key], spent = key === "personal", parts = isView ? y.views[key].parts : [key];
    function mine(t) { return parts.some(function (k) { return t.k.indexOf(k) !== -1; }); }
    var graph = X.chart({ kind: "columns", labels: WIN.months.map(function (m) { return MONTHS[Number(m.slice(5, 7)) - 1]; }), titles: WIN.months.map(function (m, i) { return C.monthTitle(m) + (WIN.part_day && i === WIN.months.length - 1 ? " (through " + shortDate(WIN.to) + ")" : ""); }),
      upto: WIN.months.length, fmt: amt, title: name + winWord(), height: 190 - (window.innerHeight < 860 ? 30 : 0),
      series: [{ name: spent ? "Spent" : name, color: spent ? X.colors.orange : X.colors.blue, signed: !spent, values: spent ? C.flip(src.months) : src.months }],
      open: function (j) { openLines(name + ", " + C.monthTitle(WIN.months[j]), winLines(mine, j), "category", FROM_QUICKEN); } });
    graph.setAttribute("data-values", src.months.join(","));
    return named("flow", card(null, null, head, el("div", { class: "bar winbar" }, toggle(keys, key, function (v) { state.cardKey = v; render(); }), el("span", { class: "spacer" }),
      el("span", { class: "delta", "data-win-total": src.total, title: exact(spent ? -src.total : src.total), text: "12 months to " + shortDate(WIN.to) + ": " + amt(spent ? -src.total : src.total) })), graph));
  }
  function blockOf(B, key) { return B.blocks.filter(function (b) { return b.key === key; })[0]; }
  /** What to act on first, and the one change worth the most. */
  function needsCard(F) {
    var recs = REC && isLatest() ? recView() : null, best = !recs ? null : recs.items.filter(function (it) { return recs.state[it.id].state === "open" && it.ranked && !it.under && !it.heading && it.kind !== "once"; })[0];
    return card(null, null, cardHead("Needs you", goBtn("Open", "actions")), !F.act.length && !F.ask.length ? el("p", { class: "note", text: "Nothing right now." }) : null,
      el("ul", { class: "plain needs" }, F.act.slice(0, 4).map(function (f) { return el("li", { class: "click", onclick: function () { go("actions"); } }, el("span", { class: "dot bad", "aria-hidden": "true" }), el("span", { text: f.title })); }),
        F.look.length ? el("li", { class: "click", onclick: function () { go("actions"); } }, el("span", { class: "dot warn", "aria-hidden": "true" }), el("span", { text: plural(F.look.length, "more thing", "more things") + " worth a look" })) : null,
        F.ask.length ? el("li", { class: "click", onclick: function () { go("actions"); } }, el("span", { class: "dot ask", "aria-hidden": "true" }), el("span", { text: plural(F.ask.length, "question", "questions") + " only you can answer" })) : null,
        best ? el("li", { class: "click advice", onclick: function () { go("actions"); } }, el("span", { class: "dot good", "aria-hidden": "true" }), el("span", null, best.do + " ", el("b", { text: (best.up_to ? "up to " : "") + amt(best.amount) + " " + kindText(best) }))) : null));
  }
  function spendingCard(y) {
    var list = y.spending.filter(function (s) { return s.total < 0; }), top = list.slice(0, 5), rest = y.measures.personal.total - sum(top.map(function (s) { return s.total; })), big = Math.max.apply(null, [1].concat(top.map(function (s) { return -s.total; })));
    return card(null, null, cardHead("Spending", goBtn("Open", "spending")), table("bars tight", [], top.map(function (s) { return el("tr", { class: "click", onclick: function () { state.open["spend:" + s.name] = true; go("spending"); } }, el("td", { text: s.name }), barTd(0, -s.total, 0, big, "out"), num(-s.total)); })
      .concat([el("tr", null, el("td", { text: "Everything else" }), el("td"), num(-rest)), el("tr", { class: "total" }, el("td", { text: "Total" }), el("td"), num(-y.measures.personal.total))])));
  }
  function realCard(y) {
    var R = y.rental, props = R.columns.slice(0, -1), W = R.mortgage_watch || { by_property: {} }, D = y.development, main = (DATA.projects || []).filter(function (p) { return p.draws; })[0];
    return card(null, null, cardHead("Real estate", goBtn("Open", "realestate")), table("tight", [th("Rental"), th("Before mortgage", true), th("After it", true)], props.map(function (p, i) {
        var w = W.by_property[p];
        return el("tr", { class: "click", onclick: function () { state.re = "rental"; go("realestate"); } }, el("td", null, p, w && w.missing.length ? el("span", { class: "pill warn", text: "no " + monthNames(w.missing) + " mortgage" }) : null), num(R.before_mortgage[i]), num(R.net[i]));
      }).concat([el("tr", { class: "total" }, el("td", { text: "Rentals" }), num(sum(R.before_mortgage)), num(y.measures.rental_net.total))])),
      !main || !isLatest() ? null : table("tight gap", [th("Development"), th("Loan draws", true), th("Your money", true)], [el("tr", { class: "click", onclick: function () { state.re = "development"; go("realestate"); } }, el("td", null, main.l + ", to date", more()), num(main.draws), num(main.own))]),
      isLatest() || !D ? null : table("tight gap", [th("Development"), th("Loan draws", true), th("Your money", true)], [el("tr", null, el("td", { text: state.year }), num(D.draws), num(D.own_money))]));
  }
  /** What should post next, by the dates of your own past bills. */
  function comingCard() {
    var D = DATA.due;
    if (!D) return null;
    var list = D.items.map(function (x) { return { d: x.d, l: x.l, v: x.v, late: x.late }; }).concat(D.renewals.map(function (x) { return { d: x.d, l: x.l, v: x.v, late: x.late, sub: true }; }));
    list.sort(function (a, b) { return (b.late ? 1 : 0) - (a.late ? 1 : 0) || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0); });
    // what is dated before today and is not in Quicken should have posted by now: it is listed first, under its own heading
    var today = todayIso(), parts = C.splitDue(list, today);
    // shut, the card has six rows, or five under two headings: each list gets its share, so a long list of what should have posted never hides what is coming
    var open = !!state.open.coming, room = parts.before.length && parts.coming.length ? 5 : 6, share = C.dueShown(parts.before.length, parts.coming.length, room), early = open ? parts.before : parts.before.slice(0, share.before), later = open ? parts.coming : parts.coming.slice(0, share.coming);
    function rowOf(x) {
      return el("tr", { "data-due": x.d < today ? "before" : "coming" }, el("td", { class: "date", "data-s": x.d, text: shortDate(x.d) }), el("td", null, x.l, x.late ? el("span", { class: "pill bad", text: "late" }) : x.sub ? el("span", { class: "pill plain", text: "renews" }) : null), num(x.v));
    }
    function head(text, shown, of) { return el("tr", { class: "fixed duehead" }, el("td", { colspan: "3" }, text, shown < of ? el("span", { class: "hint", "data-cut": of, text: shown + " of " + of }) : null)); }
    var rows = !early.length ? later.map(rowOf) : [head("Should have posted by " + shortDate(C.addDays(today, -1)), early.length, parts.before.length), early.map(rowOf), later.length ? [head("Coming up", later.length, parts.coming.length), later.map(rowOf)] : null];
    return card(null, null, cardHead("Coming up", el("span", { class: "tag estimate", title: "Not in Quicken yet as of " + C.usDate(DATA.meta.export_last_date) + ".", text: "Estimate" })), !list.length ? el("p", { class: "note", text: "Nothing in the next weeks." }) : table("tight coming", [], rows), open || list.length > early.length + later.length ? el("button", { type: "button", class: "linkbtn", "data-more": "coming", onclick: function () { state.open.coming = !open; render(); } }, open ? "Show fewer" : "Show all " + list.length + ", to " + shortDate(D.to)) : null);
  }

  // ---------------------------------------------------------------- net worth
  var AREA_COLORS = { home: "#257de0", project: "#f47230", securities: "#00a383", retirement: "#6f55d9", other: "#d99a00", cash: "#c2407a", all: "#257de0", debts: "#b9c0ca" };
  function todayIso() { var t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); }
  function worthNow() { return DATA.worth ? C.worthView(DATA.worth, extra, todayIso()) : null; }
  /** The ring of what you own by area, and beside it the same amounts as a list. Debts have no slice: they are taken off below. */
  function worthRing(W, size) {
    function open(a) { return function () { state.open["area:" + a.key] = true; go("worth"); }; }
    var all = sum(W.areas.map(function (a) { return a.v; }));
    return el("div", { class: "ringbox" }, X.ring({ title: "Net worth by area", size: size, fmt: amt, big: amt(W.v), small: "net worth", slices: W.areas.map(function (a) { return { name: a.l, v: a.v, color: AREA_COLORS[a.key] || AREA_COLORS.debts, open: open(a) }; }) }),
      el("table", { class: "tight ringlist" }, el("tbody", null, W.areas.map(function (a) { return el("tr", { class: "click", onclick: open(a) }, el("td", null, el("span", { class: "legend-key sq", style: "background:" + (AREA_COLORS[a.key] || AREA_COLORS.debts) }), a.l), num(a.v), cnt(a.v, C.percent(a.v / all, a.v / all < 0.1 ? 1 : 0))); }),
        W.less.map(function (a) { return el("tr", { class: "click", onclick: open(a) }, el("td", null, el("span", { class: "legend-key sq hollow" }), "Less " + a.l.toLowerCase()), num(a.v), el("td")); }),
        el("tr", { class: "total" }, el("td", { text: W.label }), num(W.v), el("td")))));
  }
  function setMore(part, key, value) { value.at = new Date().toISOString(); extra[part][key] = value; saveMore(); }
  function moneyBox(o) {
    var msg = el("div", { class: "msg" }), box = el("input", { type: "text", inputmode: "decimal", class: "goal", value: o.value === null || o.value === undefined ? "" : amt(o.value), placeholder: o.placeholder || "0", "aria-label": o.label, title: exact(o.value), "data-box": o.id,
      onfocus: function () { box.select(); }, onkeydown: function (e) { if (e.key === "Enter") box.blur(); }, onchange: function () {
        var r = C.checkGoal(box.value, null, DATA.goal_rules.typed_number_limits, "", amt);
        if (!r.ok || r.cents < 0) { box.className = "goal badinput"; msg.className = "msg bad"; msg.textContent = r.ok ? "Type it without a minus." : r.problem; return; }
        o.save(r.cents);
      } });
    return [box, msg];
  }
  function dateBox(label, value, save) { var b = el("input", { type: "date", class: "buy", value: value, "aria-label": label, onchange: function () { save(b.value); } }); return b; }
  function changeWorth(id, patch) {
    extra.worth = extra.worth.map(function (w) { if (w.id !== id) return w; var q = {}; Object.keys(w).forEach(function (k) { q[k] = w[k]; }); Object.keys(patch).forEach(function (k) { q[k] = patch[k]; }); q.at = new Date().toISOString(); return q; });
    saveMore(); scheduleRender();
  }
  /** Where you add what Quicken does not have: a 401(k), an HSA, a car, something you owe. */
  function addWorthCard() {
    var kinds = DATA.worth.kinds;
    if (!kinds) return null;
    var list = extra.worth.filter(function (w) { return !w.gone; });
    var rows = list.map(function (w, i) {
      var n = i + 1, kind = el("select", { class: "buy", "aria-label": "Kind, item " + n, onchange: function () { changeWorth(w.id, { kind: kind.value }); } }, kinds.map(function (k) { return el("option", { value: k.key, selected: k.key === w.kind }, k.l); }));
      var name = el("input", { type: "text", class: "buy what", value: w.l, placeholder: "Name, like Fidelity 401(k)", "aria-label": "Name, item " + n, onchange: function () { changeWorth(w.id, { l: name.value.trim() }); }, onkeydown: function (e) { if (e.key === "Enter") name.blur(); } });
      var old = w.asof && DATA.worth.typed_old_after_days && C.ageDays(w.asof, todayIso()) > DATA.worth.typed_old_after_days;
      return el("tr", { "data-typed": w.id }, el("td", null, kind), el("td", null, name), el("td", { class: "num" }, moneyBox({ id: "worth", value: w.v || null, label: "Value, item " + n, save: function (v) { changeWorth(w.id, { v: v || 0, asof: todayIso() }); } })), el("td", null, dateBox("As of, item " + n, w.asof, function (d) { changeWorth(w.id, { asof: d }); }), old ? el("span", { class: "pill warn", text: "update it" }) : null),
        el("td", null, el("button", { type: "button", class: "linkbtn", "aria-label": "Remove item " + n, onclick: function () { var before = JSON.stringify(extra); changeWorth(w.id, { gone: true }); offerUndo({ label: "Item removed", more: before }); } }, "remove")));
    });
    return el("div", { class: "card addworth" }, cardHead("Add an account or item", el("span", { class: "tag typed", text: "You typed it" })),
      rows.length ? table("tight buys", [th("Kind"), th("Name"), th("Value", true), th("As of"), th("")], rows) : el("p", { class: "note", text: "What Quicken does not have. It counts once you type a value." }),
      el("div", { class: "bar more-bar" }, kinds.slice(0, 3).concat(kinds.slice(-1)).map(function (k) { return el("button", { type: "button", "data-add": k.key, onclick: function () { addWorth(k.key); } }, "Add " + (k.owed ? "a debt" : k.l)); }), el("button", { type: "button", "data-add": "worth", onclick: function () { addWorth("thing"); } }, "Add something else")),
      el("p", { class: "note", text: "Kept in this browser. A goals file backs it up." }));
  }
  function addWorth(kind) {
    var k = DATA.worth.kinds.filter(function (x) { return x.key === kind; })[0];
    extra.worth.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), kind: kind, l: k.key === "thing" || k.owed ? "" : k.l, v: 0, asof: todayIso(), at: new Date().toISOString(), gone: false }); saveMore(); render();
    var boxes = document.querySelectorAll(kind === "thing" || k.owed ? '.addworth input.what' : '.addworth input[data-box="worth"]'); if (boxes.length) boxes[boxes.length - 1].focus();
  }
  function tabWorth() {
    if (!DATA.worth) return card(null, null, el("p", { text: "Fills in after the next refresh of the numbers." }));
    var D = DATA.worth, W = worthNow(), rows = [], homes = D.homes;
    function dash() { return el("td", { class: "num nothing", text: "" }); }
    W.sections.forEach(function (sec) {
      rows.push(el("tr", { class: "secrow", "data-area": sec.key }, el("td", { colspan: "3" }, el("span", { class: "legend-key sq", style: "background:" + (AREA_COLORS[sec.key] || AREA_COLORS.debts) }), sec.l), num(sec.v), el("td")));
      sec.rows.forEach(function (r) {
        var home = r.group === "home" || r.group === "rentals" ? homes.filter(function (h) { return r.l.indexOf(h.l) === 0; })[0] : null, id = "worth:" + r.key, canOpen = home || (r.items && r.items.length > 1), open = canOpen && (state.open[id] === undefined ? sec.key === "securities" : state.open[id]);
        var attrs = canOpen ? opener(function () { state.open[id] = !open; render(); }) : {};
        attrs.class = (canOpen ? "click" : "") + (open ? " opened" : "") + (r.counted ? "" : " notin"); attrs["data-worth"] = r.key;
        var needs = r.needs === "loan" && !r.loan_typed;
        rows.push(el("tr", attrs, el("td", { "data-s": r.l }, canOpen ? caret(open) : el("span", { class: "caret" }), r.l, r.typed ? el("span", { class: "tag typed", text: r.kind === r.l ? "typed" : r.kind + ", typed" }) : null, r.loan_typed ? el("span", { class: "tag typed", text: "loan typed" }) : null,
            r.loan_old && r.loan_asof ? el("span", { class: "pill warn", text: "loan from " + C.usDate(r.loan_asof) }) : null, r.old && r.asof ? el("span", { class: "pill warn", text: "old" }) : null, home && home.n < home.of ? el("span", { class: "pill warn", text: home.n + " of " + home.of + " sites" }) : null),
          r.worth ? num(r.worth) : r.worth === null ? num(null) : dash(), needs ? el("td", { class: "num missing", text: "loan needed" }) : r.owed ? num(r.owed) : dash(),
          r.counted ? num(r.yours) : el("td", { class: "num missing", text: "not counted" }), el("td", { class: "date", "data-s": r.asof, text: C.usDate(r.asof) })));
        if (open && home) home.sites.forEach(function (x) {
          rows.push(el("tr", { class: "child" }, el("td", null, /^https:\/\//.test(x.link || "") ? el("a", { href: x.link, target: "_blank", rel: "noopener noreferrer", text: x.site }) : x.site), num(x.v), el("td"), el("td"), el("td")));
        });
        if (open && !home) r.items.forEach(function (x) { rows.push(el("tr", { class: "child" }, el("td", { text: x.l }), x.v >= 0 ? num(x.v) : el("td"), x.v < 0 ? num(x.v) : el("td"), el("td"), el("td", { class: "date", text: C.usDate(x.asof) }))); });
        if (r.needs === "loan" && D.kinds) {
          var L = extra.loans[r.key] || { v: null, asof: "" };
          rows.push(el("tr", { class: "child loanrow", "data-loan": r.key }, el("td", { text: "Loan balance, when you have it" }), el("td"), el("td", { class: "num" }, moneyBox({ id: "loan", value: L.v, placeholder: "type it", label: "Loan balance for " + r.l, save: function (v) { setMore("loans", r.key, { v: v, asof: v === null ? "" : todayIso() }); scheduleRender(); } })), el("td"), el("td", null, L.v === null ? null : dateBox("Loan balance as of, " + r.l, L.asof, function (d) { setMore("loans", r.key, { v: L.v, asof: d }); scheduleRender(); }))));
        }
      });
    });
    rows.push(el("tr", { class: "total" }, el("td", { text: W.label }), num(W.worth), num(W.owed), num(W.v), el("td")));
    var both = flatten(W.sections.map(function (sec) { return sec.rows.filter(function (r) { return r.counted && r.worth && r.owed; }); })), big = both.reduce(function (a, r) { return Math.max(a, r.worth); }, 1);
    var hist = D.history || [], main = { l: W.label, v: W.v, pills: [W.missing.length ? el("span", { class: "delta", text: W.missing.join(", ") + (W.missing.length > 1 ? " are" : " is") + " not in it yet" }) : null] };
    var liquid = sum(W.sections.map(function (sec) { return ["securities", "retirement", "cash"].indexOf(sec.key) !== -1 ? sec.v : 0; })), put = W.sections.some(function (sec) { return sec.key === "retirement" && sec.v; });
    return [keyRow(main, [tileBox("You own", amt(W.worth), "", null, exact(W.worth)), tileBox("You owe", amt(-W.owed), W.worth ? C.percent(-W.owed / W.worth, 0) + " of what you own" : "", null, exact(-W.owed)), !D.sections ? null : tileBox("Investments and cash", amt(liquid), put ? "with retirement and health, before cards and debts" : "before cards and debts", null, exact(liquid))]),
      grid(col(7, card("What you own and owe", null, table("worth", [th(""), th("Worth", true), th("Owed", true), th("Yours", true), th("As of")], rows), fold("worth:how", "Where the values come from", function () { return D.home_notes.concat(D.notes).map(para); }))),
        col(5, card("By area", null, worthRing(W, 220)),
          !both.length ? null : card(null, null, cardHead("Yours and the bank's"), swatches([["in", "Yours"], ["bank", "Loan"]]), table("bars tight equity", [], both.map(function (r) {
            var mine = Math.max(0, r.yours);
            return el("tr", null, el("td", { text: r.l.replace(/,.*$/, "") }), el("td", { class: "barcell" }, el("div", { class: "track" }, el("div", { class: "fill in", style: "left:0;width:" + pct(mine / big) }), el("div", { class: "fill bank", style: "left:calc(" + pct(mine / big) + " + 2px);width:" + pct(Math.min(r.worth, -r.owed) / big) }))), el("td", { class: "num", title: exact(r.yours), text: C.percent(r.yours / r.worth, 0) + " yours" }));
          }))),
          hist.length > 1 ? card("At each update", null, table("tight", [th("Update"), th("Worth", true), th("Owed", true), th("Net worth", true)], hist.map(function (h) { return el("tr", null, dateTd(h.d), num(h.worth), num(h.owed), num(h.v)); }))) : null,
          addWorthCard()))];
  }

  /** The dates of a gain that does not start with the year, or "" when it does. */
  function gainSpan(T) { return T.from === (parseInt(T.to, 10) - 1) + "-12-31" ? "" : shortDate(T.from) + " to " + shortDate(T.to); }

  // ---------------------------------------------------------------- the plan of a year, read by Savings, Goals and Overview
  /** The lines savings is made of, in the order they are shown. The same list on Savings and on Goals, for every year. */
  function planLines() {
    if (DATA.plan.lines) return DATA.plan.lines;
    var start = DATA.plan.start || {};                                           // numbers built before 1.7.0
    return Object.keys(start).map(function (k) { return { key: k, l: start[k].l, measures: start[k].measures, sign: start[k].usual_sign || null }; }).concat([{ key: "personal", l: "Personal spending", measures: ["personal"], sign: "minus" }]);
  }
  /**
   * The plan for a year, line by line: what you typed, else where the line starts. Personal spending is the categories added up
   * when they all have a number, else the one number you typed for it. planned is null until every line has a number.
   */
  function planOf(year) {
    var data = DATA.years[year], start = planStart(year) || {}, defaults = defaultsFor(year), lastYear = String(parseInt(year, 10) - 1), before = DATA.years[lastYear] || null, linked = paidLines(year);
    var base = (data || (year === DATA.plan.year ? DATA.plan : {})).goal_defaults || {}, one = oneOffsOf(year), names = {}, spentNow = {}, small = DATA.plan.small_category_cents || 0;
    function without(cents, test) { return cents - sum(linked.filter(test).map(function (t) { return t.v; })); }
    [base, store.goals[year]].forEach(function (d) { Object.keys(d || {}).forEach(function (k) { if (k.indexOf("spend:") === 0) names[k.slice(6)] = true; }); });
    if (data) data.spending.forEach(function (x) { names[x.name] = true; spentNow[x.name] = x.total; });
    var cats = Object.keys(names).map(function (n) {
      var key = "spend:" + n;
      return { n: n, key: key, last: before || base[key] !== undefined ? base[key] || 0 : null, one: one[n] || 0, plan: C.goalFor(store, year, key, defaults).cents, actual: data ? without(spentNow[n] || 0, function (t) { return t.k.indexOf("personal") !== -1 && t.c.split(":")[0] === (n === "No category" ? "" : n); }) : null };
    });
    cats.forEach(function (c) { c.size = c.last === null ? c.actual || 0 : c.last; });
    cats.sort(function (a, b) { return a.size - b.size || a.n.localeCompare(b.n); });
    var main = cats.filter(function (c) { return Math.abs(c.size) >= small; }), minor = cats.filter(function (c) { return Math.abs(c.size) < small; });
    var byCats = main.length > 0 && main.every(function (c) { return c.plan !== null; });
    var lines = planLines().map(function (l) {
      var typed = C.goalFor(store, year, l.key, defaults), a = !data ? null : sum(l.measures.map(function (m) { return data.measures[m] ? data.measures[m].total : 0; }));
      if (l.key === "personal") typed = byCats ? { cents: sum(cats.map(function (c) { return c.plan || 0; })), source: "categories" } : store.goals[year] && typeof store.goals[year].personal === "number" ? { cents: store.goals[year].personal, source: "typed" } : { cents: null, source: "none" };
      return { key: l.key, l: l.l, measures: l.measures, sign: l.sign, about: (start[l.key] || {}).about || "", now: start[l.key] ? start[l.key].now : before ? sum(l.measures.map(function (m) { return before.measures[m] ? before.measures[m].total : 0; })) : null,
        plan: typed.cents, source: typed.source, booked: a, actual: a === null ? null : without(a, function (t) { return l.measures.some(function (m) { return t.k.indexOf(m) !== -1; }); }) };
    });
    var set = lines.filter(function (l) { return l.plan !== null; }).length, list = buysOf(year), P = C.planSums(lines.map(function (l) { return l.plan; }), list);
    return { year: year, lines: lines, cats: cats, main: main, minor: minor, byCats: byCats, set: set, buys: list, big: P.big, planned: set === lines.length ? P.planned : null, last: before ? before.views.savings.total : null, any: set > 0 };
  }
  /** The goals that follow the plan until you type one: savings and personal spending. */
  function planGoal(year, key) {
    if (key !== "savings" && key !== "personal") return null;
    if (store.goals[year] && Object.prototype.hasOwnProperty.call(store.goals[year], key)) return null;
    var P = planOf(year), v = key === "savings" ? P.planned : (P.lines.filter(function (l) { return l.key === "personal"; })[0] || {}).plan;
    return v === null || v === undefined ? null : { cents: v, source: "plan" };
  }

  // ---------------------------------------------------------------- savings: plan, actual to date, still to come, where it ends
  function tabSavings() {
    var y = yd();
    if (!y) return state.year === DATA.plan.year && headingFor(state.year).total !== null ? savingsAhead(state.year) : noData("Savings");
    var V = y.views, M = y.measures, L = DATA.labels.views, income = incomeOf(M), rate = income > 0 ? V.savings.total / income : null, all = yearLines();
    var E = estimate(y), ok = !!(E && E.state === "ok"), P = planOf(state.year), g = goalLine("savings", "Savings", V.savings.total, state.year);
    var byMonths = state.byMonth || winOn();          // a table of months takes the full width, as on Spending
    var target = g.goal.cents, off = ok && target !== null ? C.aboutCents(E.about - target) : null, record = (y.year_end && y.year_end.record) || [];
    return [keyRow({ l: L.savings.label + ", " + state.year + soFar(), v: V.savings.total, side: null, pills: [savingsPill(y, g), sinceChip("savings", V.savings.total, prevView("savings")), lastYearNote("views", "savings")] }, [
        !E ? null : ok ? tileBox("Estimate at year end", "about " + amt(E.about), signed(E.to_come) + " still to come", null, exact(E.exact), "strong") : tileBox("Estimate at year end", "from " + shortDate(E.from), "once six months are complete", null, null),
        tileBox(g.goal.source === "plan" ? "Your plan" : "Your goal", target === null ? "not set" : amt(target), target === null ? "set it on Goals" : off === null ? "" : off < 0 ? amt(-off) + " short of it" : off ? amt(off) + " past it" : "on it", function () { state.goalYear = state.year; go("goals"); }, exact(target)),
        tileBox("Money that came in", amt(income), "after mortgages at the rentals", null, exact(income)), tileBox("Kept", C.percent(rate), "of what came in", null, null)]),
      grid(col(byMonths ? 12 : 8, pmCard(y, E, P, all), trendCard("savings", "Savings through the year", y, { series: [{ name: "Savings", color: X.colors.blue, values: V.savings.months }], goal: target, goalWord: g.goal.source === "plan" ? "Plan" : "Goal", height: 230 }),
        named("build", card(null, null, el("div", { class: "bar" }, el("h3", { text: "How savings is built, line by line" }), el("span", { class: "spacer" }), monthToggle()), buildTable("savings", y, V.before_development.parts.map(function (k) { return ["measure", k]; }).concat([["view", "before_development"], ["measure", "holding_costs"], ["view", "savings"]])), fold("savings:what", "What counts", function () { return para(fullLine(L.savings)); })))),
        col(byMonths ? 12 : 4, noteCard(), waitingCard(y, E), totalsCard(y, all), recordCard(record)))];
  }
  var SHORT = { net_pay: "Pay", "plan:other_income": "Other", rental_net: "Rentals", investment_income: "Dividends", "plan:fees": "Fees", "plan:home": "Home", personal: "Spending" };
  /** Savings for the year being planned, before it has any lines: the plan from Goals beside what the year comes to if nothing changes. */
  function savingsAhead(year) {
    var P = planOf(year), F = headingFor(year), before = String(parseInt(year, 10) - 1), last = DATA.years[before], E = estimate(last), gap = P.planned === null ? null : F.total - P.planned, rows = [];
    function off(end, plan) { return plan === null ? el("td", { class: "num quiet", text: "" }) : el("td", { class: "num " + (end - plan < 0 && amt(end - plan) !== amt(0) ? "under" : "over"), "data-v": end - plan, "data-m": "1", title: exact(end - plan), text: signed(end - plan) }); }
    P.lines.forEach(function (l) {
      var f = F.by[l.key], id = "ahead:" + l.key, open = !!state.open[id], o = opener(function () { state.open[id] = !open; render(); });
      o.class = "click" + (open ? " opened" : ""); o["data-line"] = l.key;
      rows.push(el("tr", o, el("td", null, caret(open), l.l), l.plan === null ? el("td", { class: "num quiet", text: "not set" }) : num(l.plan), f ? num(f.v) : el("td"), f ? off(f.v, l.plan) : el("td")));
      if (!open || !f) return;
      rows.push(el("tr", { class: "child why" }, el("td", { colspan: "4" }, tagPillSafe("estimate"), f.basis)));
      f.items.forEach(function (i) { rows.push(el("tr", { class: "child" }, el("td", null, C.mathLabel(i, amt), el("span", { class: "hint", text: i.how })), el("td"), num(i.v), el("td"))); });
    });
    if (P.big) rows.push(el("tr", null, el("td", null, el("span", { class: "caret" }), "Big purchases planned"), num(-P.big), el("td"), el("td")));
    rows.push(el("tr", { class: "total grand" }, el("td", null, el("span", { class: "caret" }), DATA.labels.views.savings.label), P.planned === null ? el("td", { class: "num quiet", text: P.set + " of " + P.lines.length + " set" }) : num(P.planned), num(F.total), off(F.total, P.planned)));
    return [keyRow({ l: "Planned savings, " + year, v: P.planned, none: "not set yet", pills: gap === null ? null : [el("span", { class: "pill " + (gap < 0 ? "warn" : "good"), text: planGap(gap) })] }, [
        tileBox(F.word, "about " + amt(C.aboutCents(F.total)), "same pay, rents, bills and usual spending", null, exact(F.total), "strong"),
        !last ? null : tileBox("Saved in " + before, amt(last.views.savings.total), E && E.state === "ok" ? endText(last) : "", function () { go("savings", before); }, exact(last.views.savings.total))]),
      grid(col(8, card(null, null, cardHead("The plan for " + year, goBtn("Change the plan", "goals", function () { state.goalYear = year; })), table("statement pm", [th(""), th("Plan", true), th(F.word, true), th("Against plan", true)], rows)),
          P.planned === null ? null : card(null, null, cardHead("From pay to planned savings"), X.steps({ title: "From pay to planned savings, " + year, steps: P.lines.map(function (l) { return { label: SHORT[l.key] || l.l, v: l.plan }; }).concat(P.big ? [{ label: "Big purchases", v: -P.big }] : [], [{ label: "Savings", to: P.planned }]), fmt: amt, height: 250 }))),
        col(4, card(null, null, cardHead("What it rests on", tagPillSafe("estimate")), P.lines.map(function (l) { var f = F.by[l.key]; return !f || !f.items.length ? null : el("div", { class: "rests" }, el("b", { text: l.l }), el("div", { class: "note", text: f.basis })); }), para("Actual to date shows here with the first " + year + " lines from Quicken."))))];
  }
  /** One line for each thing savings is made of. A click opens the thinking behind what is still to come. */
  function pmCard(y, E, P, all) {
    var ok = !!(E && E.state === "ok"), planned = P.any || !!E, by = {}, rows = [];
    if (ok && E.lines) E.lines.forEach(function (l) { by[l.key] = l; });
    var detail = ok && !!E.lines, width = 2 + (planned ? 1 : 0) + (detail ? 2 : 0) + (planned ? 1 : 0);
    function blank(n) { var out = []; for (var i = 0; i < n; i++) out.push(el("td")); return out; }
    function variance(end, plan) { return plan === null ? el("td", { class: "num quiet", text: P.any ? "" : "\u2013" }) : el("td", { class: "num " + (end - plan < 0 && amt(end - plan) !== amt(0) ? "under" : "over"), "data-v": end - plan, "data-m": "1", title: exact(end - plan), text: signed(end - plan) }); }
    P.lines.forEach(function (l) {
      var e = by[l.key], id = "pm:" + l.key, open = !!state.open[id], end = e ? e.end : l.booked, o = opener(function () { state.open[id] = !open; render(); });
      o.class = "click" + (open ? " opened" : ""); o["data-line"] = l.key;
      var mine = all.filter(function (t) { return l.measures.some(function (m) { return t.k.indexOf(m) !== -1; }); });
      var late = e && e.items.some(function (i) { return i.late; });
      rows.push(el("tr", o, el("td", null, caret(open), l.l, late ? el("span", { class: "pill bad", text: "late bill" }) : null, e && e.added.length ? el("span", { class: "tag typed", text: "with waiting money" }) : null), planned ? l.plan === null ? el("td", { class: "num quiet", text: P.any ? "not set" : "\u2013" }) : num(l.plan) : null, num(l.booked),
        detail ? [e && e.to_come ? el("td", { class: "num to-come", "data-v": e.to_come, "data-m": "1", title: exact(e.to_come), text: signed(e.to_come) }) : el("td", { class: "num quiet", text: "" }), el("td", { class: "num end", "data-v": end, "data-m": "1", title: exact(end), text: amt(end) })] : null, planned ? variance(end, l.plan) : null));
      if (!open) return;
      if (e) {
        rows.push(el("tr", { class: "child why" }, el("td", { colspan: String(width) }, tagPillSafe("estimate"), e.basis)));
        e.items.forEach(function (i) { rows.push(el("tr", { class: "child" }, el("td", null, C.mathLabel(i, amt), el("span", { class: "hint", text: i.how }), i.late ? el("span", { class: "pill bad", text: "late" }) : null), planned ? el("td") : null, el("td"), el("td", { class: "num to-come", "data-v": i.v, "data-m": "1", title: exact(i.v), text: signed(i.v) }), el("td"), planned ? el("td") : null)); });
        e.added.forEach(function (x) { rows.push(el("tr", { class: "child" }, el("td", null, x.l, el("span", { class: "hint", text: "you switched it on" })), planned ? el("td") : null, el("td"), el("td", { class: "num to-come", "data-v": x.v, "data-m": "1", title: exact(x.v), text: signed(x.v) }), el("td"), planned ? el("td") : null)); });
        if (e.parts) e.parts.forEach(function (p) { rows.push(el("tr", { class: "child part" }, el("td", { text: p.l }), planned ? el("td") : null, num(p.actual), p.to_come ? el("td", { class: "num", "data-v": p.to_come, "data-m": "1", title: exact(p.to_come), text: signed(p.to_come) }) : el("td", { class: "num", text: "" }), num(p.actual + p.to_come), planned ? el("td") : null)); });
      }
      rows.push(el("tr", { class: "child" }, el("td", { colspan: String(width) }, el("button", { type: "button", class: "linkbtn", onclick: function (ev) { ev.stopPropagation(); openLines(l.l, mine, "category"); } }, "See the " + plural(mine.length, "line", "lines") + " behind it"))));
    });
    if (P.big && planned) rows.push(el("tr", null, el("td", null, el("span", { class: "caret" }), "Big purchases planned"), num(-P.big), el("td", { class: "num quiet", text: "in the lines above" }), detail ? blank(2) : null, el("td")));
    var total = y.views.savings.total, end = ok ? E.exact : total;
    rows.push(el("tr", { class: "total grand" }, el("td", null, el("span", { class: "caret" }), DATA.labels.views.savings.label), planned ? P.planned === null ? el("td", { class: "num quiet", text: P.any ? P.set + " of " + P.lines.length + " set" : "\u2013" }) : num(P.planned) : null, num(total),
      detail ? [el("td", { class: "num", "data-v": E.to_come, "data-m": "1", title: exact(E.to_come), text: signed(E.to_come) }), el("td", { class: "num", "data-v": E.exact, "data-m": "1", title: exact(E.exact), text: amt(E.exact) })] : null, planned ? variance(end, P.planned) : null));
    var head = [th(""), planned ? th("Plan", true) : null, th("Actual to date", true), detail ? [th("Still to come", true), th("Estimate at year end", true)] : null, planned ? th("Against plan", true) : null];
    return card(null, null, cardHead("Where " + state.year + (E ? " is heading" : " ended"), goBtn(P.any ? "Change the plan" : "Add a plan for " + state.year, "goals", function () { state.goalYear = state.year; })), table("statement pm", head, rows),
      !ok || detail ? null : table("tight", [th("Still to come"), th("", true)], (y.year_end.parts || []).map(function (p) { return el("tr", { "data-part": p.key }, el("td", { text: p.l }), num(p.v)); }).concat([el("tr", { class: "total" }, el("td", { text: "Estimated savings at 12/31" }), el("td", { class: "num", text: "about " + amt(E.about) }))])),
      !ok ? null : fold("end:how", "How this is estimated", function () { return [para(y.year_end.how), para(y.year_end.left_out)]; }));
  }
  function tagPillSafe(t) { return DATA.tabs ? tagPill(t) : null; }
  /** What Claude thought when checking the estimate at the last update. */
  function noteCard() {
    var N = DATA.estimate_note;
    if (!isLatest() || !N || !N.text.length) return null;
    return el("div", { class: "card notecard" }, cardHead("Claude's check of the estimate", el("span", { class: "delta", text: shortDate(DATA.meta.built_at.slice(0, 10)) })), el("p", { class: "lead", text: N.text[0] }), N.text.length < 2 ? null : fold("note:why", "Why", function () { return N.text.slice(1).map(para); }));
  }
  function waitingCard(y, E) {
    var list = !E || E.state !== "ok" ? [] : (y.year_end.expected || []);
    if (!list.length) return null;
    var open = list.filter(function (x) { return !x.came; }), all = sum(open.map(function (x) { return x.v; }));
    return card(null, null, cardHead("Waiting on", !open.length ? null : el("span", { class: "delta", text: signed(all) + " in all" })), el("div", { class: "waits" }, list.map(function (x) {
      var on = !x.came && !!(extra.count[x.id] && extra.count[x.id].on);
      return el("div", { class: "wait", "data-wait": x.id }, el("button", { type: "button", role: "switch", class: "switch" + (on ? " on" : ""), "aria-checked": on ? "true" : "false", "aria-label": "Count " + x.l, disabled: !!x.came, onclick: function () { setMore("count", x.id, { on: !on }); renderKeepingFocus(); } }, el("span", { class: "knob" })),
        el("div", null, el("div", { text: x.l }), el("div", { class: "note", text: x.came ? "It came in on " + C.usDate(x.came.d || x.came) + ", so it is in the actuals." : x.note })), el("b", { class: "num", title: exact(x.v), text: (x.about ? "about " : "") + signed(x.v) }));
    })), el("p", { class: "note", text: "Not in the estimate until it hits. Switch one on to see what it would do." }));
  }
  function recordCard(record) {
    if (!record.length) return null;
    var big = record.reduce(function (a, r) { return Math.max(a, Math.abs(r.off)); }, 1);
    return card(null, null, cardHead("How close this gets"), table("bars tight record", [th("Guess made on"), th(""), th("The guess was", true)], record.map(function (r) { return el("tr", null, dateTd(r.asof), barTd(0, Math.abs(r.off), 0, big, "sum"), el("td", { class: "num", "data-v": r.off, "data-m": "1", title: exact(r.off), text: amt(Math.abs(r.off)) + (r.off < 0 ? " too low" : " too high") })); })), fold("end:record", "What this tests", function () { return para("The same estimate, made on those days with only the lines on file then, against what the rest of that month really did."); }));
  }
  /** The second number and the other totals, under the savings statement. */
  function totalsCard(y, all) {
    var V = y.views, M = y.measures, L = DATA.labels;
    function has(keys, not) { return all.filter(function (t) { return keys.some(function (k) { return t.k.indexOf(k) !== -1; }) && t.k.indexOf(not) === -1; }); }
    function row(label, keys, cents, not) { return lineRow([el("td", null, label, more()), num(cents)], label, has(keys, not)); }
    return card(null, null, cardHead("With development in it"), table("statement", [th(""), th(state.year + soFar(), true)], [
        el("tr", { class: "fixedrow" }, el("td", { text: L.views.savings.label }), num(V.savings.total)),
        row("Development, net of loan draws", ["development", "loan_draws"], V.own_money_development.total - M.holding_costs.total, "holding_costs"),
        row(L.measures.capital_gain_distributions, ["capital_gain_distributions"], M.capital_gain_distributions.total),
        el("tr", { class: "total" }, el("td", { text: L.views.total.label }), num(V.total.total))]),
      fold("total:other", "Other totals", function () {
        return table("tight", [th(""), th(state.year + soFar(), true)], ["without_development", "before_development", "own_money_development"].map(function (k) { return el("tr", null, el("td", { text: L.views[k].label }), num(V[k].total)); }));
      }),
      y.walk ? fold("total:walk", "From Savings to " + L.views.total.label, function () { return walkCard(y); }) : null,
      y.uses ? fold("total:uses", "Where the money went", function () {
        return table("tight", [th(""), th("Amount", true)], y.uses.map(function (u) { return el("tr", null, el("td", { text: u.label }), num(u.amount)); }).concat([el("tr", { class: "total" }, el("td", { text: "Total traced" }), num(y.uses_total))]));
      }) : null);
  }

  /** The notes that belong beside the second number: what it is not, and what is missing from it. */
  // data built before version 1.3.0 has no one-line wording and no words: fall back to what it does have, never break a tab
  function oneLine(v) { return v.one_line || v.explain || ""; }
  function fullLine(v) { return v.one_line ? v.one_line + (v.more ? " " + v.more : "") : v.explain || ""; }
  function totalNotes(y) {
    return y.walk && y.walk.notes.length ? el("ul", { class: "plain walk-notes" }, y.walk.notes.map(function (n) { return el("li", { text: n.text }); })) : null;
  }
  /** From the first number to the second, line by line, with the sentence that names the biggest reason they differ.
   *  Every word in it comes from the data file. */
  function walkCard(y) {
    var W = y.walk, L = DATA.labels.views;
    if (!W) return null;
    var sums = C.walkSums(W), all = yearLines();
    function ends(key, cents, cls) {
      return el("tr", { class: cls }, el("td", null, el("span", { class: "sign", text: cls === "walk-end" ? "=" : "" }), L[key].label), num(cents));
    }
    var rows = [ends(W.from, W.start, "walk-start")];
    W.lines.forEach(function (st) {
      var lines = C.walkLines(all, st);
      rows.push(el("tr", { class: lines.length ? "click" : null, onclick: lines.length ? function () { openLines(st.label, lines, st.group); } : null },
        el("td", null, el("span", { class: "sign", text: st.total < 0 ? "\u2212" : "+" }), st.label, lines.length ? more() : null), num(Math.abs(st.total))));
    });
    rows.push(ends(W.to, W.end, "walk-end"));
    var T = W.timing;
    return card(null, null, el("h3", { text: W.title }),
      table("walk", [th("Line"), th(state.year + soFar(), true)], rows),
      sums.exact && sums.roundsClean ? null : el("p", { class: "note", text: sums.exact ? W.rounding_note : "These lines do not add up. See Action items." }),
      el("p", { class: "walk-line", text: oneLine(L[W.to]) }),
      el("p", { class: "walk-reason", text: W.reason }),
      T ? el("p", { class: "walk-timing" + (T.state === "unanswered" || T.state === "amount_missing" || T.state === "unmatched" ? " open" : ""), text: T.text }) : null,
      totalNotes(y));
  }
  /** Rows that build up to a total: each line starts where the one before it ended. */
  function buildTable(id, y, plan, note) {
    // plan: [["measure", key] | ["view", key] | ["missing", label]]
    var win = winOn(), wide = state.byMonth || win;
    var V = win ? WIN.views : y.views, M = win ? WIN.measures : y.measures, L = DATA.labels, running = 0, lo = 0, hi = 0, steps = [];
    plan.forEach(function (p) {
      if (p[0] === "measure") { steps.push({ p: p, from: running, to: running + M[p[1]].total }); running += M[p[1]].total; }
      else if (p[0] === "view") { steps.push({ p: p, from: 0, to: V[p[1]].total }); running = V[p[1]].total; }
      else steps.push({ p: p });
      lo = Math.min(lo, running); hi = Math.max(hi, running);
    });
    var rows = steps.map(function (st) {
      var p = st.p;
      if (p[0] === "measure") return el("tr", { class: "click", "data-row": p[1], onclick: function () { openMeasure(p[1], win); } }, el("td", null, L.measures[p[1]], more()),
        wide ? monthCells(M[p[1]].months, true) : barTd(st.from, st.to, lo, hi), num(M[p[1]].total));
      if (p[0] === "view") return el("tr", { class: "total", "data-row": p[1] }, el("td", { text: L.views[p[1]].label }), wide ? monthCells(V[p[1]].months) : barTd(st.from, st.to, lo, hi, "sum"), num(V[p[1]].total));
      return el("tr", null, el("td", { text: p[1] }), wide ? el("td", { colspan: "12" }) : el("td"), el("td", { class: "num missing", text: "not on file" }));
    });
    return [table(wide ? "months" : "bars build", [th("Line")].concat(win ? winHead() : state.byMonth ? monthHead() : [th("")], [th(win ? "12 months" : state.byMonth ? "Year" : "Amount", true, "amount")]), rows),
      wide ? null : swatches([["in", "Money in"], ["out", "Money out"], ["sum", "Where it stands"]]), note ? el("p", { class: "note", text: note }) : null];
  }

  // ---------------------------------------------------------------- spending
  /** The first few rows, and the rest behind a click, so that the rows always add up to the total under them. */
  function shortList(id, list, n, rowOf, small) {
    if (list.length <= n + 1 || state.open[id]) return list.map(rowOf).concat(list.length > n + 1 ? [foldRow(id, "Show fewer", null, 1)] : []);
    var rest = list.slice(n);
    return list.slice(0, n).map(rowOf).concat([foldRow(id, small.replace("{n}", rest.length), sum(rest.map(function (r) { return r.paid; })), 1)]);
    function foldRow(key, text, cents) {
      var o = opener(function () { state.open[key] = !state.open[key]; render(); });
      o.class = "click fixedrow"; o["data-more"] = key;
      return el("tr", o, el("td", { colspan: "3" }, caret(state.open[key]), text), cents === null ? el("td") : num(cents));
    }
  }
  function usualText(r) {
    var T = DATA.outline.rules.text, text = r.low === r.high ? amt(r.low) : fill(T.range, { low: amt(r.low), high: amt(r.high) });
    return r.by_month ? fill(T.by_month, { amount: text }) : text;
  }
  /** Bills of one or more groups of the recurring list. keep: which of a bill's lines count here. */
  function billsTable(id, groups, total, label, keep) {
    var O = DATA.outline, bills = [];
    groups.forEach(function (g) { g.rows.forEach(function (r) {
      var ix = keep ? r.ix.filter(function (i) { return keep(DATA.tx[i]); }) : r.ix;
      if (ix.length) bills.push({ l: r.l, how: O.rules.how[r.how], usual: usualText(r), one: r.low === r.high && !r.by_month ? r.low : null, high: r.high, stopped: r.stopped, ix: ix, paid: -C.sumLines(linesOf(ix)) });
    }); });
    bills.sort(function (a, b) { return b.paid - a.paid; });
    return table("tight bills", [th("What"), th("How often"), th("Usual amount", true), th("Paid in " + state.year, true)], shortList(id, bills, 8, function (r) {
      return lineRow([el("td", null, r.l, more(), r.stopped ? el("span", { class: "pill plain", text: "stopped" }) : null), el("td", { text: r.how }), r.one === null ? el("td", { class: "num", text: r.usual }) : num(r.one), num(r.paid)], r.l, linesOf(r.ix));
    }, "Smaller ones, {n}").concat([el("tr", { class: "total" }, el("td", { colspan: "3", text: label }), num(total === null ? sum(bills.map(function (b) { return b.paid; })) : total))]));
  }
  function payeeRows(list, B) {
    return list.map(function (p) {
      var tag = B.sure[p.sure];
      return lineRow([el("td", null, p.l, more()), el("td", null, p.what, tag ? el("span", { class: "pill " + (p.sure === "unknown" ? "bad" : "warn"), text: tag }) : null), cnt(p.n), num(p.v)], p.l, linesOf(p.ix));
    });
  }
  function payeeHead() { return [th("Payee"), th("What it is"), th("Charges", true), th("Net spent", true)]; }

  function tabSpending() {
    var y = yd();
    if (!y) return noData("Spending");
    var total = y.measures.personal.total, B = y.blocks, O = DATA.outline && DATA.outline.years[state.year], latest = isLatest(), SUB = latest ? DATA.subscriptions : null;
    var lines = yearLines().filter(function (t) { return t.b === "personal"; });
    var g = personalLine(y, total);
    var blocks = !B ? null : B.blocks.map(function (b) {
      var foot = b.key === "subs" && SUB ? amt(SUB.month) + " a month active now" : b.key === "every" ? C.percent(b.v / B.total, 0) + " of the total" : b.key === "one" ? B.floor ? amt(B.floor) + " or more" : "" : "taken off the total";
      var t = tileBox(b.label, amt(b.v), foot, function () { openLines(b.label, linesOf(b.ix), "category"); }, exact(b.v), "block " + b.key);
      t.setAttribute("data-block", b.key); return t;
    });
    var wide = state.byMonth || winOn();
    return [keyRow({ l: "Personal spending, " + state.year + soFar(), v: -total, side: leftSide(g, total, y), pills: [g.goal.cents === null ? null : pacePill(g.pace), lastYearNote("measures", "personal", true)] }, blocks),
      stackNarrow(grid(col(wide ? 12 : 8, byCategory(y, lines, total, g)), col(wide ? 12 : 4, trendCard("spending", "By month", y, { series: [{ name: "Spent", color: X.colors.orange, values: C.flip(y.measures.personal.months) }], goal: g.goal.cents === null ? null : -g.goal.cents, goalWord: "Budget", first: "month", heights: true, height: 220 }), onesCard(B), billsCard(B, O), paidBackCard(B))), !wide && budgetLines(y).some(function (b) { return b.gl.goal.cents !== null; })),
      subsCard(SUB, B, O),
      payeesCard(B), unsureCard(B)];
  }
  function onesCard(B) {
    if (!B) return null;
    var rows = [], by = blockOf(B, "one");
    B.one.forEach(function (k) {
      var id = "one:" + k.label, open = !!state.open[id], o = opener(function () { state.open[id] = !open; render(); });
      o.class = "click" + (open ? " opened" : ""); o["data-one"] = k.label;
      rows.push(el("tr", o, el("td", null, caret(open), k.label, el("span", { class: "sub-count", text: String(k.items.length) })), el("td"), num(k.v)));
      if (open) k.items.forEach(function (i) { rows.push(lineRow([el("td", null, i.l, more()), dateTd(i.d), num(i.v)], i.l, linesOf(i.ix), "child")); });
    });
    return card("One-offs of " + amt(B.floor) + " or more", null, B.one.length ? table("tight oneoffs", [th(""), th("Date"), th("Amount", true)], rows.concat([el("tr", { class: "total" }, el("td", { colspan: "2", text: by.label }), num(by.v))])) : el("p", { text: "None yet." }));
  }
  function groupsOf(O, keys) { return O ? O.recurring.groups.filter(function (x) { return keys.indexOf(x.key) !== -1; }) : []; }
  /** Subscriptions by kind: what is active, what it costs a month, and when it renews. */
  function subsCard(SUB, B, O) {
    var paid = !O || !B ? null : function () { return billsTable("subs:all", groupsOf(O, ["subscriptions", "insurance"]), blockOf(B, "subs").v, blockOf(B, "subs").label, function (t) { return t.k.indexOf("personal") !== -1; }); };
    if (!SUB) return paid ? card(blockOf(B, "subs").label, null, paid()) : null;
    var T = SUB.words, rows = [], apart = sum(SUB.groups.map(function (g) { return g.key === "insurance" ? g.month : 0; }));
    function when(r) { return r.status === "ending" || r.status === "ended" ? (r.ends ? "ends " + C.usDate(r.ends) : "") : r.renews ? C.usDate(r.renews) : ""; }
    function row(r, cls) {
      var cells = [el("td", null, r.l, r.ix && r.ix.length ? more() : null, r.note ? el("div", { class: "note", text: r.note }) : null),
        el("td", null, el("span", { class: "pill " + (r.status === "active" ? "good" : r.status === "ending" ? "warn" : "plain"), text: T.status[r.status] || r.status }), r.late ? el("span", { class: "pill warn", text: "charge not in yet" }) : null),
        el("td", { text: T.every[String(r.every)] || "" }), num(r.amount), r.month ? num(r.month) : el("td", { class: "num quiet", text: "" }), el("td", { class: "date", "data-s": r.renews || r.ends || "", text: when(r) }), el("td", { class: "quiet from", text: r.from || "" })];
      return lineRow(cells, r.l, linesOf(r.ix || []), cls);
    }
    SUB.groups.forEach(function (g) {
      rows.push(el("tr", { class: "secrow", "data-subs": g.key }, el("td", { colspan: "4", text: g.label }), num(g.month), el("td"), el("td")));
      g.rows.forEach(function (r) { rows.push(row(r)); });
    });
    var head = [th("Subscription"), th(""), th("Billed"), th("Price", true), th("A month", true), th("Renews"), th("How I know")];
    var active = sum(SUB.groups.map(function (g) { return g.key === "insurance" ? 0 : g.rows.filter(function (r) { return r.status === "active"; }).length; }));
    return card(null, null, el("div", { class: "bar cardhead" }, el("h3", { text: "Subscriptions" }), el("span", { class: "spacer" }), el("span", { class: "bigline" }, el("b", { title: exact(SUB.month), text: amt(SUB.month) }), " a month, " + active + " active", apart ? el("span", { class: "quiet", text: ", plus insurance at " + amt(apart) }) : null)),
      table("tight subs", head, rows),
      SUB.ended.length ? fold("subs:ended", "Ended, " + SUB.ended.length, function () { return table("tight subs", head, SUB.ended.map(function (r) { return row(r); })); }) : null,
      SUB.single.length ? fold("subs:single", "Charged once, " + SUB.single.length, function () { return [para("Filed as a subscription in Quicken, with one charge. Not in the monthly number."), table("tight", [th(""), th("Date"), th("Amount", true)], SUB.single.map(function (r) { return lineRow([el("td", null, r.l, more()), dateTd(r.last), num(r.amount)], r.l, linesOf(r.ix || [])); }))]; }) : null,
      paid ? fold("subs:paid", "What was paid in " + state.year + ", " + amt(blockOf(B, "subs").v), paid) : null);
  }
  function billsCard(B, O) {
    return !O ? null : card("Other recurring bills", null, O.recurring.groups.filter(function (x) { return !B || ["subscriptions", "insurance"].indexOf(x.key) === -1; }).map(function (x) {
      return fold("bills:" + x.key, [x.label + ", ", el("b", { text: amt(x.paid) })], function () { return billsTable("bills:all:" + x.key, [x], x.paid, x.label); });
    }));
  }
  function paidBackCard(B) {
    if (!B || !B.back.length) return null;
    var by = blockOf(B, "back");
    return card(by.label, null, el("div", null, fold("back", amt(-by.v) + " in all", function () {
      return table("tight", [th(""), th("Net", true)], B.back.filter(function (r) { return r.v; }).map(function (r) { return lineRow([el("td", null, r.l, more()), num(r.v)], r.l, linesOf(r.ix)); }));
    })));
  }
  function payeesCard(B) {
    if (!B) return null;
    var list = B.payees.slice(0, B.payees_shown), half = Math.ceil(list.length / 2), sorted = !!state.sort.payees;
    return card("Largest payees", null, sorted ? table("tight payees", payeeHead(), payeeRows(list, B), "payees") : grid(col(6, table("tight payees", payeeHead(), payeeRows(list.slice(0, half), B), "payees")), col(6, table("tight payees", payeeHead(), payeeRows(list.slice(half), B), "payees"))),
      fold("payees:how", "What is left out", function () { return para("Money paid back to you, rent you passed through, card payments and Misc. lines. Refunds from a payee are taken off."); }));
  }
  function unsureCard(B) {
    var unsure = !B ? [] : B.payees.filter(function (p) { return p.sure === "guess" || p.sure === "unknown"; });
    return !unsure.length ? null : card(null, null, fold("payees:unsure", "Payees I am not sure about, " + unsure.length, function () { return table("tight payees", payeeHead(), payeeRows(unsure, B), "payees-unsure"); }));
  }
  /** Spending by category: what is usual, what was a one-off, and the budget once there is one. */
  /** Every spending category of the year shown, and every category that has a budget, also before anything is spent in it. */
  function budgetLines(y) {
    var list = y.spending.slice(), have = {}, names = {}, zeros = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    list.forEach(function (s) { have[s.name] = true; });
    [defaultsFor(state.year), store.goals[state.year]].forEach(function (d) { Object.keys(d || {}).forEach(function (k) { if (k.indexOf("spend:") === 0) names[k.slice(6)] = true; }); });
    Object.keys(names).sort().forEach(function (n) { if (!have[n] && goalLine("spend:" + n, n, 0, state.year).goal.cents !== null) list.push({ name: n, total: 0, months: zeros, cats: [], unspent: true }); });
    return list.map(function (s) {
      var gl = goalLine("spend:" + s.name, s.name, s.total, state.year), lump = C.lumpyOf(y.lumpy, s.name, oneOffsOut(state.year), gl.goal.source === "typed");
      return { s: s, gl: gl, row: C.budgetRow(gl.goal.cents, s.total, gl.fraction, DATA.goal_rules.flag, lump) };
    });
  }
  /** Personal spending against its goal. A lumpy category counts as planned whenever it is paid, up to its budget. */
  function personalLine(y, total) {
    var g = goalLine("personal", "Personal spending", total, state.year);
    var lumpy = budgetLines(y).filter(function (b) { return b.row.kind === "lumpy"; }).map(function (b) { return { budget: b.gl.goal.cents, spent: b.s.total }; });
    if (!lumpy.length) return g;
    var p = C.paceWithLumpy(g.goal.cents, total, g.fraction, DATA.goal_rules.flag, lumpy);
    p.spend = g.pace.spend; p.budget = g.pace.budget; p.past = g.pace.past;
    g.pace = p;
    return g;
  }
  function leftSide(g, total, y) {
    var left = g.goal.cents === null ? null : C.leftOfBudget(g.goal.cents, total, y.through);
    if (!left || left.left < 0) return null;
    return el("span", { "data-left": left.left, title: left.a_month === null ? null : "The rest of this month is not counted" }, "Left of the budget " + amt(left.left),
      left.a_month === null ? null : el("span", { class: "side-more", "data-a-month": left.a_month, text: amt(left.a_month) + " a month for the " + plural(left.months, "month", "months") + " left" }));
  }
  function byCategory(y, lines, total, g) {
    var win = winOn(), wide = state.byMonth || win, src = win ? WIN.spending : null;
    var rows = [], one = (y.blocks && y.blocks.one_by_category) || {}, split = Object.keys(one).length > 0;
    var B = win ? [] : budgetLines(y), anyBudget = B.some(function (b) { return b.gl.goal.cents !== null; });
    var all = win ? winLines(function (t) { return t.b === "personal"; }) : lines;
    var big = B.reduce(function (a, b) { var bc = b.gl.goal.cents; return Math.max(a, Math.abs(b.s.total), anyBudget && bc !== null ? Math.abs(bc) : 0); }, 1);
    /** The bar is as long as the budget and filled with what is spent. An everyday category has a tick where the year says it should be by now. */
    function bar(s, br, budget) {
      if (br.kind === "in") return el("td", { class: "barcell" });
      var out = one[s.name] || 0, usual = s.total > 0 ? 0 : Math.max(0, -s.total - (out > 0 ? out : 0)), kids = [];
      if (anyBudget && budget !== null && budget < 0) kids.push(el("div", { class: "budget", title: "Budget for the year: " + amt(-budget), style: "left:0;width:" + pct(-budget / big) }));
      if (s.total > 0) kids.push(el("div", { class: "fill in up", style: "left:0;width:" + pct(s.total / big) }));
      else if (!out || out < 0) { if (s.total) kids.push(el("div", { class: "fill out up", style: "left:0;width:" + pct(-s.total / big) })); }
      else kids.push(usual ? el("div", { class: "fill out", style: "left:0;width:" + pct(usual / big) }) : null, el("div", { class: "fill oneoff up", style: "left:calc(" + pct(usual / big) + (usual ? " + 2px" : "") + ");width:" + pct(Math.min(out, -s.total) / big) }));
      if (br.kind === "everyday" && br.tick !== null) kids.push(el("div", { class: "tick", "data-tick": br.tick, title: "Expected so far: " + amt(-br.pace.expected), style: "left:" + pct(br.tick * -budget / big) }));
      return el("td", { class: "barcell" }, el("div", { class: "track" }, kids));
    }
    function overCell(left) { return left < 0 ? el("td", { class: "num over", "data-v": left, "data-m": "1", title: exact(-left), text: "over by " + amt(-left) }) : num(left); }
    function leftCell(br) {
      // not judged (no budget, or a budget that is money in): the plain amount, so the column still adds up to the total row
      if (br.kind !== "lumpy" && br.kind !== "everyday") return br.left === null || br.left === undefined ? el("td") : num(br.left);
      return overCell(br.left);
    }
    function pillCell(b) {
      var br = b.row;
      if (br.kind === "everyday") return paceCell(b.gl.pace, true);
      if (br.kind !== "lumpy") return el("td");
      return el("td", { "data-v": br.over === null ? 0 : br.left }, el("span", { class: "pill " + (br.over === null ? "plain" : "bad"), "data-lumpy": b.s.name, title: br.months.length ? "Mostly " + monthNames(br.months) + " last year" : null, text: br.over === null ? "as planned" : "over by " + amt(br.over) }));
    }
    function catLines(cat) { return all.filter(function (t) { return (t.c || "No category") === cat; }); }
    // with budgets showing, the small categories fold into one row, as on Goals: a budget and a spend under the small amount, and not over
    var smallCents = (DATA.plan && DATA.plan.small_category_cents) || 0, list = win ? src.map(function (s) { return { s: s }; }) : B;
    var smalls = wide || !anyBudget ? [] : list.filter(function (b) { return C.smallBudgetLine(b.gl.goal.cents, b.s.total, b.row.over, smallCents); });
    if (smalls.length < 2) smalls = [];
    var foldOpen = !!state.open["spend:small"];
    function addRow(b, folded) {
      var s = b.s, open = state.open["spend:" + s.name], bg = b.gl ? b.gl.goal : null, out = one[s.name] || 0;
      rows.push(el("tr", { class: "click" + (folded ? " child smallcat" : "") + (open ? " opened" : ""), "data-cat": s.name, onclick: function () { state.open["spend:" + s.name] = !open; render(); } },
        el("td", { "data-s": s.name }, caret(open), s.name),
        wide ? monthCells(s.months, true) : [bar(s, b.row, bg.cents),
          !split ? null : [num(s.total + out), out ? num(-out) : el("td", { class: "num nothing", "data-v": 0, text: "" })],
          anyBudget ? null : cnt(total && s.total < 0 ? Math.round(s.total / total * 10000) : 0, total && s.total < 0 ? s.total / total < 0.005 ? "under 1%" : C.percent(s.total / total, 0) : ""),      // a category that is money in has no share of spending
          !anyBudget ? null : bg.cents === null ? [el("td", { class: "num quiet", text: "none" }), leftCell(b.row), el("td")] : [num(bg.cents), leftCell(b.row), pillCell(b)]], num(s.total)));
      if (open) s.cats.forEach(function (c) {
        var short = c.cat.indexOf(s.name + ":") === 0 ? c.cat.slice(s.name.length + 1) : c.cat === s.name ? "No finer category" : c.cat;
        rows.push(el("tr", { class: "click child" + (folded ? " fine" : ""), onclick: function () { openLines(c.cat + (win ? winWord() : ""), catLines(c.cat), "category", win ? FROM_QUICKEN : null); } },
          el("td", { title: c.cat }, short, more()), win ? monthCells(c.months, true) : state.byMonth ? monthCells(monthsOf(catLines(c.cat)), true)
          : [barTd(0, Math.abs(c.total), 0, big, c.total > 0 ? "in faint" : "out faint"), split ? [el("td"), el("td")] : null, el("td"), anyBudget ? [el("td"), el("td")] : null], num(c.total)));
      });
    }
    list.filter(function (b) { return smalls.indexOf(b) === -1; }).forEach(function (b) { addRow(b, false); });
    if (smalls.length) {
      var sm = { plain: 0, out: 0, budget: null, left: null, total: 0 };
      smalls.forEach(function (b) {
        var o = one[b.s.name] || 0;
        sm.plain += b.s.total + o; sm.out += o; sm.total += b.s.total;
        if (b.gl.goal.cents !== null) sm.budget = (sm.budget || 0) + b.gl.goal.cents;
        if (b.row.left !== null && b.row.left !== undefined) sm.left = (sm.left || 0) + b.row.left;
      });
      rows.push(el("tr", { class: "click" + (foldOpen ? " opened" : ""), "data-fold": "small", onclick: function () { state.open["spend:small"] = !foldOpen; render(); } },
        el("td", { "data-s": "Smaller categories" }, caret(foldOpen), "Smaller categories, " + smalls.length), el("td", { class: "barcell" }),
        !split ? null : [num(sm.plain), sm.out ? num(-sm.out) : el("td", { class: "num nothing", "data-v": 0, text: "" })],
        sm.budget === null ? el("td") : num(sm.budget), sm.left === null ? el("td") : num(sm.left), el("td"), num(sm.total)));
      if (foldOpen) smalls.forEach(function (b) { addRow(b, true); });
    }
    var outs = sum(Object.keys(one).map(function (k) { return one[k]; })), whole = win ? WIN.measures.personal : y.measures.personal;
    // the total row adds up its own columns. A goal of his own for all spending, typed on Goals, is another number: it gets a row of its own under the total
    // with a budget on only some categories there is no whole budget to hold all spending against, so the two cells stay empty: the same test as the plan's
    var allBudget = null, allLeft = null;
    if (anyBudget && planOf(state.year).byCats) B.forEach(function (b) {
      if (b.gl.goal.cents !== null) allBudget = (allBudget || 0) + b.gl.goal.cents;
      if (b.row.left !== null && b.row.left !== undefined) allLeft = (allLeft || 0) + b.row.left;
    });
    rows.push(el("tr", { class: "total", "data-row": "personal" }, el("td", { text: "Personal spending" }), wide ? monthCells(whole.months) : [el("td"), split ? [num(total + outs), num(-outs)] : null, anyBudget ? allBudget === null ? [el("td"), el("td"), el("td")] : [num(allBudget), overCell(allLeft), el("td")] : el("td", { class: "num", text: "100%" })], num(whole.total)));
    if (anyBudget && !wide && g && g.goal.cents !== null && g.goal.cents !== allBudget)
      rows.push(el("tr", { class: "fixed owngoal", "data-row": "own-goal" }, el("td", { text: "Your own goal" }), el("td"), split ? [el("td"), el("td")] : null, num(g.goal.cents), overCell(total - g.goal.cents), el("td"), el("td")));
    var paceHead = th("Against budget"); paceHead.classList.add("signed");
    var head = [th("Category")].concat(win ? winHead() : state.byMonth ? monthHead() : [th(""), split ? [th("Without one-offs", true), th("One-offs", true)] : null, anyBudget ? [th("Budget", true), th("Left", true), paceHead] : th("Share", true)], [th(win ? "12 months" : state.byMonth ? "Year" : state.year + soFar(), true, "year-total")]);
    return named("categories", card(null, null, el("div", { class: "bar" }, el("h3", { text: "Spending by category" }), el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { openLines("Personal spending" + (win ? winWord() : ""), all, "category", win ? FROM_QUICKEN : null); } }, "See every line"), monthToggle()),
      split && !wide ? swatches([["out", "Without one-offs"], ["oneoff", "One-offs"]]) : null, table(wide ? "months" : "bars pl" + (anyBudget ? " budgeted" : ""), head, rows, "spending")));
  }

  // ---------------------------------------------------------------- investments and real estate
  function tabInvestment() {
    var y = yd();
    if (!y) return noData("Investment");
    var I = y.investment, M = y.measures, S = y.securities, T = S && S.total, lines = yearLines();
    var known = S ? S.accounts.filter(function (a) { return a.end !== null; }) : [];
    function flowLines(a) { return a.flows.map(function (f) { return { d: f.d, a: a.label, p: f.v >= 0 ? "Moved in from a bank account" : "Moved out to a bank account", c: "Money moved in and out", t: "", v: f.v }; }); }
    var rows = !S ? [] : S.accounts.map(function (a) {
      var acc = I.accounts.filter(function (x) { return x.name === a.name; })[0];
      if (a.end === null) return el("tr", null, el("td", { text: a.l }), el("td", { class: "num missing", colspan: "5", text: a.only ? amt(a.only.value) + " on " + C.usDate(a.only.date) + ", no later value yet" : "value not on file" }));
      var put = num(a.added);
      if (acc && acc.flows.length) { put.className += " click link"; put.addEventListener("click", function () { openLines(a.l + ": money moved in and out", flowLines(acc), "category"); }); }
      return el("tr", { "data-account": a.l }, el("td", { text: a.l }), num(a.start), put, num(a.gain), num(a.end), el("td", { class: "num", "data-v": Math.round(a.ret * 1e6), text: C.percent(a.ret, 1) }));
    });
    if (T) rows.push(el("tr", { class: "total" }, el("td", { text: "Total" }), num(T.start), num(T.added), num(T.gain), num(T.end), el("td", { class: "num", text: C.percent(T.ret, 1) })));
    var from = T ? T.from : known.length ? known[0].from : "", to = T ? T.to : known.length ? known[0].to : "";
    var byAcc = !S ? null : card("By account", null, table("tight securities", [th("Account"), th(from ? C.usDate(from) : "Start", true, "start"), th("You put in", true), th("Gain", true), th(to ? C.usDate(to) : "Now", true, "end"), th("Return", true)], rows, "securities"),
      !known.length ? null : fold("inv:how", "How this is worked out", function () {
        var funds = sum(known.map(function (a) { return a.fund; }));
        return [para("Gain is the end value less the start value less what you put in. Dividends that stayed in are part of it, and it is after fees."), para("You put in: cash moved in less cash moved out." + (funds ? " Money market dividends of " + amt(funds) + " were cash all along, so moving them out is not counted." : "")),
          para("Values: " + known.map(function (a) { return a.source; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).join(", ") + ". Return weighs each amount by how long it was in.")];
      }));
    var parts = [["Dividends and interest", "investment_income"], [DATA.labels.measures.capital_gain_distributions, "capital_gain_distributions"], [DATA.labels.measures.investment_costs, "investment_costs"]].filter(function (p) { return p[0] && M[p[1]] && M[p[1]].total; });
    var paid = card("Paid out this year", null, table("tight", [th(""), th(state.year + soFar(), true)], parts.map(function (p) { return el("tr", opener2(function () { openMeasure(p[1]); }), el("td", null, p[0], more()), num(M[p[1]].total)); })),
      fold("inv:income", "By account", function () {
        return table("tight", [th("Account"), th("Dividends and interest", true), th(DATA.labels.measures.capital_gain_distributions, true)], I.accounts.map(function (a) {
          return lineRow([el("td", null, a.label, more()), num(a.income), num(a.capital_gains)], a.label, lines.filter(function (t) { return t.a === a.name && t.b === "investment"; }));
        }).concat([lineRow([el("td", null, "Cash accounts", more()), num(I.cash_interest), num(0)], "Interest on cash", lines.filter(function (t) { return t.k.indexOf("investment_income") !== -1 && !I.accounts.some(function (a) { return a.name === t.a; }); })),
          el("tr", { class: "total" }, el("td", { text: "Total" }), num(I.income_total), num(I.capital_gains_total))]));
      }));
    var trend = trendCard("investment", "Dividends by month", y, { modes: ["month", "table"], goal: null, height: 210,
      series: [{ name: "Dividends and interest", color: X.colors.blue, values: M.investment_income.months }, { name: DATA.labels.measures.capital_gain_distributions, color: X.colors.aqua, values: M.capital_gain_distributions.months }] });
    var top = T ? keyRow({ l: "Your investments, " + C.usDate(T.to), v: T.end }, [
        tileBox("Up, without your deposits", signed(T.gain), C.percent(T.ret, 1) + " return", null, exact(T.gain), "strong"), tileBox("You put in", signed(T.added), gainSpan(T) || "cash in less cash out", null, exact(T.added)),
        tileBox("Up, with your deposits", signed(T.end - T.start), C.percent((T.end - T.start) / T.start, 1), null, exact(T.end - T.start)), tileBox("Dividends and interest", amt(M.investment_income.total), "paid out, " + state.year + soFar(), function () { openMeasure("investment_income"); }, exact(M.investment_income.total))])
      : keyRow({ l: "Dividends and interest, " + state.year + soFar(), v: M.investment_income.total, pills: [sinceChip("investment_income", M.investment_income.total, prevMeasure("investment_income"))] });
    return [top, grid(col(7, byAcc, paid), col(5, trend, !T ? null : bridgeCard(T)))];
  }
  /** From the value at the start to the value now: what you put in, and what the market did. */
  function bridgeCard(T) {
    return card("From " + C.usDate(T.from) + " to " + C.usDate(T.to), null, X.steps({ title: "What moved your investments", fmt: amt, height: 230, steps: [{ label: "Start", to: T.start }, { label: "You put in", v: T.added }, { label: "Gain", v: T.gain }, { label: "Now", to: T.end }] }));
  }
  function opener2(fn) { var o = opener(fn); o.class = "click"; return o; }
  function tabRental() {
    var y = yd();
    if (!y) return noData("Real estate");
    var R = y.rental, lines = yearLines().filter(function (t) { return t.b === "rental"; }), props = R.columns.slice(0, -1), upto = monthsWithData(y);
    function cellLines(cat, ci) { return lines.filter(function (t) { return (cat === null || (t.e ? "year-end loan entry" : t.c) === cat) && (ci === null || (ci < props.length ? t.t === props[ci] : props.indexOf(t.t) === -1)); }); }
    // the last column holds lines with no property tag: it shows only when something is in it
    var cols = R.columns.map(function (c, i) { return i; }).filter(function (i) { return i < props.length || R.net[i] !== 0 || R.rows.some(function (r) { return r.amounts[i] !== 0; }); });
    var head = [th("Line")].concat(cols.map(function (i) { return th(R.columns[i], true); }), [th("Total", true)]);
    var rows = R.rows.map(function (r) {
      return el("tr", null, el("td", { class: "click", onclick: function () { openLines(r.label, cellLines(r.cat, null), "category"); } }, r.label, more()),
        cols.map(function (i) {
          var v = r.amounts[i], td = num(v);
          if (v) { td.className += " click"; td.addEventListener("click", function () { openLines(r.label + ", " + R.columns[i], cellLines(r.cat, i), "category"); }); }
          else { td.textContent = ""; td.classList.add("nothing"); }      // an empty cell reads faster than a column of zeros
          return td;
        }), num(r.total));
    });
    function sumRow(label, arr, cls) { return el("tr", { class: cls }, el("td", { text: label }), cols.map(function (i) { return num(arr[i]); }), num(sum(arr))); }
    rows.push(sumRow("Net cash flow", R.net, "total"));
    rows.push(sumRow("Before mortgage payments", R.before_mortgage, "fixed"));
    rows.push(el("tr", { class: "fixed" }, el("td", { text: "Times the mortgage is covered" }), cols.map(function (i) { var c = R.coverage[i]; return el("td", { class: "num", text: c === null || c === undefined ? "" : c.toFixed(2) }); }), el("td")));
    // which months have no mortgage payment comes from the builder, so this tab and Action items always agree
    var W = R.mortgage_watch || { months_counted: upto, after_day: null, by_property: {} };
    function watch(p) {
      var counts = R.mortgage_payments_by_month[p];
      return W.by_property[p] || { watched: true, paid: counts.slice(0, upto).filter(function (n) { return n > 0; }).length,
        missing: counts.slice(0, upto).map(function (n, i) { return n === 0 ? i + 1 : 0; }).filter(Boolean), double: counts.map(function (n, i) { return n > 1 ? i + 1 : 0; }).filter(Boolean) };
    }
    var tiles = props.map(function (p, i) {
      var w = watch(p), c = R.coverage[i];
      return el("button", { type: "button", class: "tile", onclick: function () { openLines(p, cellLines(null, i), "category"); } },
        el("span", { class: "tile-label" }, p), el("span", { class: "tile-kind", text: "After the mortgage" }),
        el("span", { class: "tile-value", title: exact(R.net[i]), text: amt(R.net[i]) }),
        el("span", { class: "tile-foot" }, el("span", { class: "delta", text: "Before it " + amt(R.before_mortgage[i]) }),
          w.missing.length ? el("span", { class: "pill warn", text: "No mortgage payment in " + monthNames(w.missing) }) : null));
    });
    var rentRows = props.map(function (p) { return el("tr", null, el("td", { text: p }), monthCells(R.rent_by_month[p]), num(sum(R.rent_by_month[p]))); });
    var payRows = props.map(function (p) {
      var w = watch(p);
      return el("tr", null, el("td", { text: p }), cnt(w.paid, w.paid + " of " + W.months_counted),
        w.watched === false ? el("td", { class: "quiet", colspan: "2", text: "Not checked: too few payments on file" })
          : [el("td", { class: w.missing.length ? "flag" : "quiet", text: w.missing.length ? monthNames(w.missing) : "None" }), el("td", { class: "quiet", text: w.double.length ? monthNames(w.double) : "None" })]);
    });
    var total = y.measures.rental_net.total, g = goalLine("rental_net", "Rental cash flow", total, state.year);
    var before = sum(R.before_mortgage);
    return [keyRow({ l: "Rentals, after mortgages, " + state.year + soFar(), v: total, pills: [g.goal.cents === null ? null : pacePill(g.pace), sinceChip("rental_net", total, prevMeasure("rental_net")), lastYearNote("measures", "rental_net")] }, tiles.concat([tileBox("Mortgages paid", amt(before - total), "out of " + amt(before) + " before them", null, exact(before - total))])),
      reToggle(),
      grid(col(7, card("By property", null, table(null, head, rows, "rental"),
          fold("rental:how", "How this is worked out", function () {
            return [para(DATA.labels.rental.net_cash_flow), para("Before mortgage payments: " + DATA.labels.rental.before_mortgage), para(DATA.labels.rental.coverage),
              R.excluded.length ? para("Kept out: " + R.excluded.map(function (e) { return amt(e.v) + " on " + C.usDate(e.d) + " (" + e.why + ")"; }).join("; ") + ".") : null];
          }))),
        col(5, trendCard("rental", "Rental cash flow through the year", y, { series: [{ name: "Rental cash flow", color: X.colors.blue, values: y.measures.rental_net.months }], goal: g.goal.cents, first: "month" }),
          card("Mortgage payments", null, table(null, [th("Property"), th("Months paid", true), th("Months with no payment"), th("Months with more than one")], payRows)))),
      rentalWindowCard(props),
      card("Rent by the month it is for", null, table("months", [th("Property")].concat(monthHead(), [th("Year", true)]), rentRows))];
  }
  /** Rentals after mortgages for each of the last 12 months: a row for each rental, and the rows add up to the window's total. */
  function rentalWindowCard(props) {
    if (!hasWindow()) return null;
    function test(key) {
      return function (t) { return t.k.indexOf("rental_net") !== -1 && (key === "entry" ? !!t.e : !t.e && (key === "" ? props.indexOf(t.t) === -1 : t.t === key)); };
    }
    var rows = WIN.rental.map(function (r) {
      var o = opener(function () { openLines(r.label + winWord(), winLines(test(r.key)), "category", FROM_QUICKEN); });
      o.class = "click"; o["data-row"] = r.key || "none";
      return el("tr", o, el("td", null, r.label, more()), monthCells(r.months, true), num(r.total));
    });
    rows.push(el("tr", { class: "total", "data-row": "total" }, el("td", { text: "Rentals, after mortgages" }), monthCells(WIN.measures.rental_net.months), num(WIN.measures.rental_net.total)));
    return named("rentals12", card(PER.rules.words.rentals_title, null, table("months", [th("Rental")].concat(winHead(), [th("12 months", true)]), rows)));
  }
  function tabRealEstate() { return state.re === "development" ? tabDevelopment() : tabRental(); }
  function reToggle() { return el("div", { class: "bar picker" }, toggle([["rental", "Rentals"], ["development", "Development"]], state.re, function (v) { state.re = v; go(); })); }

  function tabDevelopment() {
    var y = yd();
    if (!y) return noData("Development");
    var list = DATA.projects, D = y.development, lines = yearLines().filter(function (t) { return t.b === "development"; });
    if (!list || !list.length) return [keyRow({ l: "Development, your own money, " + state.year + soFar(), v: -D.own_money }), reToggle(),
      card("By project", null, table(null, [th("Project"), th("Spent", true), th("Loan draws", true), th("Your money", true)], (D.projects || []).filter(function (p) { return p.spending || p.draws; }).map(function (p) { return el("tr", null, el("td", { text: p.label }), num(p.spending), num(p.draws), num(p.own_money)); }).concat([el("tr", { class: "total" }, el("td", { text: "Total" }), num(D.spending), num(D.draws), num(D.own_money))])))];
    var main = list.filter(function (p) { return p.draws; })[0] || list[0], others = list.filter(function (p) { return p !== main && (p.total || p.this_year); });
    var latest = state.year === String(DATA.meta.last_year), T = y.walk && y.walk.timing, big = main.sections.reduce(function (a, x) { return Math.max(a, Math.abs(x.v)); }, 1);
    var rows = main.sections.map(function (x) {
      // a line belongs to the section with the longest matching start, and the home's mortgage and utilities to none
      function fit(sec, t) { return Math.max.apply(null, [0].concat(sec.starts.filter(function (w) { return t.c.indexOf(w) === 0; }).map(function (w) { return w.length; }))); }
      var mine = lines.filter(function (t) { return t.t === main.tag && t.k.indexOf("holding_costs") === -1 && fit(x, t) > 0 && !main.sections.some(function (o) { return o !== x && fit(o, t) > fit(x, t); }); });
      return lineRow([el("td", null, x.l, mine.length ? more() : null), barTd(0, Math.abs(x.v), 0, big, "out"), latest ? num(x.year) : null, num(x.v)], x.l + ", " + state.year, mine);
    });
    rows.push(el("tr", { class: "total" }, el("td", { text: "Total" }), el("td"), latest ? num(main.this_year) : null, num(main.total)));
    var loans = D.loans.filter(function (l) { return l.draws_to_date !== undefined; });
    var owed = loans.length ? sum(loans.map(function (l) { return l.balance; })) : null;
    return [keyRow({ l: main.l + ", spent to date", v: main.total }, [tileBox("Paid by the loan", amt(main.draws), C.percent(main.draws / (main.total || 1), 0) + " of it", null, exact(main.draws)), tileBox("Your money in it", amt(main.own), C.percent(main.own / (main.total || 1), 0) + " of it", null, exact(main.own)),
        !latest ? null : tileBox("Spent in " + state.year, amt(main.this_year), "so far", null, exact(main.this_year)), owed === null || !latest ? null : tileBox("Loan balance", amt(Math.abs(owed)), "as Quicken has it", null, exact(owed))]), reToggle(),
      el("div", { class: "cols" },
        card("By section", null, table("bars", [th(""), th(""), latest ? th(state.year, true) : null, th("To date", true)], rows),
          !main.elsewhere ? null : fold("dev:elsewhere", "Not in this total", function () {
            return para((main.elsewhere < 0 ? "Money in of " : "Costs of ") + amt(Math.abs(main.elsewhere)) + " tagged to the project under other categories, such as bank fees and holding income.");
          }),
          !others.length ? null : fold("dev:others", "Other development", function () {
            return table("tight", [th(""), latest ? th(state.year, true) : null, th("To date", true)], others.map(function (p) {
              var mine = lines.filter(function (t) { return t.t === p.tag; });
              return lineRow([el("td", null, p.l, mine.length ? more() : null), latest ? num(p.this_year) : null, num(p.total)], p.l + ", " + state.year, mine);
            }));
          })),
        card("Who paid", null, table(null, [th(""), th("To date", true)], [el("tr", null, el("td", { text: "Loan draws" }), num(main.draws)), el("tr", null, el("td", { text: "Your money" }), num(main.own)), el("tr", { class: "total" }, el("td", { text: "Total" }), num(main.total))]),
          !loans.length || !latest ? null : fold("dev:loan", "Loan balance", function () {
            return [table("tight", [th(""), th("Amount", true)], flatten(loans.map(function (l) {
              return [el("tr", null, el("td", { text: "Drawn so far" }), num(l.draws_to_date)), l.above_draws ? el("tr", null, el("td", { text: "Owed above the draws, likely interest" }), num(l.above_draws)) : null, el("tr", { class: "total" }, el("td", { text: "Balance owed" }), num(-l.balance))];
            }))), para("As Quicken has it.")];
          }),
          !T ? null : fold("dev:timing", "Draws that paid you back for earlier years", function () { return para(T.text); }),
          D.holding_costs ? fold("dev:holding", "Mortgage and utilities", function () { return para("Not in this total. They count as your home, against savings."); }) : null))];
  }

  // ---------------------------------------------------------------- goals
  // ---------------------------------------------------------------- goals
  function setGoal(year, key, cents) {
    var before = JSON.stringify(store.goals);
    if (!store.goals[year]) store.goals[year] = {};
    store.goals[year][key] = cents;
    saveStore();
    offerUndo({ label: "Goal changed", goals: before });
  }
  /** Offer an undo for a short while. It goes away on its own, and when you move to another tab. */
  var undoTimer = null;
  function offerUndo(what, stay) {
    state.undo = what;
    clearTimeout(undoTimer);
    if (stay) return;                                       // wiping every goal of a year keeps its undo until you dismiss it or change tabs
    undoTimer = setTimeout(function () { if (state.undo === what) { state.undo = null; scheduleRender(); } }, 15000);
  }

  function hasGoals(year) { return !!store.goals[year] && Object.keys(store.goals[year]).length > 0; }
  /** Goals opens on the year being planned while this year has nothing to compare with. */
  function goalYear() {
    if (state.goalYear) return state.goalYear;
    var next = String(parseInt(state.year, 10) + 1);
    return DATA.years[state.year] && !defaultsFor(state.year) && !hasGoals(state.year) && years().indexOf(next) !== -1 ? next : state.year;
  }
  function goalsBar(year, F) {
    var data = DATA.years[year], fillIn = data && F.total !== null && !planStart(year) && !hasGoals(year);
    return el("div", { class: "bar" }, toggle(years().map(function (y) { return [y, y]; }), year, function (y) { state.goalYear = y; state.goalMsg = null; writeHash(); render(); }),
      !fillIn ? null : el("button", { type: "button", class: "primary", "data-fill": year, onclick: function () {
        var before = JSON.stringify(store.goals), goals = {};
        planLines().forEach(function (l) { if (F.by[l.key]) goals[l.key] = F.by[l.key].v; });      // to the cent, so the plan adds up to the estimate
        store.goals[year] = goals; saveStore(); offerUndo({ label: "Boxes filled from the estimate", goals: before }); render();
      } }, "Fill in from the estimate"),
      el("button", { type: "button", onclick: exportGoals }, "Save a goals file"),
      el("label", { class: "btn" }, "Load a goals file", el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: importGoals })),
      el("button", { type: "button", onclick: function () {
        var before = JSON.stringify(store.goals); delete store.goals[year]; saveStore(); offerUndo({ label: defaultsFor(year) ? "Goals for " + year + " reset" : "Goals for " + year + " cleared", goals: before }, true); state.said = buysOf(year).length ? "Your big purchases are kept." : ""; state.goalMsg = null; render();
      } }, "Start " + year + " over"),
      el("span", { class: "said", text: state.said || "" }));
  }
  /** What a year comes to by itself: this year's estimate, or next year if nothing changes. {key: {v, items, basis}} and the total. */
  function headingFor(year) {
    var data = DATA.years[year], out = { by: {}, total: null, word: "", from: "" }, E = data ? estimate(data) : null, O = !data && year === DATA.plan.year ? DATA.plan.outlook : null;
    if (E && E.state === "ok" && E.lines) { E.lines.forEach(function (l) { out.by[l.key] = { v: l.end, items: l.items, basis: l.basis, actual: l.actual }; }); out.total = E.exact; out.word = "Estimate at year end"; }
    else if (O && O.lines) { O.lines.forEach(function (l) { out.by[l.key] = { v: l.to_come, items: l.items, basis: l.basis, actual: null }; }); out.total = O.savings; out.word = "If nothing changes"; }
    return out;
  }
  function planGap(gap) { return Math.abs(gap) < 5000 ? "The plan is what you are heading for" : "The plan is about " + amt(C.aboutCents(Math.abs(gap))) + (gap < 0 ? " above" : " below") + " what you are heading for"; }
  function tabGoals() {
    var year = goalYear(), P = planOf(year), data = DATA.years[year], F = headingFor(year), lastYear = String(parseInt(year, 10) - 1), before = DATA.years[lastYear];
    var gap = P.planned !== null && F.total !== null ? F.total - P.planned : null;
    return [keyRow({ l: "Planned savings, " + year, v: P.planned, none: "not set yet", side: P.planned === null ? P.set ? P.set + " of " + P.lines.length + " lines set" : "fill in the boxes below" : null, pills: gap === null ? null : [el("span", { class: "pill " + (gap < 0 ? "warn" : "good"), text: planGap(gap) })] }, [
        F.total === null ? null : tileBox(F.word, "about " + amt(C.aboutCents(F.total)), data ? "see Savings for the lines" : "same pay, rents, bills and usual spending", data ? function () { go("savings"); } : null, exact(F.total), "strong"),
        data ? tileBox("Saved so far", amt(data.views.savings.total), "through " + shortDate(data.through), function () { go("savings"); }, exact(data.views.savings.total)) : null,
        before ? tileBox("Saved in " + lastYear, amt(before.views.savings.total), lastYear === String(DATA.meta.last_year) ? "so far" : "", null, exact(before.views.savings.total)) : null]),
      goalsBar(year, F),
      grid(col(7, planTable(P, F, data, before, year, lastYear), buysCard(year), ownGoals(P, data, year)), col(5, spendTable(P, data, before, year, lastYear)))];
  }
  /** The plan, one row for each line of savings. A click opens the math behind the estimate beside your box. */
  function planTable(P, F, data, before, year, lastYear) {
    var est = F.total !== null, rows = [], width = 2 + (before ? 1 : 0) + (data ? 1 : 0) + (est ? 1 : 0);
    P.lines.forEach(function (l) {
      var f = F.by[l.key], id = "goal:" + l.key, open = !!state.open[id], can = !!(f || l.about), o = can ? opener(function () { state.open[id] = !open; render(); }) : {};
      var box = l.key === "personal" && P.byCats ? el("td", { class: "num", "data-v": l.plan, "data-m": "1" }, el("b", { title: exact(l.plan), text: amt(l.plan) }), el("span", { class: "goal-from", text: "from the categories" })) : planInput(year, l.key, l.l, false, l.sign);
      var name = el("td", o, can ? caret(open) : el("span", { class: "caret" }), l.l); if (can) name.className = "click";
      rows.push(el("tr", { class: open ? "opened" : null, "data-goalrow": l.key }, name, before ? l.now === null ? el("td") : num(l.now) : null, data ? num(l.actual) : null, est ? f ? num(f.v) : el("td") : null, box));
      if (!open) return;
      if (f) {
        rows.push(el("tr", { class: "child why" }, el("td", { colspan: String(width) }, tagPillSafe("estimate"), f.basis)));
        if (f.actual !== null) rows.push(el("tr", { class: "child" }, el("td", { text: "Already in" }), before ? el("td") : null, data ? el("td") : null, num(f.actual), el("td")));
        f.items.forEach(function (i) { rows.push(el("tr", { class: "child" }, el("td", null, C.mathLabel(i, amt), el("span", { class: "hint", text: i.how })), before ? el("td") : null, data ? el("td") : null, num(i.v), el("td"))); });
      }
      if (l.about) rows.push(el("tr", { class: "child why" }, el("td", { colspan: String(width) }, tagPillSafe("typed"), "Your box starts at: " + l.about)));
    });
    if (P.buys.length) rows.push(el("tr", null, el("td", null, el("span", { class: "caret" }), "Big purchases"), before ? el("td") : null, data ? el("td") : null, est ? el("td") : null, num(-P.big)));
    rows.push(el("tr", { class: "total grand" }, el("td", null, el("span", { class: "caret" }), "Savings"), before ? num(before.views.savings.total) : null, data ? num(data.views.savings.total) : null, est ? num(F.total) : null, P.planned === null ? el("td", { class: "num quiet", text: P.set + " of " + P.lines.length + " set" }) : num(P.planned)));
    var notes = (data ? [] : DATA.plan.notes || []).map(para);
    return card(null, null, cardHead("The plan for " + year, el("span", { class: "delta", text: "Savings reads this plan" })), table("tight goals plan", [th(""), before ? th(lastYear + (lastYear === String(DATA.meta.last_year) ? " so far" : ""), true) : null, data ? th(year + " so far", true) : null, est ? th("Heading for", true) : null, th("Your plan", true)], rows),
      notes.length || before ? fold("plan:about", "Where the boxes start", function () { return [before ? para("Every box starts at " + lastYear + (data ? "." : " so far, through " + C.usDate(DATA.plan.based_through) + ".") + " Net pay starts at your newest usual check, and rentals at your newest mortgage payments.") : para("There is no " + lastYear + " in the numbers, so the boxes start empty."), notes]; }) : null);
  }
  function spendTable(P, data, before, year, lastYear) {
    var one = before ? oneOffsOf(year) : (data && data.blocks && data.blocks.one_by_category) || {}, anyOne = Object.keys(one).length > 0, out = oneOffsOut(year);
    function neg(v) { return v ? -v : 0; }
    function catRow(c, child) { return el("tr", { class: child ? "child" : null }, el("td", { text: c.n }), before ? num(neg(c.last)) : null, data ? num(neg(c.actual)) : null, one[c.n] ? num(one[c.n]) : el("td", { class: "num nothing" }), planInput(year, c.key, c.n, true)); }
    var openSmall = !!state.open["plan:small"], o = opener(function () { state.open["plan:small"] = !openSmall; render(); });
    o.class = "click fixedrow" + (openSmall ? " opened" : ""); o["data-more"] = "plan:small";
    function plans(list) { return list.some(function (c) { return c.plan !== null; }) ? num(neg(sum(list.map(function (c) { return c.plan || 0; })))) : el("td", { class: "num quiet", text: "not set" }); }
    function totals(list) { return [before ? num(neg(sum(list.map(function (c) { return c.last || 0; })))) : null, data ? num(neg(sum(list.map(function (c) { return c.actual; })))) : null, num(sum(list.map(function (c) { return one[c.n] || 0; }))), plans(list)]; }
    var rows = P.main.map(function (c) { return catRow(c); });
    if (P.minor.length) rows.push(el("tr", o, el("td", null, caret(openSmall), "Smaller categories, " + P.minor.length), totals(P.minor)), openSmall ? P.minor.map(function (c) { return catRow(c, true); }) : null);
    rows.push(el("tr", { class: "total" }, el("td", { text: "Total" }), totals(P.cats)));
    return card(null, null, el("div", { class: "bar cardhead" }, el("h3", { text: "Spending by category" }), el("span", { class: "spacer" }), !anyOne || !before ? null : el("button", { type: "button", "data-oneoffs": out ? "out" : "in", onclick: function () {
        if (!store.goals[year]) store.goals[year] = {};
        if (out) delete store.goals[year][ONE_OFFS_OUT]; else store.goals[year][ONE_OFFS_OUT] = 1;
        saveStore(); render();
      } }, out ? "Put the " + lastYear + " one-offs back" : "Take the " + lastYear + " one-offs out")),
      table("tight goals plan", [th("Category"), before ? th(lastYear + (lastYear === String(DATA.meta.last_year) ? " so far" : ""), true) : null, data ? th(year + " so far", true) : null, th("One-offs in it", true), th("Your plan", true)], rows),
      P.byCats || !P.cats.some(function (c) { return c.plan !== null; }) ? null : el("p", { class: "note", text: "The plan uses these once every category above the smaller ones has a number." }));
  }
  function ownGoals(P, data, year) {
    var beside = DATA.plan.beside || {}, personal = P.lines.filter(function (l) { return l.key === "personal"; })[0];
    return card(null, null, fold("plan:own", "A goal of your own, apart from the plan", function () {
      return [para("Leave these empty and the plan is what you are held to."), table("tight goals plan", [th(""), th("Your goal", true), th("This plan", true), data ? th("So far", true) : null], [
        el("tr", null, el("td", { text: beside.savings || "Your savings goal" }), planInput(year, "savings", beside.savings || "Your savings goal", false, null, true), P.planned === null ? el("td", { class: "num quiet", text: "not set" }) : num(P.planned), data ? num(data.views.savings.total) : null),
        !P.byCats ? null : el("tr", null, el("td", { text: beside.personal || "Your spending goal" }), planInput(year, "personal", beside.personal || "Your spending goal", true, null, true), num(-personal.plan), data ? num(-data.measures.personal.total) : null)].concat((DATA.plan.other_goals || []).map(function (k) {
          return el("tr", null, el("td", { text: DATA.labels.views[k].label }), planInput(year, k, DATA.labels.views[k].label, false), el("td"), data ? num(data.views[k].total) : null); })))];
    }));
  }
  /** One box of the plan. flip: spending is typed and shown as a plus and kept as a minus. Emptying a box puts its starting number back. */
  function planInput(year, key, label, flip, usual, noStart) {
    var defaults = noStart ? {} : defaultsFor(year) || {}, def = Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : null, g = C.goalFor(store, year, key, defaults), turn = function (v) { return v === null ? null : flip ? (v ? -v : 0) : v; };
    var told = state.goalMsg && state.goalMsg.key === key && state.goalMsg.year === year ? state.goalMsg : null, msg = el("div", { class: "msg" + (told ? " " + told.kind : ""), text: told ? told.text : "" });
    var input = el("input", { class: "goal" + (g.source === "typed" ? " typed" : ""), type: "text", inputmode: "decimal", value: g.cents === null ? "" : amt(turn(g.cents)), title: exact(turn(g.cents)), "aria-label": "Plan for " + label, "data-goal": key, placeholder: "none",
      onchange: function () {
        var empty = input.value.trim() === "", res = C.checkGoal(input.value, turn(def), DATA.goal_rules.typed_number_limits, flip ? "" : usual, amt);
        if (!res.ok) { input.className = "goal badinput"; msg.className = "msg bad"; msg.textContent = res.problem; return; }
        if (flip && res.cents < 0 && !(turn(def) < 0)) { input.className = "goal badinput"; msg.className = "msg bad"; msg.textContent = "Type spending without a minus."; return; }
        if (!empty && turn(res.cents) === g.cents) { input.value = amt(turn(g.cents)); return; }
        if (empty) { var before = JSON.stringify(store.goals); if (store.goals[year]) delete store.goals[year][key]; saveStore(); offerUndo({ label: "Starting number put back", goals: before }); }
        else setGoal(year, key, turn(res.cents));
        state.said = "";
        state.goalMsg = !empty && res.warning ? { key: key, year: year, kind: "warn", text: res.warning } : null;
        scheduleRender();
      }, onfocus: function () { input.select(); }, onkeydown: function (e) { if (e.key === "Enter") input.blur(); } });
    return el("td", { class: "num", "data-v": turn(g.cents), "data-m": "1" }, input, g.source === "typed" ? el("span", { class: "goal-from", text: "you set it" }) : null, msg);
  }
  function changeBuy(id, patch) {
    buys = buys.map(function (p) { if (p.id !== id) return p; var q = {}; Object.keys(p).forEach(function (k) { q[k] = p[k]; }); Object.keys(patch).forEach(function (k) { q[k] = patch[k]; }); q.at = new Date().toISOString(); return q; });
    saveBuys(); scheduleRender();
  }
  function buysOf(year) { return buys.filter(function (p) { return p.year === year && !p.gone; }); }
  /** The bank lines big purchases of a year are linked to: they leave the actuals of the usual lines. */
  function paidLines(year) {
    var all = DATA.tx.filter(function (t) { return String(t.y) === year; });
    return buysOf(year).map(function (p) { return C.findPaid(all, p.paid); }).filter(Boolean);
  }
  function buysCard(year) {
    var list = buysOf(year), data = DATA.years[year], all = data ? DATA.tx.filter(function (t) { return String(t.y) === year && t.v < 0 && t.k.length; }) : [], ids = {};
    var places = ["Home"].concat(((DATA.years[String(DATA.meta.last_year)] || {}).rental || { columns: [] }).columns.slice(0, -1), ["Car", "Travel"]);
    all.forEach(function (t, i) { ids[t.d + "|" + t.p + "|" + t.v + "|" + t.a] = i; });
    var rows = list.map(function (p, i) {
      var n = i + 1, hit = C.findPaid(all, p.paid);
      function box(key, label, width, listId) { var b = el("input", { type: "text", class: "buy " + key, value: p[key], placeholder: label, "aria-label": label + ", purchase " + n, list: listId || null, onchange: function () { var o = {}; o[key] = b.value.trim(); changeBuy(p.id, o); }, onkeydown: function (e) { if (e.key === "Enter") b.blur(); } }); return b; }
      var when = el("select", { class: "buy when", "aria-label": "When, purchase " + n, onchange: function () { changeBuy(p.id, { when: when.value }); } }, [["", "Any time"]].concat(MONTHS.map(function (m, k) { return [("0" + (k + 1)).slice(-2), m]; })).map(function (o) { return el("option", { value: o[0], selected: o[0] === p.when }, o[1]); }));
      var msg = el("div", { class: "msg" }), est = el("input", { type: "text", class: "goal buy", inputmode: "decimal", value: p.estimate ? amt(p.estimate) : "", placeholder: "0", "aria-label": "Estimate, purchase " + n, onfocus: function () { est.select(); }, onkeydown: function (e) { if (e.key === "Enter") est.blur(); },
        onchange: function () { var r = C.checkGoal(est.value, null, DATA.goal_rules.typed_number_limits, "", amt); if (!r.ok) { est.className = "goal buy badinput"; msg.className = "msg bad"; msg.textContent = r.problem; return; } changeBuy(p.id, { estimate: Math.abs(r.cents || 0) }); } });
      var paid;
      if (p.paid) paid = el("td", { class: "num" }, el("span", { title: exact(-p.paid.v), text: amt(-p.paid.v) }), hit ? null : el("span", { class: "pill warn", text: "not in Quicken now" }), " ", el("button", { type: "button", class: "linkbtn", "aria-label": "Unlink the payment, purchase " + n, onclick: function () { changeBuy(p.id, { paid: null }); } }, "unlink"));
      else if (!data) paid = el("td", { class: "num quiet", text: "" });
      else {
        var near = all.slice().sort(function (a, b) { return Math.abs(-a.v - p.estimate) - Math.abs(-b.v - p.estimate); }).slice(0, 15);
        var pick = el("select", { class: "buy", "aria-label": "Payment, purchase " + n, onchange: function () { var t = near[Number(pick.value)]; if (t) changeBuy(p.id, { paid: { d: t.d, p: t.p || "", v: t.v, a: t.a } }); } }, el("option", { value: "" }, "Pick the payment"), near.map(function (t, k) { return el("option", { value: String(k) }, amt(-t.v) + ", " + (t.p || t.c) + ", " + C.usDate(t.d)); }));
        paid = el("td", { class: "num" }, pick);
      }
      return el("tr", { "data-buy": p.id }, el("td", null, box("what", "What")), el("td", null, box("for", "For", null, "buy-places")), el("td", null, when), el("td", { class: "num" }, est, msg), paid,
        el("td", null, el("button", { type: "button", class: "linkbtn", "aria-label": "Remove purchase " + n, onclick: function () { var before = JSON.stringify(buys); changeBuy(p.id, { gone: true }); offerUndo({ label: "Purchase removed", buys: before }); } }, "remove")));
    });
    var total = sum(list.map(function (p) { return p.estimate; }));
    if (rows.length) rows.push(el("tr", { class: "total" }, el("td", { colspan: "3", text: "Total" }), num(total), num(sum(list.map(function (p) { return p.paid ? -p.paid.v : 0; }))), el("td")));
    return card("Big purchases", null, el("datalist", { id: "buy-places" }, places.map(function (x) { return el("option", { value: x }); })),
      rows.length ? table("tight buys", [th("What"), th("For"), th("When"), th("Estimate", true), th("Paid", true), th("")], rows) : null,
      el("div", { class: "bar more-bar" }, el("button", { type: "button", "data-add": "buy", onclick: function () {
        buys = buys.concat([{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), year: year, what: "", "for": "", when: "", estimate: 0, paid: null, at: new Date().toISOString(), gone: false }]); saveBuys(); render();
        var boxes = document.querySelectorAll("input.buy.what"); if (boxes.length) boxes[boxes.length - 1].focus();
      } }, "Add a big purchase")));
  }
  function exportGoals() {
    var blob = new Blob([JSON.stringify({ app: "Finance Hub", schema: store.schema, saved_at: new Date().toISOString(), goals: store.goals, notes: store.notes, choices: choices, purchases: buys, more: extra }, null, 1)], { type: "application/json" });
    var a = el("a", { href: URL.createObjectURL(blob), download: "finance-hub-goals-" + new Date().toISOString().slice(0, 10) + ".json" });
    document.body.appendChild(a); a.click(); a.remove();
    state.said = "Goals file saved to your Downloads folder."; render();
  }
  function importGoals(e) {
    var file = e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var incoming = C.readStore(String(reader.result), DATA.goal_rules.typed_number_limits.max_abs_cents);
      var theirChoices = C.readChoices(String(reader.result)), nChoices = Object.keys(theirChoices).length;
      var theirBuys = C.readPurchases(String(reader.result), DATA.goal_rules.typed_number_limits.max_abs_cents), nBuys = theirBuys.filter(function (p) { return !p.gone; }).length;
      var theirMore = C.readMore(String(reader.result), DATA.goal_rules.typed_number_limits.max_abs_cents), nMore = theirMore.worth.length + C.moreCount(theirMore);
      e.target.value = "";
      if (incoming.unreadable || (!incoming.count && !incoming.notes.length && !nChoices && !theirBuys.length && !nMore)) { state.said = "That file has no goals, notes or choices the hub can read. Nothing was changed."; return render(); }
      var before = { goals: JSON.stringify(store.goals), notes: JSON.stringify(store.notes), choices: JSON.stringify(choices), buys: JSON.stringify(buys), more: JSON.stringify(extra) };
      if (theirBuys.length) { buys = C.mergePurchases(buys, theirBuys); saveBuys(); }      // a file from before 1.6.0 has none, and leaves the ones here alone
      if (nMore) { extra = C.mergeMore(extra, theirMore); saveMore(); }                     // the same for a file from before 1.7.0
      if (nChoices) { choices = C.mergeChoices(choices, theirChoices); saveChoices(); }
      if (!incoming.count && !incoming.notes.length) {
        offerUndo({ label: "Goals file loaded", choices: before.choices, buys: before.buys, more: before.more });
        state.said = "Loaded " + file.name + ": " + plural(nChoices, "choice", "choices") + " on recommendations and " + plural(nBuys, "big purchase", "big purchases") + (nMore ? ", and what you added to net worth" : "") + "."; return render();
      }
      var merged = C.mergeStore(store, incoming), years = Object.keys(incoming.goals), added = merged.notes.length - store.notes.length;
      store.goals = merged.goals; store.notes = merged.notes; saveStore();
      offerUndo({ label: "Goals file loaded", goals: before.goals, notes: before.notes, choices: before.choices, buys: before.buys, more: before.more });
      state.said = "Loaded " + file.name + ": " + (years.length ? plural(incoming.count, "goal", "goals") + " for " + years.join(" and ") + " (other years kept)" : "no goals") + ", " + plural(added, "new note", "new notes") + (nBuys ? ", " + plural(nBuys, "big purchase", "big purchases") : "") + "." + (incoming.note ? " " + incoming.note : "");
      render();
    };
    reader.readAsText(file);
  }

  // ---------------------------------------------------------------- action items
  /** Flags, questions and data checks, sorted once for the tab, its count and Overview. */
  function flagList() {
    var F = DATA.flags || { items: [], where: {}, hidden: [] }, out = { act: [], look: [], ask: [], done: [], data: [], stop: [] };
    F.items.forEach(function (f) {
      if (extra.handled[f.id] && extra.handled[f.id].on) return out.done.push(f);
      if (f.group === "question") out.ask.push(f); else if (f.level === "act") out.act.push(f); else out.look.push(f);
    });
    allChecks().forEach(function (c) {
      if (F.hidden.indexOf(c.id) !== -1) return;
      var where = c.level === "stop" || c.id === "data_age" ? "stop" : F.where[c.id] === "question" ? "ask" : F.where[c.id] === "flag" || c.level === "fix" ? "look" : "data", id = "check|" + c.id + "|" + mark(c.title + c.detail);      // marked handled for what it says now: one more line, or one more month, and it is back
      var f = { id: id, check: c, level: c.level, title: checkTitle(c), why: c.detail, "do": c.fix, amount: null, items: c.items || [] };
      if (where !== "stop" && where !== "data" && extra.handled[id] && extra.handled[id].on) return out.done.push(f);
      out[where].push(f);
    });
    return out;
  }
  /** A short mark for a text, so a changed text is told from the one before it. */
  function mark(text) { var h = 5381; for (var i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) >>> 0; return h.toString(36); }
  function flagCard(f, kind) {
    var id = "flag:" + f.id, open = !!state.open[id], c = kind === "ask" ? null : f.check, lines = f.check ? (kind === "ask" ? f.check.items || [] : null) : linesOf(f.ix || []);
    var always = kind === "stop", o = always ? {} : opener(function () { state.open[id] = !open; render(); });
    o.class = "flag-main" + (always ? "" : " click"); if (!always) o["aria-expanded"] = open ? "true" : "false";
    var dot = kind === "ask" ? "ask" : kind === "done" ? "done" : kind === "act" || kind === "stop" ? "bad" : kind === "data" ? "plain" : "warn";
    return el("div", { class: "flag " + kind + (open ? " opened" : ""), "data-flag": f.id }, el("div", o, el("span", { class: "dot " + dot, "aria-hidden": "true" }), el("h4", { text: f.title }), f.amount === null || f.amount === undefined || kind === "ask" ? null : el("b", { class: "num", title: exact(f.amount), text: amt(Math.abs(f.amount)) }), always ? null : caret(open)),
      !open && !always ? null : el("div", { class: "flag-body" }, f.why ? el("p", { text: f.why }) : null, el("p", { class: "do" }, kind === "stop" ? null : el("b", { text: "What to do: " }), f["do"]),
        open && c && c.items && c.items.length ? itemTable(c.items, "fix:" + c.id) : null,
        el("div", { class: "fix-links" }, lines && lines.length ? el("button", { type: "button", class: "linkbtn", onclick: function () { openLines(f.title, lines, "category"); } }, "See the " + plural(lines.length, "line", "lines")) : null,
          c && c.items && c.items.length && !open ? el("button", { type: "button", class: "linkbtn", onclick: function () { state.open[id] = true; render(); } }, "See the " + plural(c.items.length, "line", "lines")) : null,
          kind === "stop" || kind === "data" ? null : el("button", { type: "button", class: "linkbtn", "data-handle": f.id, onclick: function () { var before = JSON.stringify(extra); setMore("handled", f.id, { on: kind !== "done" }); offerUndo({ label: kind === "done" ? "Put back" : "Marked handled", more: before }); render(); } }, kind === "done" ? "Put it back" : kind === "ask" ? "Answered" : "Handled"))));
  }
  function tabActions() {
    var F = flagList(), act = F.stop.concat(F.act), W = DATA.flags && DATA.flags.watch, recs = REC && REC.items ? recView() : null;
    var top = !recs ? [] : recs.items.filter(function (it) { return recs.state[it.id].state === "open" && it.ranked && !it.under && !it.heading && it.kind !== "once"; });
    function box(title, list, kind, none) { return card(null, null, cardHead(title, el("span", { class: "count-of", text: String(list.length) })), list.length ? list.map(function (f) { return flagCard(f, F.stop.indexOf(f) !== -1 ? "stop" : kind); }) : el("p", { class: "note", text: none })); }
    return [keyRow({ l: "To act on", v: act.length, raw: String(act.length), side: act.length === 1 ? "thing" : "things" }, [tileBox("Worth a look", String(F.look.length), "unusual, may be fine"), tileBox("Questions for you", String(F.ask.length), "things I can't work out"),
        !recs ? null : tileBox(REC.rules.names.tab, String(top.length), top.length ? "the first is worth " + (top[0].up_to ? "up to " : "") + amt(top[0].amount) + " " + kindText(top[0]) : "none open")]),
      grid(col(7, box("Act on these", act, "act", "Nothing is late, missed or charged twice."), F.look.length ? box("Worth a look", F.look, "look", "") : null),
        col(5, box("Questions: what I don't understand", F.ask, "ask", "None right now."),
          !W ? null : card(null, null, cardHead("What every update looks for"), el("ul", { class: "watchlist" }, W.map(function (w) { return el("li", { class: w.n ? "hit" : null }, el("span", { class: "mark", "aria-hidden": "true", text: w.n ? "!" : "\u2713" }), w.l, w.n ? el("b", { text: String(w.n) }) : null); }))),
          F.done.length ? card(null, null, fold("flags:done", "Handled, " + F.done.length, function () { return F.done.map(function (f) { return flagCard(f, "done"); }); })) : null)),
      el("h2", { class: "sec", id: "recs", text: REC ? REC.rules.names.tab : "Recommendations" }), REC ? recList() : card(null, null, el("p", { text: "Fills in after the next refresh of the numbers." })),
      F.data.length ? card(null, null, fold("flags:data", "Checks on the data, " + F.data.length, function () { return [para("Lines in Quicken that are worth cleaning up some day. None of them needs you now. Nothing here changes Quicken."), F.data.map(function (f) { return flagCard(f, "data"); })]; })) : null];
  }
  // ---------------------------------------------------------------- fix, save, how, status
  function itemTable(items, sortId) {
    return table("tight", [th("Date"), th("Account"), th("Payee"), th("Category"), th("Tag"), th("Amount", true)], items.map(function (i) {
      return el("tr", null, dateTd(i.d), el("td", { text: i.a }), el("td", { text: i.p }), el("td", { text: i.c || "" }), el("td", { text: i.t || "" }), num(i.v));
    }), sortId);
  }
  /** Days since the last bank line, or null when today's date is before it. */
  function staleDays() {
    var today = new Date(), todayIso = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
    var age = C.ageDays(DATA.meta.export_last_date, todayIso);
    return age !== null && age > DATA.data_age.warn_after_days ? age : null;
  }
  /** The builder's checks plus the one only the app can make: how old the data is today. */
  function allChecks() {
    var list = DATA.checks.slice(), age = staleDays();
    if (age !== null) list.unshift({ id: "data_age", level: "fix", title: DATA.data_age.title.replace("{days}", age), detail: "The last bank line is dated " + C.usDate(DATA.meta.export_last_date) + ".", fix: DATA.data_age.fix, items: [] });
    return list;
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  /** A check's title, without the year in front when it is the year the hub is showing anyway. */
  function checkTitle(c) { return c.title.replace(/^(\d{4}): /, function (m, yr) { return yr === String(DATA.meta.last_year) ? "" : m; }); }

  // ---------------------------------------------------------------- recommendations
  // ---------------------------------------------------------------- recommendations
  function fill(text, vals) { return String(text || "").replace(/\{(\w+)\}/g, function (m, k) { return vals[k] === undefined ? "" : vals[k]; }); }
  /** The list with the saved choices laid over it. The tab and the top of Overview both read this, so they cannot disagree. */
  function recView() { return C.recView(REC.items, choices, REC.rules, amt); }
  function choose(it, kind, stateName, reopened) {
    var before = JSON.stringify(choices), old = choices[it.id], accounts = C.recAccounts(it);
    // an account whose bank pull is behind: what posted on it after its own date is not on the page yet, so it counts as after the choice
    var reach = C.recReach(it.follow, accounts), on = reach && reach < (REC.lines_through || REC.through) ? reach : REC.through;
    var earlier = C.recEarlier(old, !!stateName, on), rooms = it.rooms;
    // a choice taken back is kept with its time, so an older goals file cannot bring it back
    choices[it.id] = { state: stateName || "open", on: on, at: new Date().toISOString(), amount: it.amount, kind: kind, event: it.event || "" };
    // Done after Doing it counts from the day it was marked Doing it: the bill may have dropped, or the room filled, in between
    var worked = stateName === "done" && old && old.state === "doing" && !reopened;
    var base = !stateName ? null : worked && old.base ? old.base : C.recBase(it.follow, on, accounts);
    if (worked) { choices[it.id].from = old.on; choices[it.id].event = old.event; accounts = old.accounts || accounts; rooms = old.rooms || rooms; }
    if (base) choices[it.id].base = base;
    if (accounts.length) choices[it.id].accounts = accounts;
    if (rooms) choices[it.id].rooms = rooms;
    if (earlier.length) choices[it.id].earlier = earlier;
    saveChoices();
    offerUndo({ label: stateName ? "Marked " + REC.rules.names[stateName] : "Choice taken back", choices: before });
    render();
  }
  function choiceCount() { return Object.keys(choices).filter(function (k) { return choices[k].state !== "open"; }).length; }
  function recButtons(it, kind, st) {
    var N = REC.rules.names;
    if (st !== "open") return el("span", { class: "rec-buttons" }, st === "doing" ? el("button", { type: "button", onclick: function (e) { e.stopPropagation(); choose(it, kind, "done"); } }, N.done) : null, el("button", { type: "button", onclick: function (e) { e.stopPropagation(); choose(it, kind, null); } }, N.undo));
    return el("span", { class: "rec-buttons" }, ["doing", "done", "no"].map(function (k) {
      return el("button", { type: "button", onclick: function (e) { e.stopPropagation(); choose(it, kind, k, true); } }, N[k]);
    }));
  }
  function recAmount(it) {
    var N = REC.rules.names, cents = it.amount;
    if (cents === null || cents === undefined || (!it.ranked && !it.heading && it.finder !== "idea")) return el("div", { class: "rec-amount none" }, el("span", { class: "rec-kind", text: N.not_ranked }));
    return el("div", { class: "rec-amount", title: exact(cents) }, el("span", { class: "rec-figure", text: (it.up_to ? "up to " : "") + amt(cents) }),
      el("span", { class: "rec-kind", text: it.heading ? N.short + ", " + (it.x && it.x.period ? it.x.period : "") : kindText(it) }));
  }
  function labelPill(it) {
    var N = REC.rules.names;
    return el("span", { class: "pill " + (it.label === "firm" ? "good" : it.label === "estimate" ? "plain" : "warn"), title: N.label_means[it.label], text: N.labels[it.label] });
  }
  function recPills(it) {
    var N = REC.rules.names;
    return el("span", { class: "rec-pills" }, it.heading ? null : labelPill(it),
      it.stale ? el("span", { class: "pill bad", text: N.stale }) : null,
      it.reviewed || !REC.review.written ? null : el("span", { class: "pill plain", title: REC.rules.text.page.not_reviewed_tip, text: N.not_reviewed }));
  }
  /** The math behind an item. A price per charge is shown to the cent, because it is multiplied; every total is in whole dollars like the rest of the hub. */
  function mathTable(it, alone) {
    var P = REC.rules.text.page, rows = it.math.concat(alone && it.alone ? it.alone.math : []);
    return [table("tight", [th(P.math), th("", true), th("")], rows.map(function (m) {
      return el("tr", null, el("td", { text: m.l }), m.v === undefined ? cnt(m.n) : m.c ? el("td", { class: "num", "data-v": m.v, "data-m": "1", text: C.money(m.v) }) : num(m.v), el("td", { class: "note", text: m.t || "" }));
    })), (it.notes || []).map(function (n) { return el("p", { class: "note", text: n }); }),
      (it.facts || []).map(function (f) { return el("p", { class: "note", text: fill(P.fact, { what: f.what, source: f.source, date: C.usDate(f.date), until: C.usDate(f.until) }) + (f.stale ? " (" + REC.rules.names.stale + ")" : "") }); }),
      it.rank_why ? el("p", { class: "note", text: it.rank_why }) : null];
  }
  function openRec(it, alone) { state.drill = { title: it.do, lines: it.items || [], math: mathTable(it, alone), groupBy: "category", picked: null }; render(); }
  function followText(follow, choice) {
    var r = C.recFollow(follow, choice.from || choice.on, REC.lines_through || REC.through, choice.base, choice), F = REC.rules.follow, v = {};
    Object.keys(r.vals).forEach(function (k) {
      var x = r.vals[k];
      if (k === "out") return;
      v[k] = k === "list" ? x.map(function (g) { return g[0] + " at " + amt(g[1]); }).join(", ") : k === "date" || k === "through" ? C.usDate(x) : k === "n" || k === "label" || k === "why" ? x : k === "dir" ? F[x] : amt(x);
    });
    v.s = r.vals.n === 1 ? "" : "s"; v.after = REC.rules.fees_after;
    var text = r.key === "none" && r.vals.why ? r.vals.why : fill(F[r.key], v);
    // the bank has not confirmed this account as far as the export runs: say how far the line above can see
    var reach = C.recReach(follow, choice.accounts);
    (r.vals.out || []).forEach(function (o) {
      var rentsOf = function (l) { return l.length ? l.map(amt).join(", ") : F.raise_empty; };
      text += " " + fill(o.short ? F.raise_short : F.raise_out, { where: o.where, n: o.months, of: r.vals.n, s: r.vals.n === 1 ? "" : "s", then: rentsOf(o.then), now: rentsOf(o.now) });
    });
    return text + (choice.until ? " " + fill(REC.rules.text.page.until, { date: C.usDate(choice.until) }) : reach && reach < REC.export_through ? " " + fill(F.behind, { date: C.usDate(reach) }) : "");
  }
  /** What each Done on an item really saved: the earlier ones, then the last one, also while the item is open again because of something new. */
  function savedText(follow, c, st) {
    var marks = c ? (c.earlier || []).concat(st.state === "done" || (st.again && st.again.state === "done") ? [c] : []) : [];
    return marks.map(function (m) { return markedText(m) + " " + followText(follow, m); });
  }
  function savedLines(cls, follow, c, st) { return savedText(follow, c, st).map(function (t) { return el(cls === "note" ? "div" : "p", { class: cls, text: t }); }); }
  /** What kind of amount an item has. A list of charges still open whose prices do not all hold still is not simply a year. */
  function kindText(it) {
    var K = REC.rules.names.kinds, ch = choices, mixed = (it.parts || []).some(function (p) { return p.steady === false && C.recState({ amount: p.amount, kind: "year", event: p.event }, ch[p.id], REC.rules.floors).state === "open"; });
    return mixed ? K.mixed : K[it.kind] || "";
  }
  /** When a choice was made, and the date the bank lines reached then: what posted after that date is what the follow-up counts. */
  function markedText(c) {
    var day = /^\d{4}-\d\d-\d\d/.test(c.at || "") ? c.at.slice(0, 10) : c.on;
    if (c.from) return fill(REC.rules.text.page.marked_from, { state: REC.rules.names[c.state], day: C.usDate(day), on: C.usDate(c.from), was: REC.rules.names.doing });
    return fill(REC.rules.text.page.marked, { state: REC.rules.names[c.state], day: C.usDate(day), on: C.usDate(c.on) });
  }
  function opener(fn) { return { role: "button", tabindex: "0", onclick: fn, onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } } }; }
  /** One recommendation. alone: a short rental with nothing open under it, shown with its own next step and buttons. */
  function recCard(it, st, kids, alone) {
    var N = REC.rules.names, T = REC.rules.text, P = T.page, s = st[it.id], open = s.state === "open" || s.state === "parts";
    var hasParts = (it.parts || []).length > 0;
    var parts = hasParts ? table("tight", [th(P.charge), th(it.parts.some(function (p) { return p.steady === false; }) ? P.a_year_mixed : P.a_year, true), th("")], it.parts.map(function (p) {
      var ps = st[p.id], c = choices[p.id];
      return el("tr", { class: ps.state === "open" ? null : "quiet", "data-part": p.id }, el("td", null, p.l, ps.state !== "open" ? el("span", { class: "pill plain", text: N[ps.state] }) : null,
        ps.again ? el("div", { class: "note", text: fill(p.resumed ? T.charging_again : T.price_rose, { state: N[ps.again.state], on: C.usDate(ps.again.on) }) }) : null,
        ps.back ? el("div", { class: "note", text: fill(T.back, { then: amt(ps.back.then), now: amt(ps.back.now) }) }) : null,
        savedLines("note", p.follow, c, ps)), num(p.amount), el("td", null, recButtons(p, "year", ps.state)));
    }), "rec-parts") : null;
    var c = choices[it.id], id = "rec:" + it.id, shown = !!state.open[id], attrs = opener(function () { state.open[id] = !shown; render(); });
    attrs.class = "rec-main click"; attrs["aria-expanded"] = shown ? "true" : "false";
    var showNext = !it.heading || alone, foot = !((it.heading && !alone) || hasParts);
    return el("div", { class: "rec" + (it.heading ? " rec-heading" : "") + (open ? "" : " rec-quiet") + (shown ? " opened" : ""), "data-rec": it.id },
      el("div", attrs, caret(shown), el("h4", { text: it.do }), recAmount(it)),
      !shown ? null : el("div", { class: "rec-detail" }, el("p", { text: it.why }),
        showNext ? el("p", { class: "rec-next" }, el("b", { text: "Next step: " }), alone && it.alone ? it.alone.next : it.next) : null,
        s.again ? el("p", { class: "note", text: fill(T.handled_before, { state: N[s.again.state], on: C.usDate(s.again.on) }) + (s.again.worth ? " " + fill(T.posted_since, { worth: amt(s.again.worth) }) : "") + (it.left ? " " + fill(T.asked_before, { n: it.left, s: it.left === 1 ? "" : "s", state: N[s.again.state], on: C.usDate(s.again.on) }) : "") }) : null,
        s.back ? el("p", { class: "note", text: fill(T.back, { then: amt(s.back.then), now: amt(s.back.now) }) }) : null,
        it.needs && !it.heading ? el("p", { class: "note" }, el("b", { text: N.needs + ": " }), it.needs) : null,
        savedLines("rec-follow", it.follow, c, s),
        s.state === "doing" && c ? el("p", { class: "note", text: markedText(c) }) : null,
        parts,
        el("div", { class: "rec-foot" }, foot ? recButtons(it, it.kind, s.state) : null, el("button", { type: "button", class: "linkbtn", "data-math": it.id, onclick: function () { openRec(it, alone); } }, P.see_math), recPills(it))),
      kids && kids.length ? el("div", { class: "rec-kids" }, kids) : null);
  }
  /** The accounts whose lines are not used, said the same way on all three views of the tab. */
  function leftOut(list) {
    return (list || []).map(function (o) { return el("p", { class: "note flagnote", text: fill(REC.rules.text.left_out, { lines: o.lines, s: o.lines === 1 ? "" : "s", account: o.account, why: o.why }) }); });
  }
  function recList() {
    var N = REC.rules.names, T = REC.rules.text, P = T.page, V = recView(), st = V.state, items = V.items;
    var byId = {}; items.forEach(function (it) { byId[it.id] = it; });
    function is(it, name) { return st[it.id].state === name; }
    function folded(it) { return items.filter(function (x) { return x.under === it.id; }); }
    function causes(it) { return items.filter(function (x) { return x.group === it.group && !x.heading && !x.under && is(x, "open") && x.kind !== "once"; }); }
    function cardFor(it) {
      var under = it.heading ? causes(it) : [];
      var kids = under.map(function (x) { return recCard(x, st); });
      folded(it).forEach(function (x) { kids.push(el("p", { class: "note click", "data-under": x.id, onclick: function () { openRec(x); } }, fill(T.covers, { title: x.do }), more())); });
      return recCard(it, st, kids, it.heading && !under.length);
    }
    var headed = {}; items.forEach(function (it) { if (it.heading && is(it, "open")) headed[it.group] = true; });
    var all = items.filter(function (it) { return is(it, "open") && !it.under && !(it.group && headed[it.group] && !it.heading && it.kind !== "once"); });
    var openYear = all.filter(function (it) { return !it.more; }), later = all.filter(function (it) { return it.more; });
    // ranked ones first, then the one-time ones, then those with no amount yet
    function place(it) { return it.kind === "once" ? 1 : (it.heading && causes(it).length) || (it.ranked && it.score && !it.stale) ? 0 : 2; }
    var list = [0, 1, 2].map(function (k) { return openYear.filter(function (it) { return place(it) === k; }); });
    // what he set aside stays quiet here too
    var ch = REC.changes, told = (ch.list || []).filter(function (c) { return (st[c.id] || choices[c.id] || {}).state !== "no"; });
    var changed = ch.first ? null : foldCard("recfold:changed", N.changed, told.length, function () {
      return [para(fill(T.since, { date: C.usDate(ch.since) })), told.length ? el("ul", { class: "plain changes" }, told.map(function (c) {
        return el("li", { class: byId[c.id] ? "click" : null, onclick: byId[c.id] ? function () { openRec(byId[c.id]); } : null },
          el("span", { class: "pill " + (c.what === "solved" ? "good" : c.what === "new" || c.what === "bigger" ? "warn" : "plain"), text: N.changes[c.what] }), el("span", { text: " " + c.text }));
      })) : para(T.none_since), told.length && choiceCount() ? el("p", { class: "note", text: P.changed_note }) : null];
    });
    function foldCard(key, label, count, body) {
      var isOpen = !!state.open[key];
      return card(null, null, el("button", { type: "button", class: "fold", "data-fold": key, onclick: function () { state.open[key] = !isOpen; render(); } }, caret(isOpen), label + " (" + count + ")"), isOpen ? body() : null);
    }
    function foldRecs(some) { return fold("recs:more", N.see_more || "See more", function () { return some.map(function (it) { return cardFor(it); }); }); }
    function marked(name, label) {
      var list = items.filter(function (it) { return is(it, name); });
      var partsHere = []; items.forEach(function (it) { (it.parts || []).forEach(function (p) { if (st[p.id].state === name) partsHere.push(p); }); });
      var past = Object.keys(REC.past || {}).filter(function (id) { return choices[id] && choices[id].state === name; });
      if (!list.length && !past.length && !partsHere.length) return null;
      return foldCard("recfold:" + name, label, list.length + past.length + partsHere.length, function () {
        return [list.map(function (it) { return recCard(it, st, null, it.heading); }),
          partsHere.map(function (p) {
            var c = choices[p.id];
            return el("div", { class: "rec rec-quiet", "data-part": p.id }, el("div", { class: "rec-text" }, el("h4", { text: fill(P.inside, { part: p.l, name: REC.rules.finders.repeat }) }),
              savedLines("rec-follow", p.follow, c, st[p.id]), name !== "done" && c ? el("p", { class: "note", text: markedText(c) }) : null),
              el("div", { class: "rec-foot" }, recButtons(p, "year", name)));
          }),
          past.map(function (id) {
            var p = REC.past[id], c = choices[id];
            return el("div", { class: "rec rec-quiet" }, el("div", { class: "rec-text" }, el("h4", { text: p.title }), el("p", { class: "note", text: N.gone + "." }),
              savedLines("rec-follow", p.follow, c, { state: name === "doing" ? "done" : name })),
              el("div", { class: "rec-foot" }, recButtons({ id: id, amount: p.amount, event: p.event, follow: p.follow }, p.kind, name)));
          })];
      });
    }
    return [
      card(N.open_list, null, openYear.length ? list.map(function (some) { return some.map(function (it) { return cardFor(it); }); }) : el("p", { text: P.nothing_open }),
        leftOut(REC.left_out), later.length ? foldRecs(later) : null,
        fold("recs:how", "How these are picked", function () { return [para(fill(P.hero, { date: C.usDate(REC.through) }).replace(/^open, /, "Open, ")), para(P.intro), para(REC.review.status)]; })),
      changed,
      marked("doing", N.doing), marked("done", N.done), marked("no", N.no),
      REC.not_found.length ? foldCard("recfold:notfound", N.not_found, REC.not_found.length, function () {
        return el("ul", { class: "plain" }, REC.not_found.map(function (f) { return el("li", { text: f.name + (f.why ? ". " + f.why : "") }); }));
      }) : null
    ];
  }

  // ---------------------------------------------------------------- how it works, status
  function howToggle() { return el("div", { class: "bar picker" }, toggle([["words", "Look it up"], ["status", "Status"]], state.how, function (v) { state.how = v; go(); })); }
  function tabHow() {
    if (state.how === "status") return tabStatus();
    var hits = C.search(DATA.how.entries, state.howQuery), T = DATA.tabs;
    var input = el("input", { class: "search", type: "search", placeholder: "Search a word, like savings or mortgage", value: state.howQuery, "aria-label": "Search How it works",
      oninput: function () { state.howQuery = input.value; var pos = input.selectionStart; render(); var again = document.querySelector("input.search"); again.focus(); again.setSelectionRange(pos, pos); } });
    return [howToggle(), processStrip(),
      !T ? null : card("Real or created? What each label means", null, el("div", { class: "taglist" }, T.order.map(function (t) { return el("div", null, tagPill(t), el("p", { text: T.tags[t].means })); }))),
      card(null, null, el("div", { class: "bar" }, input, el("span", { class: "delta", text: hits.length + " of " + DATA.how.entries.length + " entries" })), hits.length ? el("dl", { class: "how" + (state.howQuery.trim() ? "" : " short") }, hits.map(function (e) {
        var id = "how:" + e.term, open = !!state.howQuery.trim() || !!state.open[id];      // a search shows the words at once; without one, a click on a term does
        return el("div", null, el("dt", null, el("button", { type: "button", class: "fold", "aria-expanded": open ? "true" : "false", onclick: function () { state.open[id] = !open; render(); } }, caret(open), e.term)), open ? el("dd", { text: e.text }) : null);
      })) : el("p", { text: "No entry has those words." }))];
  }
  function tabStatus() {
    var m = DATA.meta;
    function cents(v) { return el("td", { class: "num", "data-v": v, "data-m": "1", text: C.money(v) }); }       // the bank comparison is always to the cent
    var bank = C.bankSummary(DATA.accounts_status);
    var acc = DATA.accounts_status.map(function (s) {
      var state = s.pull === null ? null : s.matched || (s.diff ? "never" : "now");
      var pill = state === null ? el("span", { class: "pill plain", text: "Not compared" })
        : state === "never" ? el("span", { class: "pill bad", text: "Off by " + C.money(s.diff) })
        : state === "changed" ? el("span", { class: "pill bad", title: "This account matched the bank pull. Since then a line it held at that moment was removed or given another amount. Action items lists the lines.", text: "Off by " + C.money(s.diff) })
        : state === "earlier" ? el("span", { class: "pill plain", title: "Quicken matched the bank's balance in this pull. The lines added since explain the whole difference, and no bank balance has confirmed them yet." + (s.early ? " " + plural(s.early, "of them is", "of them are") + " dated well before the pull. Action items lists what to check." : ""), text: "Matched, then " + plural(s.since, "line", "lines") + " added" })
        : el("span", { class: "pill good", text: "Matches" });
      var since = state !== "earlier" ? el("td", { class: "num nothing", "data-v": 0, text: "" })
        : el("td", { class: "num", "data-v": s.diff, "data-m": "1", title: "The lines added since this account matched the bank come to " + C.money(s.diff) + ".", text: C.money(s.diff) });
      return el("tr", null, el("td", { text: s.label }), cents(s.quicken), s.pull === null ? el("td", { class: "num missing", text: "not in the pull" }) : cents(s.pull), el("td", null, pill), bank.moved ? since : null);
    });
    var checked = START.lastCheck();
    function clock(d) { return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
    var facts = [["App version", window.HUB_APP_VERSION], ["Data built", C.usDate(m.built_at.slice(0, 10)) + " at " + m.built_at.slice(11, 16)], ["Built by builder version", m.builder_version + ", rules version " + m.rules_version],
      ["Quicken export", m.export_file], ["Last bank line", C.usDate(m.export_last_date)], ["Bank pull file", m.pull_file || "none loaded"], ["Bank pull as of", C.usDate(m.pull_as_of) || "none"],
      ["Earlier export for comparison", DATA.previous ? DATA.previous.export_file : DATA.since_words ? DATA.since_words.none : "none yet"], ["Years with data", Object.keys(DATA.years).join(", ")],
      ["Amounts are shown", RULE === "whole_dollars" ? "Rounded to the dollar. Point at one for the cents." : "To the cent"],
      ["Goals are kept", "In this browser, and in goals files you save"],
      REC ? [REC.rules.names.tab, REC.review.status] : null,
      REC ? ["Choices on recommendations", plural(choiceCount(), "choice", "choices") + " kept in this browser"] : null,
      ["Numbers come from", START.where()]];
    if (!START.local) facts.push(["Last looked for newer", (!checked ? "Not yet" : (checked.toDateString() === new Date().toDateString() ? "Today" : checked.toLocaleDateString()) + " at " + clock(checked)) + ""]);
    var source = START.local ? null : el("div", { class: "bar", style: "margin-top:10px" },
      el("button", { type: "button", onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; b.textContent = "Looking...";
        START.checkNow(function (what, why) { state.said = what === "newer" ? "Newer numbers found." : what === "same" ? "These are the newest numbers." : what === "busy" ? "Already looking." : what === "nokey" ? "The access key is no longer in this browser. Reload the page to paste it again." : why || "Could not look just now."; render(); });
      } }, "Look for newer numbers now"),
      state.forget ? [el("span", { class: "said", text: "Remove the key? The page will ask for it again." }),
          el("button", { type: "button", onclick: function () { START.forget(); } }, "Yes, remove it"), el("button", { type: "button", onclick: function () { state.forget = false; render(); } }, "Keep it")]
        : el("button", { type: "button", onclick: function () { state.forget = true; render(); } }, "Remove the access key from this browser"),
      state.forget ? null : el("span", { class: "said", role: "status", text: state.said || "" }));
    var notes = el("textarea", { class: "notes", placeholder: "Claude reads these when you send a goals file.", "aria-label": "Note for Claude" });
    var noteList = store.notes.length ? el("ul", { class: "plain" }, store.notes.map(function (n, i) {
      return el("li", null, el("span", { class: "when", text: n.at.slice(0, 10) + (n.tab ? " · " + n.tab : "") }), el("span", { text: n.text }), el("button", { type: "button", onclick: function () {
        var before = JSON.stringify(store.notes); store.notes.splice(i, 1); saveStore(); offerUndo({ label: "Note removed", notes: before }); render();
      } }, "Remove"));
    })) : el("p", { class: "note", text: "No notes yet." });
    return [howToggle(), el("div", { class: "cols even" },
        el("div", null, card("What is loaded", null, table(null, [th(""), th("")], facts.filter(Boolean).map(function (f) { return el("tr", null, el("td", { text: f[0] }), el("td", { text: f[1] })); })), source),
          card("Notes for Claude", null, notes,
            el("div", { class: "bar", style: "margin-top:8px" },
              el("button", { type: "button", onclick: function () {
                if (!notes.value.trim()) return;
                store.notes.push({ text: notes.value.trim(), at: new Date().toISOString(), tab: "" }); saveStore(); render();
              } }, "Add note"),
              el("button", { type: "button", onclick: exportGoals }, "Save a goals file")), noteList)),
        card("Quicken against the bank pull" + (m.pull_as_of ? ", " + C.usDate(m.pull_as_of) : ""), null,
          table(null, [th("Account"), th("Quicken", true), th("Bank pull", true), th(""), bank.moved ? th("Added since it matched", true) : null], acc, "status"),
          fold("status:how", "How to read this", function () { return [para("Each balance in Quicken beside the bank's balance in the latest monthly pull, to the cent."), bank.moved ? para("Lines added since an account matched have not been confirmed by a bank balance yet. Action items lists them.") : null]; })))];
  }

  // ---------------------------------------------------------------- since your last update
  /** What is behind a "since" chip: the dates, the move in Savings, the measures behind it, the lines and the flags. own is the chip's own measure. */
  function sincePanel(own) {
    var S = DATA.since, W = DATA.since_words, y = DATA.years[String(DATA.meta.last_year)], parts = y.views.savings.parts;
    var view = C.sinceRows(S, own === "savings" ? null : own, parts), L = DATA.labels;
    function close() { state.drill = null; render(); }
    function moveTd(v) { var td = num(v, { plus: true }); td.classList.add(v < 0 ? "down" : "up"); return td; }
    var rows = view.rows.filter(function (r) { return !r.beside; }).map(function (r) { return el("tr", { "data-row": r.k }, el("td", { text: r.l || L.measures[r.k] }), moveTd(r.move)); });
    if (view.rest) rows.push(el("tr", { "data-row": "rest" }, el("td", { class: "quiet", text: W.rest }), moveTd(view.rest)));
    rows.push(el("tr", { class: "total", "data-row": "move" }, el("td", { text: L.views.savings.label }), moveTd(S.move)));
    view.rows.filter(function (r) { return r.beside; }).forEach(function (r) { rows.push(el("tr", { class: "fixed", "data-row": r.k }, el("td", { text: L.measures[r.k] }), moveTd(r.move))); });
    var byYear = S.years.length > 1 ? table("tight", [th("Year"), th("At " + shortDate(S.from), true), th("Now", true), th("Move", true)], S.years.map(function (r) {
      return el("tr", { "data-year": r.y }, el("td", { text: r.y }), r.before === null ? el("td", { class: "num quiet", text: "new year" }) : num(r.before), num(r.now), moveTd(r.move));
    })) : null;
    function group(key, list, body) {
      if (!list.length) return null;
      return fold("since:" + key, key === "new" ? list.length + " " + W[key] + (list.length === 1 ? " line" : " lines") : plural(list.length, "line", "lines") + " " + W[key], body);
    }
    var lines = !S.lines ? el("p", { class: "note", "data-since-lines": "later", text: W.lines_later }) : [
      group("new", S.lines["new"], function () { return lineTable(linesOf(S.lines["new"]), "since-new"); }),
      group("changed", S.lines.changed, function () {
        return table("tight", [th("Date"), th("Payee"), th("Amount", true), th("Was")], S.lines.changed.map(function (c) {
          var t = DATA.tx[c.ix], was = [c.was.d !== t.d ? "dated " + shortDate(c.was.d) : null, c.was.c !== t.c ? c.was.c || "No category" : null, c.was.t !== t.t ? c.was.t || "no tag" : null, c.was.m !== (t.m || "") ? "another memo" : null].filter(Boolean).join(", ");
          return el("tr", null, dateTd(t.d), el("td", { text: t.p || t.m || "" }), num(t.v), el("td", { class: "quiet", text: was }));
        }), "since-changed");
      }),
      group("gone", S.lines.gone, function () { return itemTable(S.lines.gone, "since-gone"); })];
    var ids = S.flags, found = !ids ? [] : (DATA.flags ? DATA.flags.items : []).filter(function (f) { return ids.indexOf(f.id) !== -1; });
    var flags = !ids ? el("p", { class: "note", "data-since-flags": "later", text: W.flags_later }) : !found.length ? null
      : [el("h4", { text: W.new_flags }), el("ul", { class: "plain needs" }, found.map(function (f) { return el("li", { class: "click", "data-flag": f.id, onclick: function () { go("actions"); } }, el("span", { class: "dot " + (f.level === "act" ? "bad" : "warn"), "aria-hidden": "true" }), el("span", { text: f.title })); }))];
    return el("aside", { class: "drill since" },
      el("header", null, el("button", { type: "button", class: "close", onclick: close }, "Close"), el("div", { class: "crumbs", text: C.usDate(S.from) + " to " + C.usDate(S.to) }),
        el("h2", { text: W.title }), el("div", { class: "sum", "data-v": S.move, title: exact(S.move), text: signed(S.move) })),
      el("div", { class: "scroll" }, byYear, table("tight", [], rows), lines, flags));
  }

  // ---------------------------------------------------------------- search, save and print
  function searching() { return !!DATA.search_rules && state.search.q.trim() !== ""; }
  function typed(e) {
    var box = e.target, at = box.selectionStart;
    state.search.q = box.value; state.search.all = false; state.drill = null;
    if (!searching()) { state.search.year = "all"; state.search.account = ""; }      // an emptied box ends the search: the next one starts on all years and all accounts
    render();
    var again = document.querySelector("input.search");
    if (again) { again.focus(); try { again.setSelectionRange(at, at); } catch (x) { /* a browser that cannot place the caret leaves it where it is */ } }
  }
  function pickBox(label, options, value, set) {
    var box = el("select", { class: "pick", "aria-label": label, onchange: function () { set(box.value); state.search.all = false; render(); } }, options.map(function (o) { return el("option", { value: o[0], selected: o[0] === value }, o[1]); }));
    return box;
  }
  /** The lines found for what is typed, in place of the tab, until the box is cleared or a tab is clicked. */
  function searchView() {
    var R = DATA.search_rules, Q = state.search, T = R.text, yrs = Object.keys(DATA.years), through = {}, names = {};
    yrs.forEach(function (y) { through[y] = DATA.years[y].through; });
    DATA.tx.forEach(function (t) { names[t.a] = true; });
    var pool = DATA.tx.filter(function (t) { return (Q.year === "all" || String(t.y) === Q.year) && (!Q.account || t.a === Q.account); });
    var res = C.searchLines(pool, Q.q, R), months = C.spanMonths(through, Q.year, DATA.meta.last_year), S = C.searchSummary(res.lines, months);
    var picks = el("div", { class: "bar picker" }, yrs.length > 1 ? pickBox("Years searched", [["all", "All years"]].concat(yrs.map(function (y) { return [y, y]; })), Q.year, function (v) { Q.year = v; }) : null,
      pickBox("Account searched", [["", "All accounts"]].concat(Object.keys(names).sort().map(function (a) { return [a, a]; })), Q.account, function (v) { Q.account = v; }),
      res.offer ? el("button", { type: "button", class: "linkbtn", "data-offer": res.offer.n, onclick: function () { Q.q = "$" + res.offer.dollars; Q.all = false; render(); } }, fill(T.offer, { n: res.offer.n, s: res.offer.n === 1 ? "" : "s", amount: "$" + res.offer.dollars.toLocaleString("en-US") })) : null,
      el("span", { class: "spacer" }), res.lines.length ? el("button", { type: "button", "data-save": "search", onclick: function () { saveLines(res.lines, "search"); } }, "Save as CSV") : null);
    var limit = el("p", { class: "note", "data-search-limit": "1", text: T.limit });
    if (!res.lines.length) return [picks, card(null, null, el("p", { "data-search-none": "1", text: T.none }), limit)];
    var sorted = res.lines.slice().sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; }), shown = Q.all ? sorted : sorted.slice(0, R.show_first);
    var rows = shown.map(function (t) {
      return el("tr", null, dateTd(t.d), el("td", { class: "clip", title: t.a, text: t.a }), el("td", { title: t.m || null, text: t.p || t.m || "" }), el("td", { class: "clip", title: t.c || "", text: t.c || "No category" }), el("td", { class: "clip", title: t.t || "", text: t.t || "" }), num(t.v));
    }).concat([el("tr", { class: "total" }, el("td", { colspan: "5", text: shown.length < sorted.length ? "First " + shown.length + " of " + plural(sorted.length, "line", "lines") : plural(sorted.length, "line", "lines") }), num(S.total))]);
    var tagRows = S.tags.map(function (g) { return el("tr", { "data-tag": g.tag || "none" }, el("td", { text: g.tag || "No tag" }), cnt(g.count), num(g.total)); }).concat([el("tr", { class: "total" }, el("td", { text: "Total" }), cnt(S.count), num(S.total))]);
    var graph = X.chart({ kind: "columns", labels: S.by_month.map(function (b, i) { return MONTHS[Number(b.ym.slice(5, 7)) - 1] + (S.by_month.length > 12 && (i === 0 || b.ym.slice(5, 7) === "01") ? " '" + b.ym.slice(2, 4) : ""); }), titles: S.by_month.map(function (b) { return C.monthTitle(b.ym); }), upto: S.by_month.length, fmt: amt, title: "Lines found, by month", height: 190,
      series: [{ name: "Found", color: X.colors.blue, signed: true, values: S.by_month.map(function (b) { return b.v; }) }],
      open: function (j) { var ym = S.by_month[j].ym; openLines(C.monthTitle(ym), res.lines.filter(function (t) { return t.d.slice(0, 7) === ym; }), "category", FROM_QUICKEN); } });
    graph.setAttribute("data-values", S.by_month.map(function (b) { return b.v; }).join(","));
    return [picks, keyRow({ l: res.by_amount ? "Lines of about $" + res.dollars.toLocaleString("en-US") : "Found", v: S.total }, [
        tileBox("Lines", String(S.count), Q.year === "all" && yrs.length > 1 ? "in " + yrs[0] + " to " + yrs[yrs.length - 1] : "in " + (Q.year === "all" ? yrs[0] : Q.year)),
        S.average === null ? null : tileBox("Average", amt(S.average), fill(T.over, { n: S.months, s: S.months === 1 ? "" : "s" }), null, exact(S.average), "average")]),
      row(col(4, card("By tag", null, table("tight", [th("Tag"), th("Lines", true), th("Amount", true)], tagRows, "search-tags"))), col(8, named("found-months", card("By month", null, graph)))),
      named("found", card(null, null, table("tight found", [th("Date"), th("Account"), th("Payee"), th("Category"), th("Tag"), th("Amount", true)], rows, "search-lines"),
        shown.length < sorted.length ? el("button", { type: "button", class: "linkbtn", "data-more": "search", onclick: function () { Q.all = true; render(); } }, "Show all " + sorted.length) : null, limit))];
  }
  /** A file made in this browser and handed to its downloads. Nothing is sent anywhere. */
  function saveFile(name, text) {
    var a = el("a", { href: URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function saveLines(lines, what) {
    var sorted = lines.slice().sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
    saveFile("finance-hub-" + what + "-" + todayIso() + ".csv", C.csv([["Date", "Account", "Payee", "Memo", "Category", "Tag", "Amount"]].concat(sorted.map(function (t) { return [t.d, t.a, t.p || "", t.m || "", t.c || "", t.t || "", { cents: t.v }]; }))));
  }
  /** What a cell shows, for a saved table: money as an exact number, a box you type in as its value, anything else as its words. */
  function savedCell(cell) {
    var box = cell.querySelector("input, select, textarea");
    if (box && box.tagName === "SELECT") return (box.options[box.selectedIndex] || {}).text || "";
    // a box that holds an amount is saved as that amount: the exact one behind it when the cell knows it, or else what is typed
    if (box && /\bgoal\b/.test(box.className)) {
      if (box.value.trim() === "") return "";
      var typed = /^-?\d[\d,]*(\.\d+)?$/.test(box.value.trim()) ? Math.round(Number(box.value.replace(/,/g, "")) * 100) : null, behind = cell.getAttribute("data-m") ? cell.getAttribute("data-v") : null;
      if (typed === null) return box.value;
      return { cents: behind !== null && amt(Number(behind)) === box.value.trim() ? Number(behind) : typed };
    }
    if (box) return box.value;
    if (cell.getAttribute("data-m") && cell.getAttribute("data-v") !== null && !cell.classList.contains("nothing")) return { cents: Number(cell.getAttribute("data-v")) };
    // a count is saved as a plain number, without the comma it is shown with
    if (cell.getAttribute("data-v") !== null && cell.textContent.replace(/,/g, "").trim() === cell.getAttribute("data-v")) return cell.getAttribute("data-v");
    var out = "";
    (function walk(n) { n.childNodes.forEach(function (k) { if (k.nodeType === 3) out += k.nodeValue; else if (!/\b(chev|caret|arrow)\b/.test(k.className || "") && k.tagName !== "BUTTON") { out += " "; walk(k); out += " "; } }); })(cell);
    return out.replace(/\s+/g, " ").trim();
  }
  /** Every table on the screen of the tab in view, as shown, in one CSV file. */
  function saveTables() {
    var name = searching() ? "Search" : TABS.filter(function (t) { return t[0] === state.tab; })[0][1], rows = [["Finance Hub", name], ["Year", searching() ? "" : state.tab === "goals" ? goalYear() : ONE_VIEW.indexOf(state.tab) === -1 ? state.year : ""], ["Data through", DATA.meta.export_last_date], []];
    Array.prototype.forEach.call(document.querySelectorAll(".main table"), function (tb) {
      var box = tb.closest(".card"), title = box ? box.querySelector("h3") : null;
      rows.push([title ? title.textContent : ""]);
      Array.prototype.forEach.call(tb.rows, function (tr) {
        var out = [];
        Array.prototype.forEach.call(tr.cells, function (c) { out.push(savedCell(c)); for (var i = 1; i < (c.colSpan || 1); i++) out.push(""); });
        rows.push(out);
      });
      rows.push([]);
    });
    saveFile("finance-hub-" + (searching() ? "search" : state.tab) + "-" + todayIso() + ".csv", C.csv(rows));
  }

  // ---------------------------------------------------------------- frame
  function render() {
    var m = DATA.meta, bank = C.bankSummary(DATA.accounts_status), off = bank.off, stops = DATA.checks.filter(function (c) { return c.level === "stop"; }).length;
    var F = flagList(), fixCount = F.stop.length + F.act.length, stale = staleDays(), age = C.ageDays(m.export_last_date, todayIso()), finding = searching();
    // old enough to say so, and not yet a warning: a quiet line beside the search box
    var ageNote = C.ageStep(age, DATA.data_age) === "note" ? el("span", { class: "agenote", "data-age": age, text: fill(DATA.data_age.note, { days: age, date: shortDate(m.export_last_date) }) }) : null;
    var findBox = !DATA.search_rules ? null : el("input", { type: "search", class: "search", "aria-label": "Search", placeholder: DATA.search_rules.text.hint, value: state.search.q || null, autocomplete: "off", spellcheck: "false", oninput: typed });
    var tools = [el("button", { type: "button", class: "tool", "data-tool": "save", title: "Every table on this screen, as a CSV file", onclick: saveTables }, "Save tables"), el("button", { type: "button", class: "tool", "data-tool": "print", onclick: function () { window.print(); } }, "Print")];
    var yearSel = el("select", { class: "year", "aria-label": "Year", onchange: function () { go(null, yearSel.value); } },
      years().map(function (y) { return el("option", { value: y, selected: y === state.year }, DATA.years[y] ? y : y + " (plan)"); }));
    var pill = stops || off ? el("button", { type: "button", class: "pill bad", onclick: function () { go("actions"); } }, stops ? plural(stops, "problem stops", "problems stop") + " the numbers" : plural(off, "account", "accounts") + " off")
      : stale !== null ? el("button", { type: "button", class: "pill warn", onclick: function () { go("actions"); } }, "Data is " + stale + " days old")
      : !m.pull_file || !bank.compared ? el("button", { type: "button", class: "pill warn", title: "No account has been compared with a bank balance. Status says what is loaded.", onclick: function () { showStatus(); } },
          !m.pull_file ? "No bank pull loaded" : "Nothing compared with the bank")
      : el("button", { type: "button", class: "pill good", title: bank.matched + " of " + DATA.accounts_status.length + " accounts are in the bank pull of " + C.usDate(m.pull_as_of) + " and matched it."
          + (bank.moved ? " Lines added since are not confirmed by a bank balance yet." : "") + (bank.missing ? " The others are not in the pull, so nothing has checked them." : ""), onclick: function () { showStatus(); } },
          bank.moved ? "Matched the bank on " + C.usDate(m.pull_as_of) + ", " + plural(bank.since, "line", "lines") + " added since"
            : bank.missing ? "Matches the bank pull, " + plural(bank.missing, "account", "accounts") + " not in it" : "Matches the bank pull");
    var name = TABS.filter(function (t) { return t[0] === state.tab; })[0][1], hasAbout = !!(DATA.tabs && DATA.tabs.tabs[state.tab]), aboutId = "about:" + state.tab;
    var top = el("header", { class: "top" }, el("h1", { text: finding ? "Search" : name }), finding || ONE_VIEW.indexOf(state.tab) !== -1 ? null : yearSel,
      finding ? null : hasAbout ? el("button", { type: "button", class: "aboutbtn", "aria-expanded": state.open[aboutId] ? "true" : "false", onclick: function () { state.open[aboutId] = !state.open[aboutId]; render(); } }, caret(state.open[aboutId]), "What is real, what is estimated") : null,
      el("span", { class: "spacer" }), findBox, tools, el("span", { class: "state" }, ageNote, pill));
    var tabs = el("nav", { class: "tabs" }, el("div", { class: "brand", text: "Finance Hub" }), TABS.map(function (t) {
      return el("button", { type: "button", "data-tab": t[0], class: (state.tab === t[0] && !finding ? "on" : "") + (["savings", "worth", "actions"].indexOf(t[0]) !== -1 ? " gapped" : ""), "aria-current": state.tab === t[0] && !finding ? "page" : null, onclick: function () { go(t[0]); } }, t[1],
        t[0] === "actions" && fixCount ? el("span", { class: "pill count", text: String(fixCount) }) : null);
    }), el("span", { class: "gap" }), el("button", { type: "button", class: "loaded", title: "Built from " + m.export_file + ". Open Status.", onclick: showStatus }, "Data through " + C.usDate(m.export_last_date), el("span", { class: "ver", text: "version " + window.HUB_APP_VERSION })));
    var fn = { overview: tabOverview, savings: tabSavings, goals: tabGoals, spending: tabSpending, worth: tabWorth, investment: tabInvestment, realestate: tabRealEstate, actions: tabActions, how: tabHow }[state.tab];
    var scrollTop = (document.querySelector(".main") || {}).scrollTop || 0;
    var main = el("main", { class: "main" }, el("div", { class: "page" }, finding ? searchView() : [aboutTab(), fn()]));
    var undo = state.undo ? el("div", { class: "undo" }, el("span", { text: state.undo.label + "." }), el("button", { type: "button", onclick: function () {
      if (state.undo.goals !== undefined) store.goals = JSON.parse(state.undo.goals);
      if (state.undo.notes !== undefined) store.notes = JSON.parse(state.undo.notes);
      if (state.undo.buys !== undefined) { buys = JSON.parse(state.undo.buys); saveBuys(); }
      if (state.undo.more !== undefined) { extra = JSON.parse(state.undo.more); saveMore(); }
      if (state.undo.choices !== undefined) { choices = JSON.parse(state.undo.choices); saveChoices(); }
      saveStore(); state.undo = null; state.said = "Undone."; render();
    } }, "Undo"), el("button", { type: "button", onclick: function () { state.undo = null; render(); } }, "Dismiss")) : null;
    var trouble = saveProblem || store.note;
    var banner = trouble ? el("div", { class: "banner", role: "alert", text: trouble }) : "";
    pendingRender = false;
    X.hideTip();
    app.replaceChildren(tabs, el("div", { class: "frame" }, top, banner, el("div", { class: "body" }, main, drillPanel())), undo || "");
    document.querySelector(".main").scrollTop = scrollTop;
    X.drawAll(app);
  }

  function showStatus() { state.how = "status"; go("how"); }

  window.addEventListener("hashchange", function () { readHash(); state.drill = null; render(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.drill) { state.drill = null; render(); } });
  // a click on empty space beside the open panel closes it; a click on a row or a button does what that row or button does
  document.addEventListener("click", function (e) {
    if (!state.drill || !e.target.closest || !e.target.closest(".main") || e.target.closest(".click, button, th, input, select, textarea, label, a, svg")) return;
    state.drill = null; render();
  });
  startup.hidden = true; app.hidden = false;
  render();
})();
