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
  var TABS = [
    ["overview", "Overview"], ["worth", "Net worth"], ["total", "Total"], ["savings", "Savings"], ["spending", "Spending"], ["investment", "Investment"],
    ["rental", "Rental"], ["development", "Development"], ["goals", "Goals"], ["fix", "Things to fix"], ["save", window.HUB_DATA && window.HUB_DATA.recommendations ? window.HUB_DATA.recommendations.rules.names.tab : "Ways to save"],
    ["how", "How it works"], ["status", "Status"]
  ];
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
  var state = { tab: "overview", year: String(DATA.meta.last_year), drill: null, byMonth: false, howQuery: "", undo: null, said: "", open: {}, sort: {}, chart: {}, goalYear: null };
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
    if (e.key !== STORE_KEY) return;
    store = loadStore(); state.undo = null; state.said = "Goals were changed in another window and are now shown here."; scheduleRender();
  });
  function readHash() {
    var parts = (location.hash || "").replace(/^#/, "").split("/");
    if (TABS.some(function (t) { return t[0] === parts[0]; })) state.tab = parts[0];
    if (parts[1] && years().indexOf(parts[1]) !== -1) state.year = parts[1];
    else if (parts[1]) history.replaceState(null, "", "#" + state.tab + "/" + state.year);     // a year that is not there
  }
  function go(tab, year) {
    var before = state.tab;
    if (year) state.goalYear = null;
    state.tab = tab || state.tab; state.year = year || state.year; state.drill = null; state.said = "";
    if (year && !DATA.years[state.year] && ["goals", "how", "status"].indexOf(state.tab) === -1) state.tab = "goals";      // a year with no data yet has only goals to show
    if (state.tab !== before) { state.undo = null; state.goalMsg = null; }
    history.replaceState(null, "", "#" + state.tab + "/" + state.year);
    render();
  }
  function years() { return Object.keys(DATA.years).concat(DATA.plan.offer === false ? [] : [DATA.plan.year]); }
  function yd() { return DATA.years[state.year] || null; }
  /** A year that is over has no "so far". */
  function soFar() { return state.year < String(DATA.meta.last_year) ? "" : " so far"; }
  function isPlanYear() { return !DATA.years[state.year]; }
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
    return el("td", { class: "num" + (missing ? " missing" : ""), "data-v": missing ? null : cents, title: exact(cents) }, missing ? (opts && opts.blank ? "" : "not on file") : amt(cents, opts));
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
  /** The top of every tab: what it is, the one big number, how it moved and how it stands against the goal. */
  function headline(label, cents, prev, explain, pace, extra) {
    return el("div", { class: "headline" },
      el("div", { class: "hl-main" }, el("h2", { text: label + ", " + state.year + soFar() }),
        el("div", { class: "hl-row" }, el("span", { class: "hero", title: exact(cents), text: amt(cents) }), pace ? pacePill(pace) : null, deltaChip(cents, prev))),
      el("div", { class: "hl-side" }, explain ? el("p", { class: "explain", text: explain }) : null, extra || null));
  }
  function toggle(options, current, pick) {
    return el("div", { class: "toggle", role: "group" }, options.map(function (o) {
      return el("button", { type: "button", class: o[0] === current ? "on" : null, "aria-pressed": o[0] === current ? "true" : "false", onclick: function () { pick(o[0]); } }, o[1]);
    }));
  }
  function monthToggle() { return toggle([["y", "Year"], ["m", "By month"]], state.byMonth ? "m" : "y", function (v) { state.byMonth = v === "m"; render(); }); }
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
  function openLines(title, lines, groupBy) {
    state.drill = { title: title, lines: lines, groupBy: groupBy || "category", picked: null };
    render();
  }
  function openMeasure(key) {
    var lines = yearLines().filter(function (t) { return t.k.indexOf(key) !== -1; });
    openLines(DATA.labels.measures[key], lines, key === "investment_income" || key === "capital_gain_distributions" ? "account" : "category");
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
    var keyFn = d.groupBy === "account" ? function (t) { return t.a; } : function (t) { return t.c || "No category"; };
    var groups = C.groupLines(d.lines, keyFn);
    var shown = d.picked === null ? d.lines : d.lines.filter(function (t) { return keyFn(t) === d.picked; });
    var crumbs = el("div", { class: "crumbs" });
    if (d.picked !== null) {
      add(crumbs, el("button", { type: "button", onclick: function () { d.picked = null; render(); } }, "‹ " + d.title));
    } else add(crumbs, state.year + ", lines from Quicken");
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
      el("header", null, el("button", { type: "button", class: "close", onclick: function () { state.drill = null; render(); } }, "Close"), crumbs,
        el("h2", { text: d.picked === null ? d.title : d.picked }), el("div", { class: "sum", title: exact(total), text: amt(total) })),
      el("div", { class: "scroll" }, body));
  }

  // ---------------------------------------------------------------- goal helpers
  function goalLine(key, label, actual, year) {
    var g = C.goalFor(store, year, key, defaultsFor(year));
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
  /** The top of a tab: a label, a number, and one short line. */
  function hero(label, cents, side, pills) {
    return el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: label }),
      el("div", { class: "hl-row" }, el("span", { class: "hero" + (cents === null || cents === undefined ? " missing" : ""), title: exact(cents), text: cents === null || cents === undefined ? "not on file" : amt(cents) }), side ? el("span", { class: "hero-side" }, side) : null, pills || null)));
  }
  function signed(cents) { return (cents > 0 && amt(cents) !== amt(0) ? "+" : "") + amt(cents); }
  function shortDate(iso) { return C.usDate(iso).replace(/\/\d{4}$/, ""); }
  /** The estimate of savings at year end, in a few words, or null once the year is over or on numbers built before 1.6.0. */
  function endText(y) {
    var E = y.year_end;
    return !E ? null : E.state === "ok" ? "about " + amt(E.about) + " by 12/31" : "year-end estimate from " + shortDate(E.from);
  }
  /** The savings goal against the year-end estimate once there is one, so the pill and the estimate can never disagree. */
  function savingsPill(y, g) {
    var E = y.year_end, goal = g.goal.cents;
    if (goal === null) return null;
    if (!E || E.state !== "ok") return pacePill(g.pace);
    var off = Math.round((E.about - goal) / 10000) * 10000;
    return el("span", { class: "pill " + (off < 0 ? "bad" : "good"), text: off < 0 ? "About " + amt(-off) + " under your goal" : off ? "About " + amt(off) + " over your goal" : "On your goal" });
  }
  function tileBox(label, value, foot, open, title) {
    return el(open ? "button" : "div", { type: open ? "button" : null, class: "tile" + (open ? "" : " still"), onclick: open || null }, el("span", { class: "tile-label" }, label), el("span", { class: "tile-value", title: title || null, text: value }), foot ? el("span", { class: "tile-foot" }, el("span", { class: "delta", text: foot })) : null);
  }
  function insightCards() {
    var list = (DATA.insights && DATA.insights.items) || [];
    if (!list.length) return null;
    return el("div", { class: "tiles three insights" }, list.map(function (it) {
      return el("div", { class: "card insight", "data-insight": it.id }, el("h3", { text: it.title }), el("div", { class: "insight-big", text: it.big }), fold("insight:" + it.id, "Why", function () { return it.why.map(para); }));
    }));
  }

  function tabOverview() {
    var y = yd();
    if (!y) return noData("The overview");
    var V = y.views, M = y.measures, S = y.securities, W = DATA.worth, B = y.blocks, E = y.year_end, latest = state.year === String(DATA.meta.last_year);
    var sg = goalLine("savings", "Savings", V.savings.total, state.year), one = B ? B.blocks.filter(function (b) { return b.key === "one"; })[0].v : null;
    var other = M.investment_income.total + (M.investment_costs ? M.investment_costs.total : 0) + M.business_other.total;
    var steps = [{ label: "Pay and other", v: M.net_pay.total + M.other_income.total }, { label: "Rentals", v: M.rental_net.total }, { label: "Dividends, other", v: other }, { label: "Spending", v: M.personal.total }, { label: "Home", v: M.holding_costs.total }, { label: "Savings", to: V.savings.total }];
    if (E && E.state === "ok") steps.push({ label: "Rest of year", v: E.exact - V.savings.total }, { label: "At 12/31", to: E.exact, text: "about " + amt(E.about) });
    return [
      hero(DATA.labels.views.savings.label + ", " + state.year + soFar(), V.savings.total, endText(y), [savingsPill(y, sg), deltaChip(V.savings.total, prevView("savings"))]),
      el("div", { class: "tiles four" },
        !W || !latest ? null : tileBox(W.label, amt(W.v), "", function () { go("worth"); }, exact(W.v)),
        !S || !S.total ? null : tileBox("Securities", amt(S.total.end), signed(S.total.gain) + " gain, " + signed(S.total.added) + " put in, " + (gainSpan(S.total) || shortDate(S.total.to)), function () { go("investment"); }, exact(S.total.end)),
        tileBox("Rentals, after mortgages", amt(M.rental_net.total), "", function () { go("rental"); }, exact(M.rental_net.total)),
        tileBox("Personal spending", amt(-M.personal.total), one === null ? "" : amt(one) + " of it one-offs", function () { go("spending"); }, exact(-M.personal.total))),
      card("From pay to savings", null, X.steps({ title: "From pay to savings, " + state.year, steps: steps, fmt: amt, height: window.innerHeight < 860 ? 210 : 260 })),
      latest ? insightCards() : null
    ];
  }

  /** The dates of a gain that does not start with the year, or "" when it does. */
  function gainSpan(T) { return T.from === (parseInt(T.to, 10) - 1) + "-12-31" ? "" : shortDate(T.from) + " to " + shortDate(T.to); }

  // ---------------------------------------------------------------- net worth
  function tabWorth() {
    var W = DATA.worth;
    if (!W) return card(null, null, el("p", { text: "Fills in after the next refresh of the numbers." }));
    var homes = {}, rows = [];
    W.homes.forEach(function (h) { homes[h.l] = h; });
    function dash() { return el("td", { class: "num nothing", text: "" }); }
    W.rows.forEach(function (r) {
      var home = r.group === "home" || r.group === "rentals" ? W.homes.filter(function (h) { return r.l.indexOf(h.l) === 0; })[0] : null, id = "worth:" + r.key, open = !!state.open[id];
      var attrs = home ? opener(function () { state.open[id] = !open; render(); }) : {};
      attrs.class = (home ? "click" : "") + (open ? " opened" : "") + (r.counted ? "" : " notin"); attrs["data-worth"] = r.key;
      rows.push(el("tr", attrs, el("td", { "data-s": r.l }, home ? caret(open) : el("span", { class: "caret" }), r.l,
          r.loan_old ? el("span", { class: "pill warn", text: "loan from " + C.usDate(r.loan_asof) }) : null, r.old && r.asof ? el("span", { class: "pill warn", text: "old" }) : null, home && home.n < home.of ? el("span", { class: "pill warn", text: home.n + " of " + home.of + " sites" }) : null),
        r.worth ? num(r.worth) : r.worth === null ? num(null) : dash(), r.needs === "loan" ? el("td", { class: "num missing", text: "loan needed" }) : r.owed ? num(r.owed) : dash(),
        r.counted ? num(r.yours) : el("td", { class: "num missing", text: "not counted" }), el("td", { class: "date", "data-s": r.asof, text: C.usDate(r.asof) })));
      if (open) home.sites.forEach(function (x) {
        rows.push(el("tr", { class: "child" }, el("td", null, /^https:\/\//.test(x.link || "") ? el("a", { href: x.link, target: "_blank", rel: "noopener noreferrer", text: x.site }) : x.site), num(x.v), el("td"), el("td"), el("td")));
      });
    });
    rows.push(el("tr", { class: "total" }, el("td", null, el("span", { class: "caret" }), W.label), num(W.worth), num(W.owed), num(W.v), el("td")));
    var big = W.groups.reduce(function (a, g) { return Math.max(a, Math.abs(g.v)); }, 1);
    return [hero(W.label, W.v, W.missing.length ? W.missing.join(", ") + ": " + (W.rows.some(function (r) { return r.needs === "loan"; }) ? "loan balance needed" : "value needed") : null),
      el("div", { class: "cols" },
        card("What you own and owe", null, table("worth", [th(""), th("Worth", true), th("Owed", true), th("Yours", true), th("As of")], rows, "worth"),
          fold("worth:how", "How this is worked out", function () { return W.home_notes.concat(W.notes).map(para); })),
        card("Where it sits", null, table("bars", [th(""), th(""), th("Yours", true)], W.groups.map(function (g) { return el("tr", null, el("td", { text: g.l }), barTd(0, Math.abs(g.v), 0, big, g.v < 0 ? "out" : "in"), num(g.v)); })))) ];
  }

  /** The notes that belong beside the second number: what it is not, and what is missing from it. */
  // data built before version 1.3.0 has no one-line wording and no words: fall back to what it does have, never break a tab
  function oneLine(v) { return v.one_line || v.explain || ""; }
  function fullLine(v) { return v.one_line ? v.one_line + (v.more ? " " + v.more : "") : v.explain || ""; }
  function word(key) {
    var w = DATA.labels.words || {}, g = DATA.labels.measures.capital_gain_distributions || "";
    return w[key] || { holding: "the mortgage and utilities on the development property", gains_lower: g.charAt(0).toLowerCase() + g.slice(1) }[key] || "";
  }
  function totalNotes(y) {
    return y.walk && y.walk.notes.length ? el("ul", { class: "plain walk-notes" }, y.walk.notes.map(function (n) { return el("li", { text: n.text }); })) : null;
  }
  /** From the first number to the second, line by line, with the sentence that names the biggest reason they differ.
   *  The same card on Overview, Total and Savings. Every word in it comes from the data file, so the tabs cannot disagree. */
  function walkCard(y, where) {
    var W = y.walk, L = DATA.labels.views;
    if (!W) return null;
    var sums = C.walkSums(W), all = yearLines();
    function ends(key, cents, cls) {
      var here = where === key;
      return el("tr", { class: cls + (here ? "" : " click"), onclick: here ? null : function () { go(key); } },
        el("td", null, el("span", { class: "sign", text: cls === "walk-end" ? "=" : "" }), L[key].label, here ? null : more()), num(cents));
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
      sums.exact && sums.roundsClean ? null : el("p", { class: "note", text: sums.exact ? W.rounding_note : "These lines do not add up. See Things to fix." }),
      el("p", { class: "walk-line", text: oneLine(L[W.to]) }),
      el("p", { class: "walk-reason", text: W.reason }),
      T ? el("p", { class: "walk-timing" + (T.state === "unanswered" || T.state === "amount_missing" || T.state === "unmatched" ? " open" : ""), text: T.text }) : null,
      where === "total" ? null : totalNotes(y));
  }

  /** Rows that build up to a total: each line starts where the one before it ended. */
  function buildTable(id, y, plan, note) {
    // plan: [["measure", key] | ["view", key] | ["missing", label]]
    var V = y.views, M = y.measures, L = DATA.labels, running = 0, lo = 0, hi = 0, steps = [];
    plan.forEach(function (p) {
      if (p[0] === "measure") { steps.push({ p: p, from: running, to: running + M[p[1]].total }); running += M[p[1]].total; }
      else if (p[0] === "view") { steps.push({ p: p, from: 0, to: V[p[1]].total }); running = V[p[1]].total; }
      else steps.push({ p: p });
      lo = Math.min(lo, running); hi = Math.max(hi, running);
    });
    var rows = steps.map(function (st) {
      var p = st.p;
      if (p[0] === "measure") return el("tr", { class: "click", onclick: function () { openMeasure(p[1]); } }, el("td", null, L.measures[p[1]], more()),
        state.byMonth ? monthCells(M[p[1]].months, true) : barTd(st.from, st.to, lo, hi), num(M[p[1]].total));
      if (p[0] === "view") return el("tr", { class: "total" }, el("td", { text: L.views[p[1]].label }), state.byMonth ? monthCells(V[p[1]].months) : barTd(st.from, st.to, lo, hi, "sum"), num(V[p[1]].total));
      return el("tr", null, el("td", { text: p[1] }), state.byMonth ? el("td", { colspan: "12" }) : el("td"), el("td", { class: "num missing", text: "not on file" }));
    });
    return [table(state.byMonth ? "months" : "bars build", [th("Line")].concat(state.byMonth ? monthHead() : [th("")], [th(state.byMonth ? "Year" : "Amount", true, "amount")]), rows),
      state.byMonth ? null : swatches([["in", "Money in"], ["out", "Money out"], ["sum", "Where it stands"]]), note ? el("p", { class: "note", text: note }) : null];
  }

  function tabTotal() {
    var y = yd();
    if (!y) return noData("The total");
    var V = y.views, M = y.measures, L = DATA.labels, E = y.year_end, all = yearLines();
    function has(keys, not) { return all.filter(function (t) { return keys.some(function (k) { return t.k.indexOf(k) !== -1; }) && t.k.indexOf(not) === -1; }); }
    function of(keys) { return sum(keys.map(function (k) { return M[k] ? M[k].total : 0; })); }
    function row(label, keys, cents, not) { return lineRow([el("td", null, label, more()), num(cents === undefined ? of(keys) : cents)], label, has(keys, not)); }
    var rows = [row("Pay and other income", ["net_pay", "other_income"]), row("Rentals, after mortgages", ["rental_net"]), row("Dividends and interest, after fees", ["investment_income", "investment_costs"]),
      row("Personal spending", ["personal"]), row("Business costs with no property", ["business_other"]), row("Home", ["holding_costs"]),
      el("tr", { class: "total fixedrow" }, el("td", { text: L.views.savings.label }), num(V.savings.total)),
      row("Development, net of loan draws", ["development", "loan_draws"], V.own_money_development.total - M.holding_costs.total, "holding_costs"),
      row(L.measures.capital_gain_distributions, ["capital_gain_distributions"]),
      el("tr", { class: "total" }, el("td", { text: L.views.total.label }), num(V.total.total))];
    var year = card("Your year", null, table("statement", [th(""), th(state.year + soFar(), true)], rows),
      fold("total:other", "Other totals", function () {
        return table("tight", [th(""), th(state.year + soFar(), true)], ["without_development", "before_development", "own_money_development"].map(function (k) { return el("tr", null, el("td", { text: L.views[k].label }), num(V[k].total)); }));
      }),
      y.walk ? fold("total:walk", "From Savings to " + L.views.total.label, function () { return walkCard(y, "total"); }) : null,
      y.uses ? fold("total:uses", "Where the money went", function () {
        return table("tight", [th(""), th("Amount", true)], y.uses.map(function (u) { return el("tr", null, el("td", { text: u.label }), num(u.amount)); }).concat([el("tr", { class: "total" }, el("td", { text: "Total traced" }), num(y.uses_total))]));
      }) : null);
    return [hero(L.views.savings.label + ", " + state.year + soFar(), V.savings.total, endText(y), deltaChip(V.savings.total, prevView("savings"))),
      el("div", { class: "cols even" }, year, !E ? trendCard("total", L.views.total.label + " by month", y, { series: [{ name: L.views.total.label, color: X.colors.blue, values: V.total.months }], goal: null }) : endCard(y))];
  }
  /** Where the year should end: savings so far, each part still to come, and the estimate. */
  function endCard(y) {
    var E = y.year_end;
    if (E.state !== "ok") return card("Where " + state.year + " should end", null, el("p", { text: "Shown from " + C.usDate(E.from) + ", once six months are complete." }));
    return card("Where " + state.year + " should end", null, table("statement", [th(""), th("Estimate", true)], [el("tr", null, el("td", { text: "Savings so far" }), num(E.so_far))].concat(
        E.parts.map(function (p) { return el("tr", { "data-part": p.key }, el("td", { text: p.l }), num(p.v)); }), [el("tr", { class: "total" }, el("td", { text: "Estimated savings at 12/31" }), el("td", { class: "num", "data-v": E.about, title: exact(E.exact), text: "about " + amt(E.about) }))])),
      fold("end:how", "How this is estimated", function () {
        return [para(E.how), para(E.left_out), E.waiting.length ? para("Waiting on: " + E.waiting.join(", ") + ".") : null, para("The rows come to " + amt(E.exact) + ", shown to the nearest hundred.")];
      }));
  }

  function tabSavings() {
    var y = yd();
    if (!y) return noData("Savings");
    var V = y.views, M = y.measures, L = DATA.labels.views, income = incomeOf(M), rate = income > 0 ? V.savings.total / income : null;
    var g = goalLine("savings", "Savings", V.savings.total, state.year);
    var plan = V.before_development.parts.map(function (k) { return ["measure", k]; }).concat([["view", "before_development"], ["measure", "holding_costs"], ["view", "savings"]]);
    var left = card(null, null, el("div", { class: "bar" }, el("h3", { text: "How savings is built" }), el("span", { class: "spacer" }), monthToggle()), buildTable("savings", y, plan),
      fold("savings:what", "What counts", function () { return para(fullLine(L.savings)); }));
    var trend = trendCard("savings", "Savings through the year", y, { series: [{ name: "Savings", color: X.colors.blue, values: V.savings.months }], goal: g.goal.cents });
    var facts = card(null, null, el("div", { class: "bar" }, el("h3", { text: "Against your goal" }), el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { go("goals"); } }, g.goal.cents === null ? "Set a goal" : "Change the goal")),
      g.goal.cents === null ? null : meter(g),
      el("dl", { class: "facts wide" },
        el("div", null, el("dt", { text: "Goal for " + state.year }), el("dd", { text: g.goal.cents === null ? "none set" : amt(g.goal.cents) })),
        g.pace.expected === null ? null : el("div", null, el("dt", { text: "Expected so far" }), el("dd", { text: amt(g.pace.expected) })),
        el("div", null, el("dt", { text: "Money that came in" }), el("dd", { title: exact(income), text: amt(income) })),
        el("div", null, el("dt", { text: "Savings rate" }), el("dd", { text: C.percent(rate) }))));
    return [hero(L.savings.label + ", " + state.year + soFar(), V.savings.total, endText(y), [savingsPill(y, g), deltaChip(V.savings.total, prevView("savings"))]),
      state.byMonth ? [left, el("div", { class: "cols even" }, trend, facts)] : el("div", { class: "cols" }, left, el("div", null, trend, facts))];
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
      if (ix.length) bills.push({ l: r.l, how: O.rules.how[r.how], usual: usualText(r), high: r.high, stopped: r.stopped, ix: ix, paid: -C.sumLines(linesOf(ix)) });
    }); });
    bills.sort(function (a, b) { return b.paid - a.paid; });
    return table("tight bills", [th("What"), th("How often"), th("Usual amount", true), th("Paid in " + state.year, true)], shortList(id, bills, 8, function (r) {
      return lineRow([el("td", null, r.l, more(), r.stopped ? el("span", { class: "pill plain", text: "stopped" }) : null), el("td", { text: r.how }), el("td", { class: "num", text: r.usual }), num(r.paid)], r.l, linesOf(r.ix));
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
    var total = y.measures.personal.total, B = y.blocks, O = DATA.outline && DATA.outline.years[state.year];
    var lines = yearLines().filter(function (t) { return t.b === "personal"; });
    var g = goalLine("personal", "Personal spending", total, state.year), by = {};
    if (B) B.blocks.forEach(function (b) { by[b.key] = b; });
    var split = !B ? null : el("div", { class: "split" }, B.blocks.map(function (b) {
      var o = opener(function () { openLines(b.label, linesOf(b.ix), "category"); });
      o.class = "part " + b.key + " click"; o.style = "flex:" + Math.max(Math.abs(b.v), B.total * 0.09); o["data-block"] = b.key; o.title = exact(b.v);
      return el("div", o, el("b", { text: amt(b.v) }), el("span", { text: b.label }));
    }));
    var unsure = !B ? [] : B.payees.filter(function (p) { return p.sure === "guess" || p.sure === "unknown"; });
    var payees = !B ? null : card("Largest payees", null, table("tight payees", payeeHead(), payeeRows(B.payees.slice(0, B.payees_shown), B), "payees"),
      fold("payees:how", "What is left out", function () { return para("Money paid back to you, rent you passed through, card payments and Misc. lines. Refunds from a payee are taken off."); }));
    var names = !unsure.length ? null : card("Names I am not sure about", null, table("tight payees", payeeHead(), payeeRows(unsure, B), "payees-unsure"));
    var oneRows = [];
    if (B) B.one.forEach(function (k) {
      var id = "one:" + k.label, open = !!state.open[id], o = opener(function () { state.open[id] = !open; render(); });
      o.class = "click" + (open ? " opened" : ""); o["data-one"] = k.label;
      oneRows.push(el("tr", o, el("td", null, caret(open), k.label, el("span", { class: "sub-count", text: String(k.items.length) })), el("td"), num(k.v)));
      if (open) k.items.forEach(function (i) { oneRows.push(lineRow([el("td", null, i.l, more()), dateTd(i.d), num(i.v)], i.l, linesOf(i.ix), "child")); });
    });
    var ones = !B ? null : card("One-offs of " + amt(B.floor) + " or more", null, B.one.length ? table("tight oneoffs", [th(""), th("Date"), th("Amount", true)], oneRows.concat([el("tr", { class: "total" }, el("td", { colspan: "2", text: by.one.label }), num(by.one.v))])) : el("p", { text: "None yet." }));
    var paidBack = !B || !B.back.length ? null : card(by.back.label, null, el("div", null, fold("back", amt(-by.back.v) + " in all", function () {
      return table("tight", [th(""), th("Net", true)], B.back.filter(function (r) { return r.v; }).map(function (r) { return lineRow([el("td", null, r.l, more()), num(r.v)], r.l, linesOf(r.ix)); }));
    })));
    function groupsOf(keys) { return O ? O.recurring.groups.filter(function (x) { return keys.indexOf(x.key) !== -1; }) : []; }
    var subs = !O || !B ? null : card(by.subs.label, null, billsTable("subs:all", groupsOf(["subscriptions", "insurance"]), by.subs.v, by.subs.label, function (t) { return t.k.indexOf("personal") !== -1; }));
    var bills = !O ? null : card("Other recurring bills", null, O.recurring.groups.filter(function (x) { return !B || ["subscriptions", "insurance"].indexOf(x.key) === -1; }).map(function (x) {
      return fold("bills:" + x.key, [x.label + ", ", el("b", { text: amt(x.paid) })], function () { return billsTable("bills:all:" + x.key, [x], x.paid, x.label); });
    }));
    return [hero("Personal spending, " + state.year + soFar(), -total, null, g.goal.cents === null ? null : pacePill(g.pace)),
      split, el("div", { class: "cols even" }, el("div", null, payees, names, paidBack), el("div", null, ones, subs, bills)), byCategory(y, lines, total),
      trendCard("spending", "Personal spending by month", y, { series: [{ name: "Spent", color: X.colors.orange, values: C.flip(y.measures.personal.months) }], goal: g.goal.cents === null ? null : -g.goal.cents, goalWord: "Budget", first: "month", heights: true })];
  }
  function byCategory(y, lines, total) {
    var rows = [];
    var budgets = {}, anyBudget = false;
    y.spending.forEach(function (s) { var gl = goalLine("spend:" + s.name, s.name, s.total, state.year); budgets[s.name] = gl; if (gl.goal.cents !== null) anyBudget = true; });
    var big = y.spending.reduce(function (a, s) { var bc = budgets[s.name].goal.cents; return Math.max(a, Math.abs(s.total), anyBudget && bc !== null ? Math.abs(bc) : 0); }, 1);
    y.spending.forEach(function (s) {
      var open = state.open["spend:" + s.name], gl = budgets[s.name], bg = gl.goal;
      rows.push(el("tr", { class: "click" + (open ? " opened" : ""), onclick: function () { state.open["spend:" + s.name] = !open; render(); } },
        el("td", { "data-s": s.name }, caret(open), s.name, s.cats.length > 1 ? el("span", { class: "sub-count", text: s.cats.length + " parts" }) : null),
        state.byMonth ? monthCells(s.months, true) : [barTd(0, Math.abs(s.total), 0, big, s.total > 0 ? "in" : "out", anyBudget && bg.cents !== null ? Math.abs(bg.cents) : null),
          anyBudget ? null : cnt(total && s.total < 0 ? Math.round(s.total / total * 10000) : 0, total && s.total < 0 ? C.percent(s.total / total, 0) : ""),      // a category that is money in has no share of spending
          !anyBudget ? null : bg.cents === null ? el("td", { class: "num quiet", text: "none" }) : num(bg.cents), !anyBudget ? null : bg.cents === null ? el("td") : paceCell(gl.pace, true)], num(s.total)));
      if (open) s.cats.forEach(function (c) {
        var short = c.cat.indexOf(s.name + ":") === 0 ? c.cat.slice(s.name.length + 1) : c.cat === s.name ? "No finer category" : c.cat;
        rows.push(el("tr", { class: "click child", onclick: function () {
          openLines(c.cat, lines.filter(function (t) { return (t.c || "No category") === c.cat; }), "category");
        } }, el("td", { title: c.cat }, short, more()), state.byMonth ? monthCells(monthsOf(lines.filter(function (t) { return (t.c || "No category") === c.cat; })), true)
          : [barTd(0, Math.abs(c.total), 0, big, c.total > 0 ? "in faint" : "out faint"), el("td"), anyBudget ? el("td") : null], num(c.total)));
      });
    });
    rows.push(el("tr", { class: "total" }, el("td", { text: "Personal spending" }), state.byMonth ? monthCells(y.measures.personal.months) : [el("td"), anyBudget ? [el("td"), el("td")] : el("td", { class: "num", text: "100%" })], num(total)));
    var paceHead = th("Against budget"); paceHead.classList.add("signed");
    var head = [th("Category")].concat(state.byMonth ? monthHead() : [th(""), anyBudget ? [th("Budget", true), paceHead] : th("Share", true)], [th(state.byMonth ? "Year" : state.year + soFar(), true, "year-total")]);
    return card(null, null, el("div", { class: "bar" }, el("h3", { text: "By category" }), el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { openLines("Personal spending", lines, "category"); } }, "See every line"), monthToggle()),
      table(state.byMonth ? "months" : "bars" + (anyBudget ? " budgeted" : ""), head, rows, "spending"));
  }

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
    var trend = trendCard("investment", "Dividends by month", y, { modes: ["month", "table"], goal: null, height: 220,
      series: [{ name: "Dividends and interest", color: X.colors.blue, values: M.investment_income.months }, { name: DATA.labels.measures.capital_gain_distributions, color: X.colors.aqua, values: M.capital_gain_distributions.months }] });
    var top = T ? [hero("Your securities, " + C.usDate(T.to), T.end), el("div", { class: "tiles three" },
        tileBox("Up, with your deposits", signed(T.end - T.start), C.percent((T.end - T.start) / T.start, 1), null, exact(T.end - T.start)), tileBox("You put in", signed(T.added), gainSpan(T) || "cash in less cash out", null, exact(T.added)),
        tileBox("Up, without your deposits", signed(T.gain), C.percent(T.ret, 1) + " return", null, exact(T.gain)))]
      : hero("Dividends and interest, " + state.year + soFar(), M.investment_income.total, deltaChip(M.investment_income.total, prevMeasure("investment_income")));
    return [top, el("div", { class: "cols" }, el("div", null, byAcc, paid), trend)];
  }
  function opener2(fn) { var o = opener(fn); o.class = "click"; return o; }

  function tabRental() {
    var y = yd();
    if (!y) return noData("Rental");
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
    // which months have no mortgage payment comes from the builder, so this tab and Things to fix always agree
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
    return [hero("Rentals, after mortgages, " + state.year + soFar(), total, null, [g.goal.cents === null ? null : pacePill(g.pace), deltaChip(total, prevMeasure("rental_net"))]),
      el("div", { class: "tiles" }, tiles),
      el("div", { class: "cols even narrow-stack" },
        card("By property", null, table(null, head, rows, "rental"),
          fold("rental:how", "How this is worked out", function () {
            return [para(DATA.labels.rental.net_cash_flow), para("Before mortgage payments: " + DATA.labels.rental.before_mortgage), para(DATA.labels.rental.coverage),
              R.excluded.length ? para("Kept out: " + R.excluded.map(function (e) { return amt(e.v) + " on " + C.usDate(e.d) + " (" + e.why + ")"; }).join("; ") + ".") : null];
          })),
        el("div", null, trendCard("rental", "Rental cash flow through the year", y, { series: [{ name: "Rental cash flow", color: X.colors.blue, values: y.measures.rental_net.months }], goal: g.goal.cents, first: "month" }),
          card("Mortgage payments", null, table(null, [th("Property"), th("Months paid", true), th("Months with no payment"), th("Months with more than one")], payRows)))),
      card("Rent by the month it is for", null, table("months", [th("Property")].concat(monthHead(), [th("Year", true)]), rentRows))];
  }

  function tabDevelopment() {
    var y = yd();
    if (!y) return noData("Development");
    var list = DATA.projects, D = y.development, lines = yearLines().filter(function (t) { return t.b === "development"; });
    if (!list || !list.length) return [hero("Development, your own money, " + state.year + soFar(), -D.own_money),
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
    return [hero(main.l + ", spent to date", main.total),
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
  function goalInput(line, year) {
    var defaults = defaultsFor(year) || {};
    var def = Object.prototype.hasOwnProperty.call(defaults, line.key) ? defaults[line.key] : null;
    var rule = DATA.goal_rules.lines.filter(function (g) { return g.key === line.key; })[0] || (line.key.indexOf("spend:") === 0 ? DATA.goal_rules.budget_lines : {});
    var told = state.goalMsg && state.goalMsg.key === line.key && state.goalMsg.year === year ? state.goalMsg : null;
    var msg = el("div", { class: "msg" + (told ? " " + told.kind : ""), text: told ? told.text : "" });
    var input = el("input", { class: "goal" + (line.goal.source === "typed" ? " typed" : ""), type: "text", inputmode: "decimal", value: line.goal.cents === null ? "" : amt(line.goal.cents), title: exact(line.goal.cents),
      "aria-label": "Goal for " + line.label, placeholder: "none",
      onchange: function () {
        var res = C.checkGoal(input.value, def, DATA.goal_rules.typed_number_limits, rule.usual_sign, amt);
        if (!res.ok) { input.className = "goal badinput"; msg.className = "msg bad"; msg.textContent = res.problem; return; }
        if (res.cents === line.goal.cents && line.goal.source !== "last year") { input.value = line.goal.cents === null ? "" : amt(line.goal.cents); return; }      // nothing changed
        setGoal(year, line.key, res.cents);
        state.said = "";
        state.goalMsg = res.warning || res.note ? { key: line.key, year: year, kind: res.warning ? "warn" : "info", text: res.warning || res.note } : null;   // said under the field it is about, until the next change
        scheduleRender();
      },
      onfocus: function () { input.select(); },      // typing replaces the number instead of adding to it
      onkeydown: function (e) { if (e.key === "Enter") input.blur(); } });
    // in a year with no data yet the column beside the field already shows last year's number, so only a typed goal is marked
    var from = !DATA.years[year] && line.goal.source === "last year" ? "" : sourceText(line.goal);
    return el("td", { class: "num", "data-v": line.goal.cents }, input, from ? el("span", { class: "goal-from", text: from }) : null, msg);
  }
  function sourceText(g) { return g.source === "typed" ? "you set it" : g.source === "last year" ? "last year's actual" : g.source === "cleared" ? "cleared" : ""; }

  function hasGoals(year) { return !!store.goals[year] && Object.keys(store.goals[year]).length > 0; }
  /** Goals opens on the year being planned while this year has nothing to compare with. */
  function goalYear() {
    if (state.goalYear) return state.goalYear;
    var next = String(parseInt(state.year, 10) + 1);
    return DATA.years[state.year] && !defaultsFor(state.year) && !hasGoals(state.year) && years().indexOf(next) !== -1 ? next : state.year;
  }
  function goalsBar(year) {
    return el("div", { class: "bar" }, toggle(years().map(function (y) { return [y, y]; }), year, function (y) { state.goalYear = y; state.goalMsg = null; render(); }),
      el("button", { type: "button", onclick: exportGoals }, "Save a goals file"),
      el("label", { class: "btn" }, "Load a goals file", el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: importGoals })),
      el("button", { type: "button", onclick: function () {
        var before = JSON.stringify(store.goals); delete store.goals[year]; saveStore(); offerUndo({ label: defaultsFor(year) ? "Goals for " + year + " reset" : "Goals for " + year + " cleared", goals: before }, true); state.said = buysOf(year).length ? "Your big purchases are kept." : ""; state.goalMsg = null; render();
      } }, "Start " + year + " over"),
      el("span", { class: "said", text: state.said || "" }));
  }
  function tabGoals() {
    var year = goalYear();
    return planStart(year) ? planPage(year) : goalsPage(year);
  }
  /** A year with nothing before it to plan from: the goals as a list, with what has come in so far. */
  function goalsPage(year) {
    var data = DATA.years[year], defaults = defaultsFor(year), cats = {};
    var lines = DATA.goal_rules.lines.map(function (g) { return goalLine(g.key, g.label, data ? (g.source.kind === "view" ? data.views[g.source.key].total : data.measures[g.source.key].total) : null, year); });
    if (data) data.spending.forEach(function (x) { cats[x.name] = x.total; });
    [defaults, store.goals[year]].forEach(function (d) { Object.keys(d || {}).forEach(function (k) { if (k.indexOf("spend:") === 0 && !(k.slice(6) in cats)) cats[k.slice(6)] = data ? 0 : null; }); });
    function size(l) { var v = l.actual === null ? (defaults || {})[l.key] : l.actual; return Math.abs(v || 0); }
    var budget = Object.keys(cats).map(function (n) { return goalLine("spend:" + n, n, cats[n], year); }).sort(function (a, b) { return size(b) - size(a) || a.label.localeCompare(b.label); });
    function rowsOf(list) { return list.map(function (l) { return el("tr", null, el("td", null, l.label), goalInput(l, year), data ? [num(l.actual), el("td", { class: "metercell" }, meter(l)), paceCell(l.pace)] : null); }); }
    function head(word) { var ph = th("Pace"); ph.classList.add("signed"); return data ? [th("Line"), th(word + " for " + year, true, "goal"), th("So far", true), th(""), ph] : [th("Line"), th(word + " for " + year, true, "goal")]; }
    return [hero("Goals for " + year + ", savings so far", data ? data.views.savings.total : null), goalsBar(year),
      el("div", { class: "cols even stack" }, card("Goals", null, table("tight goals", head("Goal"), rowsOf(lines), "goals")), card("Spending budget by category", null, table("tight goals", head("Budget"), rowsOf(budget), "budget")))];
  }
  /** One box of the plan. flip: spending is typed and shown as a plus and kept as a minus. Emptying a box puts its starting number back. */
  function planInput(year, key, label, flip, usual) {
    var defaults = defaultsFor(year) || {}, def = Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : null, g = C.goalFor(store, year, key, defaults), turn = function (v) { return v === null ? null : flip ? (v ? -v : 0) : v; };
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
    return el("td", { class: "num", "data-v": turn(g.cents) }, input, g.source === "typed" ? el("span", { class: "goal-from", text: "you set it" }) : null, msg);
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
  function planPage(year) {
    var start = planStart(year), data = DATA.years[year], defaults = defaultsFor(year), lastYear = String(parseInt(year, 10) - 1), base = (DATA.years[year] || DATA.plan).goal_defaults || {}, one = oneOffsOf(year), linked = paidLines(year);
    function goalOf(key) { return C.goalFor(store, year, key, defaults).cents; }
    function without(cents, test) { return cents - sum(linked.filter(test).map(function (t) { return t.v; })); }
    var keys = Object.keys(start), names = {};
    [base, store.goals[year]].forEach(function (d) { Object.keys(d || {}).forEach(function (k) { if (k.indexOf("spend:") === 0) names[k.slice(6)] = true; }); });
    if (data) data.spending.forEach(function (x) { names[x.name] = true; });
    var spentNow = {}; if (data) data.spending.forEach(function (x) { spentNow[x.name] = x.total; });
    var cats = Object.keys(names).map(function (n) {
      var key = "spend:" + n;
      return { n: n, key: key, last: base[key] || 0, one: one[n] || 0, plan: goalOf(key), actual: data ? without(spentNow[n] || 0, function (t) { return t.k.indexOf("personal") !== -1 && t.c.split(":")[0] === (n === "No category" ? "" : n); }) : null };
    }).sort(function (a, b) { return a.last - b.last || a.n.localeCompare(b.n); });
    var small = (DATA.plan.small_category_cents || 0), typed = function (c) { return !!store.goals[year] && Object.prototype.hasOwnProperty.call(store.goals[year], c.key); };
    var main = cats.filter(function (c) { return Math.abs(c.last) >= small; }), minor = cats.filter(function (c) { return Math.abs(c.last) < small; });
    var usual = sum(cats.map(function (c) { return c.plan || 0; })), values = keys.map(goalOf).concat([usual]), P = C.planSums(values, buysOf(year));
    function neg(v) { return v ? -v : 0; }
    function catRow(c, child) { return el("tr", { class: child ? "child" : null }, el("td", { text: c.n }), num(neg(c.last)), c.one ? num(c.one) : el("td", { class: "num nothing" }), planInput(year, c.key, c.n, true), data ? num(neg(c.actual)) : null); }
    var openSmall = !!state.open["plan:small"], o = opener(function () { state.open["plan:small"] = !openSmall; render(); });
    o.class = "click fixedrow" + (openSmall ? " opened" : ""); o["data-more"] = "plan:small";
    function totals(list) { return [num(neg(sum(list.map(function (c) { return c.last; })))), num(sum(list.map(function (c) { return c.one; }))), num(neg(sum(list.map(function (c) { return c.plan || 0; })))), data ? num(neg(sum(list.map(function (c) { return c.actual; })))) : null]; }
    var catRows = main.map(function (c) { return catRow(c); });
    if (minor.length) catRows.push(el("tr", o, el("td", null, caret(openSmall), "Smaller categories, " + minor.length), totals(minor)), openSmall ? minor.map(function (c) { return catRow(c, true); }) : null);
    catRows.push(el("tr", { class: "total" }, el("td", { text: "Total" }), totals(cats)));
    var anyOne = Object.keys(one).length > 0, out = oneOffsOut(year);
    var spending = card(null, null, el("div", { class: "bar" }, el("h3", { text: "Usual spending" }), el("span", { class: "spacer" }), !anyOne ? null : el("button", { type: "button", "data-oneoffs": out ? "out" : "in", onclick: function () {
        if (!store.goals[year]) store.goals[year] = {};
        if (out) delete store.goals[year][ONE_OFFS_OUT]; else store.goals[year][ONE_OFFS_OUT] = 1;
        saveStore(); render();
      } }, out ? "Put the " + lastYear + " one-offs back" : "Take the " + lastYear + " one-offs out")),
      table("tight goals plan", [th("Category"), th("Spent in " + lastYear, true), th("One-offs in it", true), th(year + " estimate", true), data ? th("So far", true) : null], catRows));
    var moneyRows = keys.map(function (k) {
      var l = start[k], actual = data ? without(sum(l.measures.map(function (m) { return data.measures[m] ? data.measures[m].total : 0; })), function (t) { return l.measures.some(function (m) { return t.k.indexOf(m) !== -1; }); }) : null;
      return el("tr", null, el("td", { text: l.l }), num(l.now), planInput(year, k, l.l, false, l.usual_sign), data ? num(actual) : null);
    });
    var told = keys.filter(function (k) { return start[k].about; }).map(function (k) { return para(start[k].l + ": " + start[k].about); }).concat((data ? [] : DATA.plan.notes || []).map(para));
    var money = card("Money in, and your home", null, table("tight goals plan", [th(""), th(lastYear, true), th(year + " estimate", true), data ? th("So far", true) : null], moneyRows), told.length ? fold("plan:about", "Where these start", function () { return told.concat([para("Every other line starts at " + lastYear + (data ? "." : " so far, through " + C.usDate(DATA.plan.based_through) + "."))]); }) : null);
    var beside = DATA.plan.beside || {}, mine = card("Your own goals", null, table("tight goals plan", [th(""), th("Your goal", true), th("This plan", true), data ? th("So far", true) : null], [
      el("tr", null, el("td", { text: beside.savings || "Your savings goal" }), planInput(year, "savings", beside.savings || "Your savings goal", false), num(P.planned), data ? num(data.views.savings.total) : null),
      el("tr", null, el("td", { text: beside.personal || "Your spending goal" }), planInput(year, "personal", beside.personal || "Your spending goal", true), num(neg(usual)), data ? num(neg(data.measures.personal.total)) : null)]),
      fold("plan:other", "Other goals", function () {
        return table("tight goals plan", [th(""), th("Your goal", true), data ? th("So far", true) : null], (DATA.plan.other_goals || []).map(function (k) { return el("tr", null, el("td", { text: DATA.labels.views[k].label }), planInput(year, k, DATA.labels.views[k].label, false), data ? num(data.views[k].total) : null); }));
      }));
    var before = DATA.years[lastYear];
    return [hero("Planned savings, " + year, P.planned, before ? lastYear + (DATA.plan.based_on === lastYear ? " so far: " : ": ") + amt(before.views.savings.total) : null), goalsBar(year),
      el("div", { class: "cols even stack" }, spending, el("div", null, money, buysCard(year), mine))];
  }
  function exportGoals() {
    var blob = new Blob([JSON.stringify({ app: "Finance Hub", schema: store.schema, saved_at: new Date().toISOString(), goals: store.goals, notes: store.notes, choices: choices, purchases: buys }, null, 1)], { type: "application/json" });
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
      e.target.value = "";
      if (incoming.unreadable || (!incoming.count && !incoming.notes.length && !nChoices && !theirBuys.length)) { state.said = "That file has no goals, notes or choices the hub can read. Nothing was changed."; return render(); }
      var before = { goals: JSON.stringify(store.goals), notes: JSON.stringify(store.notes), choices: JSON.stringify(choices), buys: JSON.stringify(buys) };
      if (theirBuys.length) { buys = C.mergePurchases(buys, theirBuys); saveBuys(); }      // a file from before 1.6.0 has none, and leaves the ones here alone
      if (nChoices) { choices = C.mergeChoices(choices, theirChoices); saveChoices(); }
      if (!incoming.count && !incoming.notes.length) {
        offerUndo({ label: "Goals file loaded", choices: before.choices, buys: before.buys });
        state.said = "Loaded " + file.name + ": " + plural(nChoices, "choice", "choices") + " on recommendations and " + plural(nBuys, "big purchase", "big purchases") + "."; return render();
      }
      var merged = C.mergeStore(store, incoming), years = Object.keys(incoming.goals), added = merged.notes.length - store.notes.length;
      store.goals = merged.goals; store.notes = merged.notes; saveStore();
      offerUndo({ label: "Goals file loaded", goals: before.goals, notes: before.notes, choices: before.choices, buys: before.buys });
      state.said = "Loaded " + file.name + ": " + (years.length ? plural(incoming.count, "goal", "goals") + " for " + years.join(" and ") + " (other years kept)" : "no goals") + ", " + plural(added, "new note", "new notes") + (nBuys ? ", " + plural(nBuys, "big purchase", "big purchases") : "") + "." + (incoming.note ? " " + incoming.note : "");
      render();
    };
    reader.readAsText(file);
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
  function tabFix() {
    var list = allChecks();
    var order = { stop: 0, fix: 1, look: 2 };
    list.sort(function (a, b) { return order[a.level] - order[b.level]; });
    var names = { stop: "Stop", fix: "Fix", look: "Look" };
    var nFix = list.filter(function (c) { return c.level !== "look"; }).length, nLook = list.length - nFix;
    var boxes = list.map(function (c) {
      var key = "fix:" + c.id, open = state.open[key], shut = c.level !== "stop" && !open && !state.open["more:" + c.id];
      var pill = el("span", { class: "pill " + (c.level === "stop" ? "bad" : c.level === "fix" ? "warn" : "plain"), text: names[c.level] });
      // things only worth a look start as one line each, so the ones that change a number stand out
      if (shut) return el("div", { class: "fix " + (c.level === "fix" ? "fix-level" : c.level) + " shut click", role: "button", tabindex: "0", onclick: function () { state.open["more:" + c.id] = true; render(); },
        onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); state.open["more:" + c.id] = true; render(); } } }, el("h3", null, pill, checkTitle(c), more()));
      return el("div", { class: "fix " + (c.level === "fix" ? "fix-level" : c.level) + (open ? " wide" : "") },
        el("h3", null, pill, checkTitle(c), c.listed ? el("span", { class: "pill plain", text: "listed by Claude" + (c.since ? " " + C.usDate(c.since) : "") }) : null),
        c.detail ? el("p", { text: c.detail }) : null, el("p", { class: "do", text: "What to do: " + c.fix }),
        el("div", { class: "fix-links" },
          c.items && c.items.length ? el("button", { type: "button", class: "linkbtn", onclick: function () { state.open[key] = !open; render(); } }, open ? "Hide the " + (c.items.length === 1 ? "line" : "lines") : "Show the " + plural(c.items.length, "line", "lines")) : null,
          c.level !== "stop" ? el("button", { type: "button", class: "linkbtn", onclick: function () { state.open[key] = false; state.open["more:" + c.id] = false; render(); } }, "Close") : null),
        open ? itemTable(c.items, key) : null);
    });
    return [el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: "Things to fix" }),
          el("div", { class: "hl-row" }, el("span", { class: "hero", text: String(nFix) }), el("span", { class: "delta", text: "to fix" + (nLook ? ", " + nLook + " to look at" : "") })))),
      boxes.length ? el("div", { class: "fixlist" }, boxes) : card(null, null, el("p", { text: "Nothing to fix." })),
      card(null, null, fold("fix:how", "What stop, fix and look mean", function () { return [para("Stop: the numbers cannot be trusted until it is fixed. Fix: a number is affected. Look: worth a look."), para("Nothing here changes Quicken. Fixes go on a list for you to approve.")]; }))];
  }
  function tabSave() {
    return REC ? recList() : card(null, null, el("p", { text: "Fills in after the next refresh of the numbers." }));
  }

  // ---------------------------------------------------------------- recommendations
  function capital(text) { return text ? text.charAt(0).toUpperCase() + text.slice(1) : text; }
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
      return el("tr", null, el("td", { text: m.l }), m.v === undefined ? cnt(m.n) : m.c ? el("td", { class: "num", "data-v": m.v, text: C.money(m.v) }) : num(m.v), el("td", { class: "note", text: m.t || "" }));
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
    var cards = insightCards();
    return [
      cards ? [el("h2", { class: "sec", text: "Insights" }), cards] : null,
      el("h2", { class: "sec", text: N.open_list }),
      card(null, null, openYear.length ? list.map(function (some) { return some.map(function (it) { return cardFor(it); }); }) : el("p", { text: P.nothing_open }),
        leftOut(REC.left_out), later.length ? foldRecs(later) : null,
        fold("recs:how", "How these are picked", function () { return [para(fill(P.hero, { date: C.usDate(REC.through) }).replace(/^open, /, "Open, ")), para(P.intro), para(REC.review.status)]; })),
      changed,
      marked("doing", N.doing), marked("done", N.done), marked("no", N.no),
      REC.not_found.length ? foldCard("recfold:notfound", N.not_found, REC.not_found.length, function () {
        return el("ul", { class: "plain" }, REC.not_found.map(function (f) { return el("li", { text: f.name + (f.why ? ". " + f.why : "") }); }));
      }) : null
    ];
  }
  function tabHow() {
    var hits = C.search(DATA.how.entries, state.howQuery);
    var input = el("input", { class: "search", type: "search", placeholder: "Search a word, like savings or mortgage", value: state.howQuery, "aria-label": "Search How it works",
      oninput: function () { state.howQuery = input.value; var pos = input.selectionStart; render(); var again = document.querySelector("input.search"); again.focus(); again.setSelectionRange(pos, pos); } });
    return [el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: "How it works" }), el("div", { class: "hl-row" }, el("span", { class: "delta", text: hits.length + " of " + DATA.how.entries.length + " entries" })))), input,
      card(null, null, hits.length ? el("dl", { class: "how" }, hits.map(function (e) { return el("div", null, el("dt", { text: e.term }), el("dd", { text: e.text })); })) : el("p", { text: "No entry has those words." }))];
  }
  function tabStatus() {
    var m = DATA.meta;
    function cents(v) { return el("td", { class: "num", "data-v": v, text: C.money(v) }); }       // the bank comparison is always to the cent
    var bank = C.bankSummary(DATA.accounts_status);
    var acc = DATA.accounts_status.map(function (s) {
      var state = s.pull === null ? null : s.matched || (s.diff ? "never" : "now");
      var pill = state === null ? el("span", { class: "pill plain", text: "Not compared" })
        : state === "never" ? el("span", { class: "pill bad", text: "Off by " + C.money(s.diff) })
        : state === "changed" ? el("span", { class: "pill bad", title: "This account matched the bank pull. Since then a line it held at that moment was removed or given another amount. Things to fix lists the lines.", text: "Off by " + C.money(s.diff) })
        : state === "earlier" ? el("span", { class: "pill plain", title: "Quicken matched the bank's balance in this pull. The lines added since explain the whole difference, and no bank balance has confirmed them yet." + (s.early ? " " + plural(s.early, "of them is", "of them are") + " dated well before the pull. Things to fix lists what to check." : ""), text: "Matched, then " + plural(s.since, "line", "lines") + " added" })
        : el("span", { class: "pill good", text: "Matches" });
      var since = state !== "earlier" ? el("td", { class: "num nothing", "data-v": 0, text: "" })
        : el("td", { class: "num", "data-v": s.diff, title: "The lines added since this account matched the bank come to " + C.money(s.diff) + ".", text: C.money(s.diff) });
      return el("tr", null, el("td", { text: s.label }), cents(s.quicken), s.pull === null ? el("td", { class: "num missing", text: "not in the pull" }) : cents(s.pull), el("td", null, pill), bank.moved ? since : null);
    });
    var checked = START.lastCheck();
    function clock(d) { return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
    var facts = [["App version", window.HUB_APP_VERSION], ["Data built", C.usDate(m.built_at.slice(0, 10)) + " at " + m.built_at.slice(11, 16)], ["Built by builder version", m.builder_version + ", rules version " + m.rules_version],
      ["Quicken export", m.export_file], ["Last bank line", C.usDate(m.export_last_date)], ["Bank pull file", m.pull_file || "none loaded"], ["Bank pull as of", C.usDate(m.pull_as_of) || "none"],
      ["Earlier export for comparison", DATA.previous ? DATA.previous.export_file : "none yet"], ["Years with data", Object.keys(DATA.years).join(", ")],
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
    return [el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: "Status" }))),
      el("div", { class: "cols even" },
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
          fold("status:how", "How to read this", function () { return [para("Each balance in Quicken beside the bank's balance in the latest monthly pull, to the cent."), bank.moved ? para("Lines added since an account matched have not been confirmed by a bank balance yet. Things to fix lists them.") : null]; })))];
  }

  // ---------------------------------------------------------------- frame
  function render() {
    var m = DATA.meta, bank = C.bankSummary(DATA.accounts_status), off = bank.off, stops = DATA.checks.filter(function (c) { return c.level === "stop"; }).length;
    var fixCount = allChecks().filter(function (c) { return c.level !== "look"; }).length, stale = staleDays();
    var yearSel = el("select", { class: "year", "aria-label": "Year", onchange: function () { go(null, yearSel.value); } },
      years().map(function (y) { return el("option", { value: y, selected: y === state.year }, DATA.years[y] ? y : y + " (plan)"); }));
    var pill = stops || off ? el("button", { type: "button", class: "pill bad", onclick: function () { go("fix"); } }, stops ? plural(stops, "problem stops", "problems stop") + " the numbers" : plural(off, "account", "accounts") + " off")
      : stale !== null ? el("button", { type: "button", class: "pill warn", onclick: function () { go("fix"); } }, "Data is " + stale + " days old")
      : !m.pull_file || !bank.compared ? el("button", { type: "button", class: "pill warn", title: "No account has been compared with a bank balance. Status says what is loaded.", onclick: function () { go("status"); } },
          !m.pull_file ? "No bank pull loaded" : "Nothing compared with the bank")
      : el("button", { type: "button", class: "pill good", title: bank.matched + " of " + DATA.accounts_status.length + " accounts are in the bank pull of " + C.usDate(m.pull_as_of) + " and matched it."
          + (bank.moved ? " Lines added since are not confirmed by a bank balance yet." : "") + (bank.missing ? " The others are not in the pull, so nothing has checked them." : ""), onclick: function () { go("status"); } },
          bank.moved ? "Matched the bank on " + C.usDate(m.pull_as_of) + ", " + plural(bank.since, "line", "lines") + " added since"
            : bank.missing ? "Matches the bank pull, " + plural(bank.missing, "account", "accounts") + " not in it" : "Matches the bank pull");
    var top = el("div", { class: "top" }, el("h1", { text: "Finance Hub" }), yearSel, pill,
      el("button", { type: "button", class: "loaded", title: "Built from " + m.export_file + ". Open Status.", onclick: function () { go("status"); } },
        "Data through " + C.usDate(m.export_last_date), el("span", { class: "ver", text: "version " + window.HUB_APP_VERSION })));
    var tabs = el("nav", { class: "tabs" }, TABS.map(function (t) {
      return [t[0] === "how" ? el("span", { class: "gap" }) : null, el("button", { type: "button", class: state.tab === t[0] ? "on" : null, onclick: function () { go(t[0]); } }, t[1],
        t[0] === "fix" && fixCount ? el("span", { class: "pill warn count", text: String(fixCount) }) : null)];
    }));
    var fn = { overview: tabOverview, worth: tabWorth, total: tabTotal, savings: tabSavings, spending: tabSpending, investment: tabInvestment, rental: tabRental, development: tabDevelopment,
      goals: tabGoals, fix: tabFix, save: tabSave, how: tabHow, status: tabStatus }[state.tab];
    var scrollTop = (document.querySelector(".main") || {}).scrollTop || 0;
    var main = el("main", { class: "main" }, el("div", { class: "page" }, fn()));
    var undo = state.undo ? el("div", { class: "undo" }, el("span", { text: state.undo.label + "." }), el("button", { type: "button", onclick: function () {
      if (state.undo.goals !== undefined) store.goals = JSON.parse(state.undo.goals);
      if (state.undo.notes !== undefined) store.notes = JSON.parse(state.undo.notes);
      if (state.undo.buys !== undefined) { buys = JSON.parse(state.undo.buys); saveBuys(); }
      if (state.undo.choices !== undefined) { choices = JSON.parse(state.undo.choices); saveChoices(); }
      saveStore(); state.undo = null; state.said = "Undone."; render();
    } }, "Undo"), el("button", { type: "button", onclick: function () { state.undo = null; render(); } }, "Dismiss")) : null;
    var trouble = saveProblem || store.note;
    var banner = trouble ? el("div", { class: "banner", role: "alert", text: trouble }) : "";
    pendingRender = false;
    X.hideTip();
    app.replaceChildren(top, tabs, banner, el("div", { class: "body" }, main, drillPanel()), undo || "");
    document.querySelector(".main").scrollTop = scrollTop;
    X.drawAll(app);
  }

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
