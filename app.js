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
  var TABS = [
    ["overview", "Overview"], ["total", "Total"], ["savings", "Savings"], ["spending", "Spending"], ["investment", "Investment"],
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
  var state = { tab: "overview", year: String(DATA.meta.last_year), drill: null, byMonth: false, howQuery: "", undo: null, said: "", open: {}, sort: {}, chart: {}, project: null };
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
    if (e.key !== STORE_KEY) return;
    store = loadStore(); state.undo = null; state.said = "Goals were changed in another window and are now shown here."; scheduleRender();
  });
  function readHash() {
    var parts = (location.hash || "").replace(/^#/, "").split("/");
    if (TABS.some(function (t) { return t[0] === parts[0]; })) state.tab = parts[0];
    if (parts[1] && years().indexOf(parts[1]) !== -1) state.year = parts[1];
  }
  function go(tab, year) {
    var before = state.tab;
    state.tab = tab || state.tab; state.year = year || state.year; state.drill = null; state.said = "";
    if (year && !DATA.years[state.year] && ["goals", "how", "status"].indexOf(state.tab) === -1) state.tab = "goals";      // a year with no data yet has only goals to show
    if (state.tab !== before) { state.undo = null; state.goalMsg = null; }
    history.replaceState(null, "", "#" + state.tab + "/" + state.year);
    render();
  }
  function years() { return Object.keys(DATA.years).concat([DATA.plan.year]); }
  function yd() { return DATA.years[state.year] || null; }
  function isPlanYear() { return !DATA.years[state.year]; }
  function yearLines() { var y = parseInt(state.year, 10); return DATA.tx.filter(function (t) { return t.y === y; }); }
  function defaultsFor(year) { return DATA.years[year] ? DATA.years[year].goal_defaults : (year === DATA.plan.year ? DATA.plan.goal_defaults : null); }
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
    return el("table", { class: cls || null }, el("thead", null, el("tr", null, heads)), el("tbody", null, body));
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
      el("div", { class: "hl-main" }, el("h2", { text: label + ", " + state.year + " so far" }),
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
      partial && mode !== "run" ? el("p", { class: "note", text: MONTHS[upto - 1] + " is not a full month yet. The data runs through " + C.usDate(y.through) + "." }) : null, o.note ? el("p", { class: "note", text: o.note }) : null);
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
        el("p", { class: "note", text: "Pick a row to see its lines." })];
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
    return card(null, null, el("p", { text: "No " + state.year + " data yet. " + what + " starts with the first Quicken export that has a " + state.year + " bank line. Goals for " + state.year + " can be set now on the Goals tab." }),
      el("div", { class: "bar" }, el("button", { type: "button", onclick: function () { go("goals"); } }, "Open Goals")));
  }
  function incomeOf(M) { return sum([M.net_pay.total, M.other_income.total, M.rental_net.total, M.investment_income.total]); }

  function tabOverview() {
    var y = yd();
    if (!y) return noData("The overview");
    var V = y.views, M = y.measures, upto = monthsWithData(y);
    var sg = goalLine("savings", "Savings", V.savings.total, state.year), income = incomeOf(M), rate = income > 0 ? V.savings.total / income : null;
    var hero = el("div", { class: "card herocard click", role: "button", tabindex: "0", onclick: function () { go("savings"); }, onkeydown: function (e) { if (e.key === "Enter") go("savings"); } },
      el("h3", null, "Savings, " + state.year + " so far", more()),
      el("div", { class: "hero", title: exact(V.savings.total), text: amt(V.savings.total) }),
      el("p", { class: "walk-line", text: oneLine(DATA.labels.views.savings) }),
      el("div", { class: "hl-row" }, pacePill(sg.pace), deltaChip(V.savings.total, prevView("savings"))),
      sg.goal.cents === null ? el("p", { class: "note", text: "No savings goal is set for " + state.year + ". Set one on the Goals tab and this shows how you stand against it." })
        : [meter(sg), el("p", { class: "note", text: "Goal for the year " + amt(sg.goal.cents) + ". Expected by now " + amt(sg.pace.expected) + "." })],
      el("dl", { class: "facts" },
        el("div", null, el("dt", { text: "Money that came in" }), el("dd", { title: exact(income), text: amt(income) })),
        el("div", null, el("dt", { text: "Savings rate" }), el("dd", { text: C.percent(rate) }))));
    var tiles = [["without_development", "view", "Performance without development", "total"], ["rental_net", "measure", "Rental cash flow", "rental"],
      ["investment_income", "measure", "Dividends and interest", "investment"], ["personal", "measure", "Personal spending", "spending"], ["own_money_development", "view", "Development, your own money", "development"]].map(function (r) {
      var src = r[1] === "view" ? V[r[0]] : M[r[0]], prev = r[1] === "view" ? prevView(r[0]) : prevMeasure(r[0]);
      var g = goalLine(r[0], r[2], src.total, state.year);
      return el("button", { type: "button", class: "tile", onclick: function () { go(r[3]); } },
        el("span", { class: "tile-label" }, r[2]), el("span", { class: "tile-value", title: exact(src.total), text: amt(src.total) }),
        X.spark(src.months, upto, r[2] + " by month"),
        el("span", { class: "tile-foot" }, g.goal.cents === null ? deltaChip(src.total, prev) || el("span", { class: "delta", text: MONTHS[upto - 1] + " so far " + amt(src.months[upto - 1]) + (upto > 1 ? " · " + MONTHS[upto - 2] + " " + amt(src.months[upto - 2]) : "") }) : pacePill(g.pace, true)));
    });
    var checks = allChecks(), order = { stop: 0, fix: 1, look: 2 }, names = { stop: "Stop", fix: "Fix", look: "Look" };
    var counts = { stop: 0, fix: 0, look: 0 };
    checks.forEach(function (c) { counts[c.level] += 1; });
    var top = checks.slice().sort(function (a, b) { return order[a.level] - order[b.level]; }).slice(0, 5);
    var attention = card(null, null, el("div", { class: "bar" }, el("h3", { text: "Things to fix" }),
      counts.stop ? el("span", { class: "pill bad", text: counts.stop + " stop" }) : null, el("span", { class: "pill " + (counts.fix ? "warn" : "plain"), text: counts.fix + " fix" }), el("span", { class: "pill plain", text: counts.look + " look" }),
      el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { go("fix"); } }, "See all " + checks.length)),
      checks.length ? el("ul", { class: "plain attention" }, top.map(function (c) {
        return el("li", { class: "click", onclick: function () { state.open["fix:" + c.id] = true; go("fix"); } }, el("span", { class: "pill " + (c.level === "stop" ? "bad" : c.level === "fix" ? "warn" : "plain"), text: names[c.level] }), el("span", { text: checkTitle(c) }), more());
      })) : el("p", { text: "Nothing to fix." }));
    var worst = y.spending.filter(function (s) { return s.total < 0; }).slice(0, 5), big = worst.length ? -worst[0].total : 1;
    var spend = card(null, null, el("div", { class: "bar" }, el("h3", { text: "Where personal spending went" }), el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { go("spending"); } }, "Open Spending")),
      table("bars", [th("Category"), th(""), th(state.year + " so far", true)], worst.map(function (s) {
        return el("tr", { class: "click", onclick: function () { state.open["spend:" + s.name] = true; go("spending"); } }, el("td", null, s.name), barTd(0, -s.total, 0, big, "out"), num(s.total));
      })), el("p", { class: "note", text: "The five largest of " + y.spending.length + " categories." }));
    return [
      el("div", { class: "cols hero-row walk-row" }, hero, walkCard(y, "overview")),
      el("div", { class: "tiles" }, tiles),
      topRecs(),
      trendCard("overview", "Savings through the year", y, { series: [{ name: "Savings", color: X.colors.blue, values: V.savings.months }], goal: sg.goal.cents, height: 220 }),
      el("div", { class: "cols even" }, attention, spend)
    ];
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
      table("walk", [th("Line"), th(state.year + " so far", true)], rows),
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
    var V = y.views, L = DATA.labels;
    var plan = V.before_development.parts.map(function (k) { return ["measure", k]; }).concat([["view", "before_development"], ["measure", "capital_gain_distributions"],
      ["missing", "Price changes on investments"], ["view", "without_development"], ["measure", "development"], ["measure", "loan_draws"], ["view", "total"]]);
    var g = goalLine("total", L.views.total.label, V.total.total, state.year);
    var uses = y.uses.map(function (u) { return el("tr", null, el("td", { text: u.label }), num(u.amount)); });
    uses.push(el("tr", { class: "total" }, el("td", { text: "Total traced" }), num(y.uses_total)));
    var left = card(null, null, el("div", { class: "bar" }, el("h3", { text: "How " + L.views.total.label + " is built" }), el("span", { class: "spacer" }), monthToggle()),
      buildTable("total", y, plan, "Holding costs sit inside development spending and count once here. Pick a line to see its categories and bank lines."));
    var trend = trendCard("total", L.views.total.label + " through the year", y, { series: [{ name: L.views.total.label, color: X.colors.blue, values: V.total.months }], goal: g.goal.cents });
    var right = card("Where the money went", y.ties ? L.views.total.label + " traced to where it ended up." : "This does not equal " + L.views.total.label + ". See Things to fix.", table(null, [th("Where"), th("Amount", true)], uses, "uses"));
    return [headline(L.views.total.label, V.total.total, prevView("total"), fullLine(L.views.total), g.goal.cents === null ? null : g.pace, totalNotes(y)),
      state.byMonth ? [left, el("div", { class: "cols even" }, trend, right), walkCard(y, "total")] : el("div", { class: "cols" }, el("div", null, walkCard(y, "total"), left), el("div", null, trend, right))];
  }

  function tabSavings() {
    var y = yd();
    if (!y) return noData("Savings");
    var V = y.views, M = y.measures, income = incomeOf(M), rate = income > 0 ? V.savings.total / income : null;
    var g = goalLine("savings", "Savings", V.savings.total, state.year);
    var plan = V.before_development.parts.map(function (k) { return ["measure", k]; }).concat([["view", "before_development"], ["measure", "holding_costs"], ["view", "savings"]]);
    var left = card(null, null, el("div", { class: "bar" }, el("h3", { text: "How savings is built" }), el("span", { class: "spacer" }), monthToggle()),
      buildTable("savings", y, plan, "No capital gain of any kind is in savings. The holding costs stay filed as development in Quicken."));
    var trend = trendCard("savings", "Savings through the year", y, { series: [{ name: "Savings", color: X.colors.blue, values: V.savings.months }], goal: g.goal.cents });
    var goal = card(null, null, el("div", { class: "bar" }, el("h3", { text: "Against your goal" }), el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { go("goals"); } }, g.goal.cents === null ? "Set a goal" : "Change the goal")),
      g.goal.cents === null ? null : meter(g),
      el("dl", { class: "facts wide" },
        el("div", null, el("dt", { text: "Goal for " + state.year }), el("dd", { text: g.goal.cents === null ? "none set" : amt(g.goal.cents) })),
        g.pace.expected === null ? null : el("div", null, el("dt", { text: "Expected so far" }), el("dd", { text: amt(g.pace.expected) })),
        g.pace.projected === null ? null : el("div", null, el("dt", { text: "Year-end at this pace" }), el("dd", { text: amt(g.pace.projected) })),
        el("div", null, el("dt", { text: "Money that came in" }), el("dd", { title: exact(income), text: amt(income) })),
        el("div", null, el("dt", { text: "Savings rate" }), el("dd", { text: C.percent(rate) }))),
      el("p", { class: "note", text: "Savings rate is savings divided by the money that came in: net pay, other income, rental cash flow, dividends and interest." }));
    return [headline(DATA.labels.views.savings.label, V.savings.total, prevView("savings"), fullLine(DATA.labels.views.savings), g.pace),
      state.byMonth ? [left, el("div", { class: "cols even" }, trend, goal), walkCard(y, "savings")] : el("div", { class: "cols" }, el("div", null, left, walkCard(y, "savings")), el("div", null, trend, goal))];
  }

  function tabSpending() {
    var y = yd();
    if (!y) return noData("Spending");
    var total = y.measures.personal.total;
    var lines = yearLines().filter(function (t) { return t.b === "personal"; });
    var g = goalLine("personal", "Personal spending", total, state.year);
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
    var head = [th("Category")].concat(state.byMonth ? monthHead() : [th(""), anyBudget ? [th("Budget", true), paceHead] : th("Share", true)], [th(state.byMonth ? "Year" : state.year + " so far", true, "year-total")]);
    var left = card(null, null, el("div", { class: "bar" }, el("h3", { text: "By category" }), el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { openLines("Personal spending", lines, "category"); } }, "See every line"), monthToggle()),
      table(state.byMonth ? "months" : "bars" + (anyBudget ? " budgeted" : ""), head, rows, "spending"),
      el("p", { class: "note", text: "Pick a category to see what is inside it, then a row to see its bank lines. Click a column name to sort." + (anyBudget ? " Budget is for the whole year, and the dark mark on a bar shows it. Budgets are set on the Goals tab." : " No category has a budget for " + state.year + ". Set them on the Goals tab and they show here.") }));
    var trend = trendCard("spending", "Personal spending through the year", y, { series: [{ name: "Spent", color: X.colors.orange, values: C.flip(y.measures.personal.months) }], goal: g.goal.cents === null ? null : -g.goal.cents, goalWord: "Budget", first: "month", heights: true,
      note: "The graph shows spending as a height. Everywhere else spending is a minus." });
    var out = lines.filter(function (t) { return t.v < 0; }), back = lines.filter(function (t) { return t.v > 0; });
    var within = DATA.display && DATA.display.payment_came_back_within_days, kept = C.notReturned(lines, within), dropped = out.length - kept.length;
    var largest = kept.slice().sort(function (a, b) { return a.v - b.v; }).slice(0, 8);
    var biggest = card("Largest single payments", null, table("tight", [th("Date"), th("Payee"), th("Category"), th("Amount", true)], largest.map(function (t) {
      return el("tr", null, dateTd(t.d), el("td", { text: t.p || t.m || "" }), el("td", { text: t.c || "No category" }), num(t.v));
    }), "largest"), dropped ? el("p", { class: "note", text: "Leaves out " + plural(dropped, "payment", "payments") + " where the same amount came back in the same category" + (within ? " within " + within + " days." : ".") }) : null);
    var facts = el("dl", { class: "facts" },
      el("div", { class: "click", onclick: function () { openLines("Paid out", out, "category"); } }, el("dt", null, "Paid out", more()), el("dd", { title: exact(C.sumLines(out)), text: amt(C.sumLines(out)) })),
      el("div", { class: "click", onclick: function () { openLines("Came back", back, "category"); } }, el("dt", null, "Came back, " + plural(back.length, "line", "lines"), more()), el("dd", { title: exact(C.sumLines(back)), text: amt(C.sumLines(back)) })));
    return [headline("Personal spending", total, prevMeasure("personal"), "Every bank and card line that is not income, rental, development, business or a transfer. The big number is what was paid out less what came back as refunds and repayments, so spending shows as a minus.", g.goal.cents === null ? null : g.pace, facts),
      state.byMonth ? [left, el("div", { class: "cols even" }, trend, biggest)] : el("div", { class: "cols" }, left, el("div", null, trend, biggest))];
  }

  function tabInvestment() {
    var y = yd();
    if (!y) return noData("Investment");
    var I = y.investment, M = y.measures, lines = yearLines();
    var anyValue = I.accounts.some(function (a) { return a.values.length; }), added = 0;
    function flowLines(a) { return a.flows.map(function (f) { return { d: f.d, a: a.label, p: f.v >= 0 ? "Moved in from a bank account" : "Moved out to a bank account", c: "Money moved in and out", t: "", v: f.v }; }); }
    var rows = I.accounts.map(function (a) {
      var last = a.values.length ? a.values[a.values.length - 1] : null, addTd = num(a.money_added);
      added += a.money_added;
      if (a.flows.length) {
        addTd.className += " click link"; addTd.title = "See each transfer. Exact amount " + C.money(a.money_added);
        addTd.addEventListener("click", function (e) { e.stopPropagation(); openLines(a.label + ": money moved in and out", flowLines(a), "category"); });
      }
      // a number opens the lines behind that number; the account's name opens both kinds of income together
      function part(cents, key, word) {
        var td = num(cents);
        if (cents) { td.className += " click"; td.addEventListener("click", function (e) { e.stopPropagation(); openLines(a.label + ": " + word, lines.filter(function (t) { return t.a === a.name && t.k.indexOf(key) !== -1; }), "category"); }); }
        return td;
      }
      return el("tr", { class: "click", onclick: function () {
        openLines(a.label + ": dividends, interest and " + word("gains_lower"), lines.filter(function (t) { return t.a === a.name && t.b === "investment"; }), "category");
      } }, el("td", null, a.label, more()), !anyValue ? null : last ? num(last.value) : el("td", { class: "num missing", text: "not on file" }),
        part(a.income, "investment_income", "dividends and interest"), part(a.capital_gains, "capital_gain_distributions", word("gains_lower")), addTd,
        !anyValue ? null : el("td", { class: "num" + (a.ret ? "" : " missing"), "data-v": a.ret ? Math.round(a.ret.ret * 1000000) : null, text: a.ret ? C.percent(a.ret.ret, 2) : "not on file" }));
    });
    rows.push(el("tr", { class: "click", onclick: function () {
      openLines("Interest on cash", lines.filter(function (t) { return t.k.indexOf("investment_income") !== -1 && !I.accounts.some(function (a) { return a.name === t.a; }); }), "account");
    } }, el("td", null, "Interest on the cash accounts", more()), anyValue ? el("td") : null, num(I.cash_interest), el("td"), el("td"), anyValue ? el("td") : null));
    rows.push(el("tr", { class: "total" }, el("td", { text: "Total" }), anyValue ? el("td") : null, num(I.income_total), num(I.capital_gains_total), num(added), anyValue ? el("td") : null));
    var notes = [];
    I.accounts.forEach(function (a) {
      if (a.unlabeled_count) notes.push(a.label + ": " + plural(a.unlabeled_count, "cash line", "cash lines") + " with no category (" + amt(a.unlabeled_net) + " in all) " + (a.unlabeled_count === 1 ? "is" : "are") + " not counted yet. See Things to fix.");
      if (a.ret) notes.push(a.label + ": return from " + C.usDate(a.ret.from) + " to " + C.usDate(a.ret.to) + ".");
    });
    var g = goalLine("investment_income", "Dividends and interest", M.investment_income.total, state.year);
    var trend = trendCard("investment", "Investment income through the year", y, { modes: ["month", "table"], goal: null, height: 250,
      series: [{ name: "Dividends and interest", color: X.colors.blue, values: M.investment_income.months }, { name: DATA.labels.measures.capital_gain_distributions, color: X.colors.aqua, values: M.capital_gain_distributions.months }] });
    var facts = el("dl", { class: "facts" },
      el("div", { class: "click", onclick: function () { openMeasure("capital_gain_distributions"); } }, el("dt", null, DATA.labels.measures.capital_gain_distributions, more()), el("dd", { title: exact(I.capital_gains_total), text: amt(I.capital_gains_total) })),
      !(M.investment_costs && M.investment_costs.total) ? null : el("div", { class: "click", onclick: function () { openMeasure("investment_costs"); } }, el("dt", null, DATA.labels.measures.investment_costs, more()), el("dd", { title: exact(M.investment_costs.total), text: amt(M.investment_costs.total) })),
      el("div", null, el("dt", { text: "Money added to the accounts" }), el("dd", { title: exact(added), text: amt(added) })));
    var head = [th("Account"), anyValue ? th("Value", true) : null, th("Dividends and interest", true), th(DATA.labels.measures.capital_gain_distributions, true), th("Money added", true), anyValue ? th("Return", true) : null];
    return [headline("Dividends and interest", M.investment_income.total, prevMeasure("investment_income"),
        "Paid into the investment and cash accounts this year. " + DATA.labels.measures.capital_gain_distributions + " are counted apart and are not part of savings." + (anyValue ? "" : " Account values and returns show here once a monthly pull carries each account's value. None is on file yet."), g.goal.cents === null ? null : g.pace, facts),
      el("div", { class: "cols even narrow-stack" },
        card("By account", null, table(null, head, rows, "inv-accounts"),
          el("p", { class: "note", text: "Money added is cash moved in from your bank accounts, less cash moved out. Pick a number in that column to see each transfer." + (anyValue ? " " + DATA.labels.investment_return : "") }),
          notes.map(function (n) { return el("p", { class: "note", text: n }); })),
        trend)];
  }

  function tabRental() {
    var y = yd();
    if (!y) return noData("Rental");
    var R = y.rental, lines = yearLines().filter(function (t) { return t.b === "rental"; }), props = R.columns.slice(0, -1), upto = monthsWithData(y);
    function cellLines(cat, ci) { return lines.filter(function (t) { return (cat === null || t.c === cat) && (ci === null || (ci < props.length ? t.t === props[ci] : props.indexOf(t.t) === -1)); }); }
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
        el("span", { class: "tile-label" }, p), el("span", { class: "tile-kind", text: "Net cash flow, " + state.year + " so far" }),
        el("span", { class: "tile-value", title: exact(R.net[i]), text: amt(R.net[i]) }),
        el("span", { class: "tile-foot" }, el("span", { class: "delta", text: "Before the mortgage " + amt(R.before_mortgage[i]) + (c === null || c === undefined ? "" : " · covers its mortgage " + c.toFixed(2) + " times") }),
          w.missing.length ? el("span", { class: "pill warn", text: "No mortgage payment in " + monthNames(w.missing) }) : null));
    });
    var rentRows = props.map(function (p) { return el("tr", null, el("td", { text: p }), monthCells(R.rent_by_month[p]), num(sum(R.rent_by_month[p]))); });
    var payRows = props.map(function (p) {
      var w = watch(p);
      return el("tr", null, el("td", { text: p }), cnt(w.paid, w.paid + " of " + W.months_counted),
        w.watched === false ? el("td", { class: "quiet", colspan: "2", text: "Not checked: too few payments on file to tell what is missing" })
          : [el("td", { class: w.missing.length ? "flag" : "quiet", text: w.missing.length ? monthNames(w.missing) : "None" }), el("td", { class: "quiet", text: w.double.length ? monthNames(w.double) : "None" })]);
    });
    var total = y.measures.rental_net.total, g = goalLine("rental_net", "Rental cash flow", total, state.year);
    return [headline("Rental cash flow", total, prevMeasure("rental_net"), DATA.labels.rental.net_cash_flow, g.goal.cents === null ? null : g.pace),
      el("div", { class: "tiles" }, tiles),
      el("div", { class: "cols even narrow-stack" },
        card("By property", null, table(null, head, rows, "rental"),
          el("p", { class: "note", text: "Before mortgage payments: " + DATA.labels.rental.before_mortgage.charAt(0).toLowerCase() + DATA.labels.rental.before_mortgage.slice(1) + " " + DATA.labels.rental.coverage }),
          R.excluded.length ? el("p", { class: "note", text: "Kept out: " + R.excluded.map(function (e) { return amt(e.v) + " on " + C.usDate(e.d) + " (" + e.why + ")"; }).join("; ") + "." }) : null),
        el("div", null, trendCard("rental", "Rental cash flow through the year", y, { series: [{ name: "Rental cash flow", color: X.colors.blue, values: y.measures.rental_net.months }], goal: g.goal.cents, first: "month" }),
          card("Mortgage payments", null, table(null, [th("Property"), th("Months paid", true), th("Months with no payment"), th("Months with more than one")], payRows),
            el("p", { class: "note", text: "Counts " + plural(W.months_counted, "month", "months") + " of " + state.year + (W.after_day ? ". A month counts once the data reaches its " + W.after_day + "th." : ".") })))),
      card("Rent by the month it is for", null, table("months", [th("Property")].concat(monthHead(), [th("Year", true)]), rentRows))];
  }

  function tabDevelopment() {
    var y = yd();
    if (!y) return noData("Development");
    var D = y.development, lines = yearLines().filter(function (t) { return t.b === "development"; });
    var all = D.projects || [];                              // a data file from before projects has none
    var projects = all.filter(function (p) { return p.lines || p.draws || p.spending; });
    var picked = projects.filter(function (p) { return p.tag === state.project; })[0] || null;
    if (!picked) state.project = null;
    var tagOf = function (t) { return all.some(function (p) { return p.tag && p.tag === t.t; }) ? t.t : ""; };
    var shown = picked ? [picked] : projects;
    var view = picked ? { label: picked.label, spending: picked.spending, draws: picked.draws, own: picked.own_money, rows: picked.rows, months: picked.months, drawMonths: picked.draw_months,
        detailTotal: picked.detail.total, lines: lines.filter(function (t) { return tagOf(t) === picked.tag; }) }
      : { label: "All projects", spending: D.spending, draws: D.draws, own: D.own_money, rows: D.rows, months: y.measures.development.months, drawMonths: y.measures.loan_draws.months,
        detailTotal: sum(projects.map(function (p) { return p.detail.total; })), lines: lines };
    var moneyBack = view.spending > 0;                       // more came in than went out, as with a refund or a check received
    var picker = toggle([["", "All projects"]].concat(projects.map(function (p) { return [p.tag || "none", p.label]; })), picked ? (picked.tag || "none") : "", function (v) { state.project = v === "" ? null : v === "none" ? "" : v; render(); });
    var byProject = card("By project", null, table(null, [th("Project"), th("Spent", true), th("Paid by loan draws", true), th("Your own money", true)],
      projects.map(function (p) {
        return el("tr", { class: "click" + (picked === p ? " picked" : ""), onclick: function () { state.project = p.tag; render(); } }, el("td", null, p.label, more()), num(p.spending), num(p.draws), num(p.own_money));
      }).concat([el("tr", { class: "total click", onclick: function () { state.project = null; render(); } }, el("td", { text: "All projects" }), num(D.spending), num(D.draws), num(D.own_money))]), "dev-projects"),
      el("p", { class: "note", text: "A project is a tag in Quicken. Loan draws carry no tag there, so the settings file says which project they pay for" +
        (projects.some(function (p) { return p.draws_assigned; }) ? ": " + projects.filter(function (p) { return p.draws_assigned; })[0].label + "." : ".") + " A plus under Spent means more came in than went out." }));
    var big = view.rows.reduce(function (a, g) { return Math.max(a, Math.abs(g.total)); }, 1);
    var rows = [];
    function drawLinesOf(list) { return flatten(list.map(function (p) { return p.draw_lines.map(function (t) { return { d: t.d, a: t.a, p: t.p || t.m || "", c: "Construction loan draw", t: p.tag || "", v: t.v }; }); })); }
    function detailLinesOf(list) { return flatten(list.map(function (p) { return p.detail.lines.map(function (t) { return { d: t.d, a: t.a, p: t.p || t.m || "", c: t.sub || "", t: p.tag || "", v: t.v }; }); })); }
    view.rows.forEach(function (g) {
      if (!g.total && g.children.every(function (c) { return !c.total; })) return;      // a phase with nothing in it this year
      var open = state.open["dev:" + g.label];
      rows.push(el("tr", { class: "click" + (open ? " opened" : ""), onclick: function () { state.open["dev:" + g.label] = !open; render(); } }, el("td", { "data-s": g.label }, caret(open), g.label, g.children.length > 1 ? el("span", { class: "sub-count", text: g.children.length + " parts" }) : null),
        barTd(0, Math.abs(g.total), 0, big, g.total > 0 ? "in" : "out"), num(g.total)));
      if (open) g.children.forEach(function (c) {
        rows.push(el("tr", { class: "click child", onclick: function () {
          openLines(g.label + ": " + c.label, view.lines.filter(function (t) { return c.cats.indexOf(t.c) !== -1; }), "category");
        } }, el("td", null, c.label, more()), barTd(0, Math.abs(c.total), 0, big, c.total > 0 ? "in faint" : "out faint"), num(c.total)));
      });
    });
    rows.push(el("tr", { class: "total" }, el("td", { text: moneyBack ? "Money in, less money out" : "Development spending" }), el("td"), num(view.spending)));
    var openDraws = view.draws ? function () { openLines(view.label + ": construction loan draws", drawLinesOf(shown), "category"); } : null;
    rows.push(el("tr", { class: "fixed" + (openDraws ? " click" : ""), onclick: openDraws }, el("td", null, DATA.labels.measures.loan_draws, openDraws ? more() : null), el("td"), num(view.draws)));
    rows.push(el("tr", { class: "total" }, el("td", { text: view.own > 0 ? "Money back to you" : "Paid with your own money" }), el("td"), num(view.own)));
    var rule = DATA.labels.development || {};

    // every loan draw and every construction payment in one list by date, so a draw reads against what was paid around it
    var construction = D.loans.filter(function (l) { return l.draws_to_date !== undefined; }), events = [];
    var earlier = construction.length && construction.every(function (l) { return l.draws_to_date === D.draws; }) ? "" : state.year + " ";
    shown.forEach(function (p) {
      // a draw's payee is shown only when it reads as a name; a bank's reference code beside the draw says nothing
      p.draw_lines.forEach(function (t) { events.push({ d: t.d, isDraw: true, ref: /[A-Za-z]{4,}/.test(t.p || "") ? t.p : "", project: p.label, v: t.v }); });
      p.detail.lines.forEach(function (t) { events.push({ d: t.d, who: t.p || t.m || "", memo: t.p && t.m ? t.m : "", sub: t.sub, project: p.label, v: t.v }); });
    });
    events.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : (a.isDraw ? 0 : 1) - (b.isDraw ? 0 : 1); });
    var drawCount = 0, payCount = 0, drawSum = 0, paySum = 0, manyProjects = !picked && projects.length > 1;
    var eventRows = events.map(function (e) {
      if (e.isDraw) { drawCount += 1; drawSum += e.v; } else { payCount += 1; paySum += e.v; }
      return el("tr", { class: e.isDraw ? "drawrow" : null }, dateTd(e.d),
        e.isDraw ? el("td", null, el("strong", { text: "Loan draw " + earlier + drawCount }), e.ref ? el("span", { class: "sub-count", text: e.ref }) : null) : el("td", { text: e.who }, e.memo ? el("span", { class: "sub-count", text: e.memo }) : null),
        el("td", { text: e.isDraw ? "" : e.sub }), manyProjects ? el("td", { text: e.project }) : null,
        e.isDraw ? num(e.v) : el("td", { class: "num" }), e.isDraw ? el("td", { class: "num" }) : num(e.v));
    });
    eventRows.push(el("tr", { class: "total" }, el("td", { colspan: manyProjects ? "4" : "3", text: plural(drawCount, "draw", "draws") + " and " + plural(payCount, "payment", "payments") }), num(drawSum), num(paySum)));
    var timeline = card("Loan draws and construction payments", rule.detail_explain || "",
      events.length ? table("tight", [th("Date"), th("Paid to"), th("Filed under"), manyProjects ? th("Project") : null, th("Loan draw", true), th("Paid out", true)], eventRows, "dev-timeline")
        : el("p", { text: "No loan draws or construction payments are filed under " + view.label + " this year." }));
    var showLoan = construction.length && (!picked || picked.draws_assigned);
    var loans = !showLoan ? null : card("Construction loan", "As Quicken has it, from the first draw to now.", table(null, [th(""), th("Amount", true)], construction.map(function (l) {
      return [el("tr", null, el("td", { text: construction.length > 1 ? l.label + ": drawn so far" : "Drawn so far" }), num(l.draws_to_date)),
        l.above_draws !== undefined ? el("tr", null, el("td", { text: "Owed above the draws, such as interest added to the loan" }), num(l.above_draws)) : null,
        el("tr", { class: "total" }, el("td", { text: "Balance owed" }), num(-l.balance))];
    })));
    var trend = moneyBack && !view.draws ? card("Nothing spent yet", null, el("p", { text: "More came in than went out for " + view.label + " in " + state.year + ": " + amt(view.spending) + ". Pick the row in the table to see the lines." }))
      : trendCard("development", "Spending and loan draws through the year", y, { modes: ["run", "table"], goal: null, heights: true,
        series: [{ name: "Spent", color: X.colors.orange, values: C.flip(view.months) }, { name: "Paid by loan draws", color: X.colors.blue, values: view.drawMonths }],
        note: "The gap between the two lines is what your own money has covered so far. The graph shows spending as a height. Everywhere else spending is a minus." });
    function tile(open) { return open ? { type: "button", class: "tile", onclick: open } : { class: "tile still" }; }
    function tileTag(open) { return open ? "button" : "div"; }
    var openSpent = view.lines.length ? function () { openLines(view.label + ": development spending", view.lines, "category"); } : null;
    var openDetail = all.length && detailLinesOf(shown).length ? function () { openLines(view.label + ": " + (rule.detail_label || "Construction costs").toLowerCase(), detailLinesOf(shown), "category"); } : null;
    var tiles = el("div", { class: "tiles three" },
      el(tileTag(openSpent), tile(openSpent), el("span", { class: "tile-label" }, moneyBack ? "Money in, less money out" : "Spent"), el("span", { class: "tile-value", title: exact(view.spending), text: amt(view.spending) }), X.spark(view.months, monthsWithData(y), "Development spending by month")),
      el(tileTag(openDraws), tile(openDraws), el("span", { class: "tile-label" }, "Paid by loan draws"), el("span", { class: "tile-value", title: exact(view.draws), text: amt(view.draws) }), X.spark(view.drawMonths, monthsWithData(y), "Loan draws by month")),
      !all.length ? null : el(tileTag(openDetail), tile(openDetail), el("span", { class: "tile-label" }, rule.detail_label || "Construction costs"), el("span", { class: "tile-value", title: exact(view.detailTotal), text: amt(view.detailTotal) }),
        el("span", { class: "tile-foot" }, el("span", { class: "delta", text: plural(payCount, "payment", "payments") + ", listed below by date" }))));
    var holding = picked || !D.holding_costs ? null : el("p", { class: "note" }, "Holding costs, " + word("holding") + ", are " + amt(D.holding_costs) + " of this. They also count against savings. ",
      el("button", { type: "button", class: "linkbtn", onclick: function () { openMeasure("holding_costs"); } }, "See the lines"));
    return [headline(view.own > 0 ? view.label + ": money back so far" : picked ? picked.label + ": paid with your own money" : "Development paid with your own money", view.own, picked ? undefined : prevView("own_money_development"),
        "Development spending less construction loan draws. Development is counted as spending because Quicken does not carry the project as an asset.", null, null),
      el("div", { class: "bar picker" }, el("span", { class: "bar-label", text: "Project" }), picker),
      el("div", { class: "cols" }, el("div", null, tiles, card("Where it went: " + view.label, null, table("bars", [th("Phase"), th(""), th("Amount", true)], rows, "dev-phases"),
          el("p", { class: "note", text: "Pick a phase to see its parts, then a part to see its bank lines." }), holding)),
        el("div", null, trend, picked ? null : byProject)),
      loans ? el("div", { class: "cols wide-left" }, timeline, loans) : timeline];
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

  function tabGoals() {
    var year = state.year, data = DATA.years[year], defaults = defaultsFor(year), lastYear = String(parseInt(year, 10) - 1);
    function lastOf(key) { return defaults && Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : null; }
    var lines = DATA.goal_rules.lines.map(function (g) {
      var actual = data ? (g.source.kind === "view" ? data.views[g.source.key].total : data.measures[g.source.key].total) : null;
      return goalLine(g.key, g.label, actual, year);
    });
    var cats = {};
    if (data) data.spending.forEach(function (s) { cats[s.name] = s.total; });
    if (defaults) Object.keys(defaults).forEach(function (k) { if (k.indexOf("spend:") === 0 && !(k.slice(6) in cats)) cats[k.slice(6)] = data ? 0 : null; });
    // rows keep one order, largest first by last year's number, so a row never jumps while you type
    function size(l) { var v = lastOf(l.key); if (v === null) v = l.actual; return v === null || v === undefined ? 0 : Math.abs(v); }
    var budget = Object.keys(cats).map(function (name) { return goalLine("spend:" + name, name, cats[name], year); })
      .sort(function (a, b) { return size(b) - size(a) || a.label.localeCompare(b.label); });
    function changeTd(l) {
      var last = lastOf(l.key), g = l.goal.cents;
      if (last === null || g === null) return el("td", { class: "num" });
      var d = g - last, same = amt(Math.abs(d)) === amt(0);
      var text = same ? "Same" : l.pace.spend ? (d > 0 ? "Spend " + amt(d) + " less" : "Spend " + amt(-d) + " more") : (d > 0 ? "+" : "") + amt(d);
      return el("td", { class: "num" + (same ? " quiet" : ""), "data-v": d, title: "Goal less the " + lastYear + " number: " + C.money(d), text: text });
    }
    function perMonth(cents) { return cents === null ? el("td", { class: "num" }) : num(C.roundCents(cents / 12)); }
    function rowsOf(list) {
      return list.map(function (l) {
        var last = lastOf(l.key);
        return el("tr", null, el("td", null, l.label), data ? null : last === null ? el("td", { class: "num quiet", text: "none" }) : num(last), goalInput(l, year),
          data ? [num(l.actual), el("td", { class: "metercell" }, meter(l)),
            l.pace.projected === null ? el("td", { class: "num", text: "" }) : num(l.pace.projected), paceCell(l.pace)] : [changeTd(l), perMonth(l.goal.cents)]);
      });
    }
    function head(goalWord) {
      var ph = th("Pace"); ph.classList.add("signed");
      return data ? [th("Line"), th(goalWord + " for " + year, true, "goal"), th("Actual so far", true), th(""), th("Year-end at this pace", true), ph]
        : [th("Line"), th(lastYear + " so far", true, "last-year"), th(goalWord + " for " + year, true, "goal"), th("Change", true), th("Per month", true)];
    }
    // the category budgets, added up and set beside the one Personal spending goal
    var withBudget = budget.filter(function (l) { return l.goal.cents !== null; }), budgetSum = sum(withBudget.map(function (l) { return l.goal.cents; }));
    var personal = lines.filter(function (l) { return l.key === "personal"; })[0];
    var budgetRows = rowsOf(budget);
    if (withBudget.length) budgetRows.push(el("tr", { class: "total" }, el("td", { text: "All categories with a budget" }),
      data ? null : num(sum(withBudget.map(function (l) { return lastOf(l.key) || 0; }))), num(budgetSum),
      data ? [num(sum(withBudget.map(function (l) { return l.actual || 0; }))), el("td"), el("td"), el("td")] : [el("td"), perMonth(budgetSum)]));
    var gap = personal && personal.goal.cents !== null && withBudget.length ? budgetSum - personal.goal.cents : null, even = gap !== null && amt(Math.abs(gap)) === amt(0);
    var unbudgeted = budget.length - withBudget.length;
    var match = gap === null ? null : el("p", { class: "note" + (even ? "" : " flagnote"), text: (even ? "The category budgets add up to your Personal spending goal of " + amt(personal.goal.cents) + "."
      : "The category budgets add up to " + amt(budgetSum) + " and your Personal spending goal is " + amt(personal.goal.cents) + ". The categories come to " + amt(Math.abs(gap)) + (gap < 0 ? " more" : " less") + " spending than the goal.")
      + (unbudgeted ? " " + plural(unbudgeted, "category has", "categories have") + " no budget." : "") });
    var basis = defaults ? (data ? "Goals with no number typed start at the " + lastYear + " actual."
      : "Every line starts at what " + DATA.plan.based_on + " has come to through " + C.usDate(DATA.plan.based_through) + ". That year is not finished, so the starting numbers move until its last update. Type over any of them.")
      : "There is no " + lastYear + " data in the hub to start from, so every goal is blank until you type one.";
    var bar = el("div", { class: "bar" },
      el("button", { type: "button", onclick: function () {
        var before = JSON.stringify(store.goals); delete store.goals[year]; saveStore(); offerUndo({ label: defaults ? "Goals for " + year + " reset" : "Goals for " + year + " cleared", goals: before }, true); state.said = ""; state.goalMsg = null; render();
      } }, defaults ? "Reset " + year + " to the starting values" : "Clear all " + year + " goals"),
      el("button", { type: "button", onclick: exportGoals }, "Save a goals file"),
      el("label", { class: "btn" }, "Load a goals file", el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: importGoals })),
      el("span", { class: "said", text: state.said || "" }));
    return [el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: "Goals for " + year }), el("div", { class: "hl-row" }, el("span", { class: "delta", text: data ? "Bank lines through " + C.usDate(data.through) : "No " + year + " bank lines yet. Set the year's goals and budget here." }))),
        el("div", { class: "hl-side" }, el("p", { class: "explain", text: basis + " Spending is a minus, so a plain number typed on a spending line is saved as a minus." + (data ? " The bar shows how much of the goal is reached, and the dark mark on it is where the year says you should be by now." : "") }))),
      bar,
      el("div", { class: "cols even stack" }, card("Goals", null, table("tight goals", head("Goal"), rowsOf(lines), "goals")),
        card("Spending budget by category", null, table("tight goals", head("Budget"), budgetRows, "budget"), match))];
  }
  function exportGoals() {
    var blob = new Blob([JSON.stringify({ app: "Finance Hub", schema: store.schema, saved_at: new Date().toISOString(), goals: store.goals, notes: store.notes, choices: choices }, null, 1)], { type: "application/json" });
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
      e.target.value = "";
      if (incoming.unreadable || (!incoming.count && !incoming.notes.length && !nChoices)) { state.said = "That file has no goals, notes or choices the hub can read. Nothing was changed."; return render(); }
      var before = { goals: JSON.stringify(store.goals), notes: JSON.stringify(store.notes), choices: JSON.stringify(choices) };
      if (nChoices) { choices = C.mergeChoices(choices, theirChoices); saveChoices(); }
      if (!incoming.count && !incoming.notes.length) {
        offerUndo({ label: "Goals file loaded", choices: before.choices });
        state.said = "Loaded " + file.name + ": " + plural(nChoices, "choice", "choices") + " on recommendations. For the same item the newer choice was kept."; return render();
      }
      var merged = C.mergeStore(store, incoming), years = Object.keys(incoming.goals), added = merged.notes.length - store.notes.length;
      store.goals = merged.goals; store.notes = merged.notes; saveStore();
      offerUndo({ label: "Goals file loaded", goals: before.goals, notes: before.notes, choices: before.choices });
      state.said = "Loaded " + file.name + ": " + (years.length ? plural(incoming.count, "goal", "goals") + " for " + years.join(" and ") + " (other years kept)" : "no goals") + ", " + plural(added, "new note", "new notes") + "." + (incoming.note ? " " + incoming.note : "");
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
      var key = "fix:" + c.id, open = state.open[key], shut = c.level === "look" && !open && !state.open["more:" + c.id];
      var pill = el("span", { class: "pill " + (c.level === "stop" ? "bad" : c.level === "fix" ? "warn" : "plain"), text: names[c.level] });
      // things only worth a look start as one line each, so the ones that change a number stand out
      if (shut) return el("div", { class: "fix look shut click", role: "button", tabindex: "0", onclick: function () { state.open["more:" + c.id] = true; render(); },
        onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); state.open["more:" + c.id] = true; render(); } } }, el("h3", null, pill, checkTitle(c), more()));
      return el("div", { class: "fix " + (c.level === "fix" ? "fix-level" : c.level) + (open ? " wide" : "") },
        el("h3", null, pill, checkTitle(c), c.listed ? el("span", { class: "pill plain", text: "listed by Claude" + (c.since ? " " + C.usDate(c.since) : "") }) : null),
        c.detail ? el("p", { text: c.detail }) : null, el("p", { class: "do", text: "What to do: " + c.fix }),
        el("div", { class: "fix-links" },
          c.items && c.items.length ? el("button", { type: "button", class: "linkbtn", onclick: function () { state.open[key] = !open; render(); } }, open ? "Hide the " + (c.items.length === 1 ? "line" : "lines") : "Show the " + plural(c.items.length, "line", "lines")) : null,
          c.level === "look" ? el("button", { type: "button", class: "linkbtn", onclick: function () { state.open[key] = false; state.open["more:" + c.id] = false; render(); } }, "Close") : null),
        open ? itemTable(c.items, key) : null);
    });
    return [el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: "Things to fix" }),
          el("div", { class: "hl-row" }, el("span", { class: "hero", text: String(nFix) }), el("span", { class: "delta", text: "to fix" + (nLook ? ", and " + nLook + " to look at" : "") + ". Found each time the data is built." }))),
        el("div", { class: "hl-side" }, el("p", { class: "explain", text: "Stop means the numbers cannot be trusted until it is fixed. Fix means a number is affected. Look means worth a look, and opens when you pick it. Nothing here changes Quicken. Fixes go on a list for you to approve." }))),
      boxes.length ? el("div", { class: "fixlist" }, boxes) : card(null, null, el("p", { text: "Nothing to fix." }))];
  }
  function tabSave() {
    if (REC) return tabRecs();
    var y = yd();
    if (!y) return noData("Ways to save");
    var cards = y.ideas.map(function (i) {
      var body;
      if (i.items) {
        var groups = C.groupLines(i.items, function (t) { return t.c || "No category"; });
        body = table("tight", [th("Kind"), th("Lines", true), th(state.year + " so far", true)], groups.map(function (g) {
          return el("tr", { class: "click", onclick: function () { openLines(i.title + ": " + g.key, i.items.filter(function (t) { return (t.c || "No category") === g.key; }), "account"); } }, el("td", null, g.key, more()), cnt(g.count), num(g.total));
        }).concat([el("tr", { class: "total" }, el("td", { text: "Total" }), cnt(i.items.length), num(i.amount))]), "save:" + i.id);
      }
      else if (i.recurring) body = table("tight", [th("Payee"), th("Category"), th("Months", true), th("Typical charge", true), th(state.year + " so far", true)], i.recurring.map(function (r) {
        return el("tr", r.items ? { class: "click", onclick: function () { openLines(r.payee, r.items, "category"); } } : null, el("td", null, r.payee, r.items ? more() : null), el("td", { text: r.category }), cnt(r.months), num(r.typical), num(r.total));
      }), "save:" + i.id);
      else body = table("tight", [th("Category"), th(state.year + " so far", true)], (i.categories || []).map(function (c) {
        return el("tr", { class: "click", onclick: function () { state.open["spend:" + c.name] = true; go("spending"); } }, el("td", null, c.name, more()), num(c.total));
      }), "save:" + i.id);
      return card(null, null, el("div", { class: "bar" }, el("h3", { text: i.title }), el("span", { class: "spacer" }), el("span", { class: "card-figure", title: exact(i.amount), text: amt(i.amount) })), el("p", { class: "sub", text: i.detail }), body,
        i.items || (i.recurring && i.recurring[0] && i.recurring[0].items) ? el("p", { class: "note", text: "Pick a row to see its lines." }) : null,
        i.recurring && i.count > i.recurring.length ? el("p", { class: "note", text: "The " + i.recurring.length + " largest of " + i.count + " are listed. The number at the top right counts all of them." }) : null);
    });
    return [el("p", { class: "banner", text: "These numbers were built before recommendations existed. The Recommendations tab fills in after the next refresh of the numbers." }),
      el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: "Ways to save, " + state.year })), el("div", { class: "hl-side" }, el("p", { class: "explain", text: "Lists built from your own lines. They are prompts to look, not advice. Click a column name to sort." }))),
      cards.length ? el("div", { class: "cols even" }, el("div", null, cards.filter(function (c, i) { return i % 2 === 0; })), el("div", null, cards.filter(function (c, i) { return i % 2 === 1; }))) : card(null, null, el("p", { text: "Nothing found." }))];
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
  function recCard(it, st, kids, rank, alone) {
    var N = REC.rules.names, T = REC.rules.text, P = T.page, s = st[it.id], open = s.state === "open" || s.state === "parts";
    var hasParts = (it.parts || []).length > 0;
    var parts = hasParts ? table("tight", [th(P.charge), th(it.parts.some(function (p) { return p.steady === false; }) ? P.a_year_mixed : P.a_year, true), th("")], it.parts.map(function (p) {
      var ps = st[p.id], c = choices[p.id];
      return el("tr", { class: ps.state === "open" ? null : "quiet", "data-part": p.id }, el("td", null, p.l, ps.state !== "open" ? el("span", { class: "pill plain", text: N[ps.state] }) : null,
        ps.again ? el("div", { class: "note", text: fill(p.resumed ? T.charging_again : T.price_rose, { state: N[ps.again.state], on: C.usDate(ps.again.on) }) }) : null,
        ps.back ? el("div", { class: "note", text: fill(T.back, { then: amt(ps.back.then), now: amt(ps.back.now) }) }) : null,
        savedLines("note", p.follow, c, ps)), num(p.amount), el("td", null, recButtons(p, "year", ps.state)));
    }), "rec-parts") : null;
    var c = choices[it.id], attrs = opener(function () { openRec(it, alone); });
    attrs.class = "rec-main click"; attrs.title = P.see_math;
    var showNext = !it.heading || alone, foot = !((it.heading && !alone) || hasParts);
    return el("div", { class: "rec" + (it.heading ? " rec-heading" : "") + (open ? "" : " rec-quiet") + (foot ? " has-foot" : ""), "data-rec": it.id },
      el("div", attrs,
        it.heading ? null : el("span", { class: "rec-rank" + (rank ? "" : " none"), text: rank ? String(rank) : "" }),
        el("div", { class: "rec-text" }, el("h4", null, it.do, more()), el("p", { text: it.why }),
          showNext ? el("p", { class: "rec-next" }, el("b", { text: "Next step: " }), alone && it.alone ? it.alone.next : it.next) : null,
          s.again ? el("p", { class: "note", text: fill(T.handled_before, { state: N[s.again.state], on: C.usDate(s.again.on) }) + (s.again.worth ? " " + fill(T.posted_since, { worth: amt(s.again.worth) }) : "") + (it.left ? " " + fill(T.asked_before, { n: it.left, s: it.left === 1 ? "" : "s", state: N[s.again.state], on: C.usDate(s.again.on) }) : "") }) : null,
          s.back ? el("p", { class: "note", text: fill(T.back, { then: amt(s.back.then), now: amt(s.back.now) }) }) : null,
          it.needs && !it.ranked && !it.heading ? el("p", { class: "note" }, el("b", { text: N.needs + ": " }), it.needs) : null,
          savedLines("rec-follow", it.follow, c, s),
          s.state === "doing" && c ? el("p", { class: "note", text: markedText(c) }) : null),
        el("div", { class: "rec-side" }, recAmount(it), recPills(it))),
      parts,
      foot ? el("div", { class: "rec-foot" }, recButtons(it, it.kind, s.state)) : null,
      kids && kids.length ? el("div", { class: "rec-kids" }, kids) : null);
  }
  function topRecs() {
    if (!REC) return null;
    var V = recView(), plain = {}, N = REC.rules.names, P = REC.rules.text.page;
    Object.keys(V.state).forEach(function (k) { plain[k] = V.state[k].state; });
    var top = C.recTop(V.items, plain, REC.rules.top.count);
    return card(null, null, el("div", { class: "bar" }, el("h3", { text: N.top }), el("span", { class: "spacer" }), el("button", { type: "button", onclick: function () { state.recView = "recs"; go("save"); } }, N.see_all)),
      top.length ? el("div", { class: "top3" }, top.map(function (it, i) {
        return el("button", { type: "button", class: "top3-item", "data-rec": it.id, onclick: function () { state.recView = "recs"; go("save"); openRec(it); } },
          el("span", { class: "rec-rank", text: String(i + 1) }), el("span", { class: "top3-text", text: it.do }),
          el("span", { class: "top3-amount", title: exact(it.amount) }, (it.up_to ? "up to " : "") + amt(it.amount), el("small", { text: " " + kindText(it) })),
          labelPill(it));
      })) : el("p", { text: P.nothing_open }),
      el("p", { class: "note", text: P.top_note }));
  }
  /** The switch at the top of the tab: the recommendations, or one of the two lists behind them (rules/recurring.json). */
  function recSwitch() {
    var O = DATA.outline;
    if (!O || !O.years[state.year]) return null;
    return el("div", { class: "bar rec-switch" }, toggle([["recs", REC.rules.names.tab], ["recurring", O.rules.names.recurring], ["big", fill(O.rules.names.big, { year: state.year })]],
      state.recView || "recs", function (v) { state.recView = v; state.drill = null; render(); }));
  }
  /** The accounts whose lines are not used, said the same way on all three views of the tab. */
  function leftOut(list) {
    return (list || []).map(function (o) { return el("p", { class: "note flagnote", text: fill(REC.rules.text.left_out, { lines: o.lines, s: o.lines === 1 ? "" : "s", account: o.account, why: o.why }) }); });
  }
  function rowLines(row) { return row.ix.map(function (i) { return DATA.tx[i]; }); }
  /** Recurring expenses: one row per bill, in groups that open. Every amount is the sum of the lines the row opens. */
  function tabRecurring() {
    var O = DATA.outline, T = O.rules.text, L = T.cols, R = O.years[state.year].recurring, rows = [], byId = {};
    REC.items.forEach(function (it) { byId[it.id] = it; });
    // a click on a column name sorts the bills inside each group, and the groups by their totals
    var chosen = state.sort.recurring, by = {}, pick;
    by[L.what] = function (r) { return r.l; }; by[L.how] = function (r) { return O.rules.how[r.how]; }; by[L.each] = function (r) { return r.high; };
    by[L.last] = function (r) { return r.last; }; by.paid = function (r) { return r.paid; };
    pick = chosen && by[chosen.name];
    function usual(r) {
      var text = r.low === r.high ? amt(r.low) : fill(T.range, { low: amt(r.low), high: amt(r.high) });
      if (r.odd) text = fill(T.odd, { amount: text, n: r.odd });
      return r.by_month ? fill(T.by_month, { amount: text }) : text;
    }
    R.groups.forEach(function (g) {
      var key = "recurring:" + g.key, open = state.open[key] === undefined ? g.open : state.open[key];
      var attrs = opener(function () { state.open[key] = !open; render(); });
      attrs.class = "click" + (open ? " opened" : ""); attrs["data-group"] = g.key; attrs["aria-expanded"] = open ? "true" : "false";
      rows.push(el("tr", attrs, el("td", { "data-s": g.label }, caret(open), g.label, el("span", { class: "sub-count", text: plural(g.rows.length, "bill", "bills") })), el("td"), el("td"), el("td"), num(g.paid)));
      if (open) (pick ? C.sortBy(g.rows, function (r) { var v = pick(r); return { n: typeof v === "number" ? v : null, s: String(v) }; }, chosen.mode) : g.rows).forEach(function (r) {
        var line = opener(function () { openLines(r.l, rowLines(r), "category"); }), linked = byId[r.rec];
        line.class = "click child" + (r.stopped || r.how === "once" ? " quiet" : ""); line["data-row"] = r.id;
        rows.push(el("tr", line, el("td", { "data-s": r.l }, r.l, more(),
            linked ? el("button", { type: "button", class: "linkish", title: linked.do, onclick: function (e) { e.stopPropagation(); state.recView = "recs"; openRec(linked); }, onkeydown: function (e) { e.stopPropagation(); } }, T.linked) : null),
          el("td", { text: O.rules.how[r.how] }),
          el("td", { class: "num", "data-v": r.high, title: r.low === r.high ? exact(r.low) : exact(r.low) + " to " + exact(r.high), text: usual(r) }),
          el("td", { class: "date", "data-s": r.last }, r.stopped ? el("span", { class: "pill plain", text: fill(T.stopped, { date: C.usDate(r.last) }) }) : C.usDate(r.last)), num(r.paid)));
      });
    });
    rows.push(el("tr", { class: "total" }, el("td", { colspan: "4", text: O.rules.names.recurring }), num(R.paid)));
    return [headline(O.rules.names.recurring, R.paid, undefined, fill(T.recurring_note, { date: C.usDate(O.through) }), null, [el("p", { class: "note", text: T.recurring_left_out }), leftOut(O.left_out)]),
      card(null, null, table("tight outline", [th(L.what), th(L.how), th(L.each, true), th(L.last), th(fill(L.paid, { year: state.year }), true, "paid")], rows, "recurring"))];
  }
  /** The year's big purchases, largest first. */
  function tabBig() {
    var O = DATA.outline, T = O.rules.text, L = T.cols, B = O.years[state.year].big, name = fill(O.rules.names.big, { year: state.year });
    var all = !!state.open.big, list = all ? B.items : B.items.slice(0, O.rules.show), floor = { floor: amt(O.rules.floor) };
    var rows = list.map(function (b) {
      var line = opener(function () { openLines(b.l, rowLines(b), "category"); });
      line.class = "click"; line["data-big"] = b.d + "|" + b.l;
      return el("tr", line, dateTd(b.d), el("td", { "data-s": b.l }, b.l, more(), b.note ? el("div", { class: "note", text: b.note }) : null,
          b.back ? el("div", { class: "note", text: fill(T.came_back, { date: C.usDate(b.back) }) }) : null,
          b.came_in ? el("div", { class: "note", text: fill(T.came_in, { date: C.usDate(b.came_in) }) }) : null),
        el("td", { text: b.cat || "No category" }), el("td", { text: b["for"] }), num(b.v));
    });
    var hero = el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: name }), el("div", { class: "hl-row" }, el("span", { class: "hero", title: exact(B.total), text: amt(B.total) }))),
      el("div", { class: "hl-side" }, el("p", { class: "explain", text: fill(T.big_note, { floor: floor.floor, n: B.items.length, s: B.items.length === 1 ? "" : "s", total: amt(B.total), date: C.usDate(O.through) }) + (B.back ? " " + fill(T.big_back, { back: amt(B.back) }) : "") }),
        el("p", { class: "note", text: T.big_left_out }), leftOut(O.left_out)));
    return [hero, card(null, null, rows.length ? table("tight", [th(L.date), th(L.bought), th(L.cat), th(L["for"]), th(L.amount, true)], rows, "big") : el("p", { text: fill(T.big_none, floor) }),
      B.items.length > O.rules.show ? el("div", { class: "bar more-bar" }, el("button", { type: "button", "data-more": "big", onclick: function () { state.open.big = !all; render(); } }, fill(all ? T.show_fewer : T.show_all, { n: all ? O.rules.show : B.items.length }))) : null)];
  }
  function tabRecs() {
    var sw = recSwitch();
    if (sw && state.recView === "recurring") return [sw, tabRecurring()];
    if (sw && state.recView === "big") return [sw, tabBig()];
    return [sw, recList()];
  }
  function recList() {
    var N = REC.rules.names, T = REC.rules.text, P = T.page, V = recView(), st = V.state, items = V.items;
    var byId = {}; items.forEach(function (it) { byId[it.id] = it; });
    function is(it, name) { return st[it.id].state === name; }
    function folded(it) { return items.filter(function (x) { return x.under === it.id; }); }
    function causes(it) { return items.filter(function (x) { return x.group === it.group && !x.heading && !x.under && is(x, "open") && x.kind !== "once"; }); }
    var n = 0;
    function cardFor(it, numbered) {
      var rank = numbered && !it.heading ? (n += 1) : null, under = it.heading ? causes(it) : [];
      var kids = under.map(function (x) { return recCard(x, st, null, x.ranked && x.score && !x.stale ? (n += 1) : null); });
      folded(it).forEach(function (x) { kids.push(el("p", { class: "note click", "data-under": x.id, onclick: function () { openRec(x); } }, fill(T.covers, { title: x.do }), more())); });
      return recCard(it, st, kids, rank, it.heading && !under.length);
    }
    var headed = {}; items.forEach(function (it) { if (it.heading && is(it, "open")) headed[it.group] = true; });
    var openYear = items.filter(function (it) { return is(it, "open") && it.kind !== "once" && !it.under && !(it.group && headed[it.group] && !it.heading); });
    var ranked = openYear.filter(function (it) { return (it.heading && causes(it).length) || (it.ranked && it.score && !it.stale); });
    var unranked = openYear.filter(function (it) { return ranked.indexOf(it) === -1; });
    var once = items.filter(function (it) { return is(it, "open") && it.kind === "once" && !it.under; });
    // every open recommendation counts once, wherever it is shown: a heading with causes under it is a result, not a recommendation
    var count = items.filter(function (it) { return is(it, "open") && !it.under && !(it.heading && causes(it).length); }).length;
    var needs = items.filter(function (it) { return is(it, "open") && it.needs; });
    // what he set aside stays quiet here too
    var ch = REC.changes, told = (ch.list || []).filter(function (c) { return (st[c.id] || choices[c.id] || {}).state !== "no"; });
    var changed = card(N.changed, ch.first ? T.first_list : fill(T.since, { date: C.usDate(ch.since) }),
      ch.first ? null : told.length ? el("ul", { class: "plain changes" }, told.map(function (c) {
        return el("li", { class: byId[c.id] ? "click" : null, onclick: byId[c.id] ? function () { openRec(byId[c.id]); } : null },
          el("span", { class: "pill " + (c.what === "solved" ? "good" : c.what === "new" || c.what === "bigger" ? "warn" : "plain"), text: N.changes[c.what] }), el("span", { text: " " + c.text }));
      })) : el("p", { text: T.none_since }), !ch.first && told.length && choiceCount() ? el("p", { class: "note", text: P.changed_note }) : null);
    function foldCard(key, label, count, body) {
      var isOpen = !!state.open[key];
      return card(null, null, el("button", { type: "button", class: "fold", "data-fold": key, onclick: function () { state.open[key] = !isOpen; render(); } }, caret(isOpen), label + " (" + count + ")"), isOpen ? body() : null);
    }
    function fold(name, label) {
      var list = items.filter(function (it) { return is(it, name); });
      var partsHere = []; items.forEach(function (it) { (it.parts || []).forEach(function (p) { if (st[p.id].state === name) partsHere.push(p); }); });
      var past = Object.keys(REC.past || {}).filter(function (id) { return choices[id] && choices[id].state === name; });
      if (!list.length && !past.length && !partsHere.length) return null;
      return foldCard("recfold:" + name, label, list.length + past.length + partsHere.length, function () {
        return [list.map(function (it) { return recCard(it, st, null, null, it.heading); }),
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
      el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: N.tab }), el("div", { class: "hero", text: String(count) }), el("p", { class: "explain", text: fill(P.hero, { date: C.usDate(REC.through) }) })),
        el("div", { class: "hl-side" }, el("p", { class: "explain", text: P.intro }),
          el("p", { class: "note", text: REC.review.status }),
          leftOut(REC.left_out))),
      card(N.open_list, null, ranked.length ? ranked.map(function (it) { return cardFor(it, true); }) : el("p", { text: P.nothing_ranked }),
        unranked.length ? [el("h4", { class: "rec-sub", text: N.unranked }), unranked.map(function (it) { return cardFor(it, false); })] : null),
      once.length ? card(N.once, P.once_note, once.map(function (it) { return recCard(it, st, null, null); })) : null,
      needs.length ? card(N.needs, P.needs_note, el("ul", { class: "plain" }, needs.map(function (it) {
        return el("li", opener(function () { openRec(it); }), el("b", { text: capital(it.about || REC.rules.finders[it.finder]) + ": " }), el("span", { text: it.needs }));
      }))) : null,
      changed,
      fold("doing", N.doing), fold("done", N.done), fold("no", N.no),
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
      ["Amounts are shown", RULE === "whole_dollars" ? "Rounded to the nearest dollar. Point at any amount to see the cents." : "To the cent"],
      ["Goals are kept", "In this browser on this computer, and in any goals file you save"],
      REC ? [REC.rules.names.tab, REC.review.status + " Built from bank lines through " + C.usDate(REC.through) + "."] : null,
      REC ? ["Choices on recommendations", plural(choiceCount(), "choice", "choices") + " kept in this browser, and in any goals file you save"] : null,
      ["Numbers come from", START.where()]];
    if (!START.local) facts.push(["Last looked for newer", (!checked ? "Not yet" : (checked.toDateString() === new Date().toDateString() ? "Today" : checked.toLocaleDateString()) + " at " + clock(checked)) + ". Looks again every few minutes."]);
    var source = START.local ? null : el("div", { class: "bar", style: "margin-top:10px" },
      el("button", { type: "button", onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; b.textContent = "Looking...";
        START.checkNow(function (what, why) { state.said = what === "newer" ? "Newer numbers found." : what === "same" ? "These are the newest numbers." : what === "busy" ? "Already looking." : what === "nokey" ? "The access key is no longer in this browser. Reload the page to paste it again." : why || "Could not look just now."; render(); });
      } }, "Look for newer numbers now"),
      state.forget ? [el("span", { class: "said", text: "Remove the key? The page will ask for it again." }),
          el("button", { type: "button", onclick: function () { START.forget(); } }, "Yes, remove it"), el("button", { type: "button", onclick: function () { state.forget = false; render(); } }, "Keep it")]
        : el("button", { type: "button", onclick: function () { state.forget = true; render(); } }, "Remove the access key from this browser"),
      state.forget ? null : el("span", { class: "said", role: "status", text: state.said || "" }));
    var notes = el("textarea", { class: "notes", placeholder: "Something wrong, missing or worth changing. Claude reads these when you send a goals file.", "aria-label": "Note for Claude" });
    var noteList = store.notes.length ? el("ul", { class: "plain" }, store.notes.map(function (n, i) {
      return el("li", null, el("span", { class: "when", text: n.at.slice(0, 10) + (n.tab ? " · " + n.tab : "") }), el("span", { text: n.text }), el("button", { type: "button", onclick: function () {
        var before = JSON.stringify(store.notes); store.notes.splice(i, 1); saveStore(); offerUndo({ label: "Note removed", notes: before }); render();
      } }, "Remove"));
    })) : el("p", { class: "note", text: "No notes yet." });
    return [el("div", { class: "headline" }, el("div", { class: "hl-main" }, el("h2", { text: "Status" }), el("div", { class: "hl-row" }, el("span", { class: "delta", text: "What is loaded and whether it matches the bank" })))),
      el("div", { class: "cols even" },
        el("div", null, card("What is loaded", null, table(null, [th(""), th("")], facts.filter(Boolean).map(function (f) { return el("tr", null, el("td", { text: f[0] }), el("td", { text: f[1] })); })), source),
          card("Notes for Claude", "Notes stay in this browser. A goals file holds them too, so save one and attach it in the Finance Hub thread for Claude to read them.", notes,
            el("div", { class: "bar", style: "margin-top:8px" },
              el("button", { type: "button", onclick: function () {
                if (!notes.value.trim()) return;
                store.notes.push({ text: notes.value.trim(), at: new Date().toISOString(), tab: "" }); saveStore(); render();
              } }, "Add note"),
              el("button", { type: "button", onclick: exportGoals }, "Save a goals file")), noteList)),
        card("Quicken against the bank pull", "Each balance in Quicken beside the bank's balance in the latest monthly pull" + (m.pull_as_of ? " (" + C.usDate(m.pull_as_of) + ")" : "") + ", to the cent." + (bank.moved ? " An account that matched that pull and has had lines added since shows what they come to. No bank balance has confirmed those lines yet. Things to fix lists them." : ""),
          table(null, [th("Account"), th("Quicken", true), th("Bank pull", true), th(""), bank.moved ? th("Added since it matched", true) : null], acc, "status")))];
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
    var tabs = el("nav", { class: "tabs" }, TABS.map(function (t, i) {
      return [i === 10 ? el("span", { class: "gap" }) : null, el("button", { type: "button", class: state.tab === t[0] ? "on" : null, onclick: function () { go(t[0]); } }, t[1],
        t[0] === "fix" && fixCount ? el("span", { class: "pill warn count", text: String(fixCount) }) : null)];
    }));
    var fn = { overview: tabOverview, total: tabTotal, savings: tabSavings, spending: tabSpending, investment: tabInvestment, rental: tabRental, development: tabDevelopment,
      goals: tabGoals, fix: tabFix, save: tabSave, how: tabHow, status: tabStatus }[state.tab];
    var scrollTop = (document.querySelector(".main") || {}).scrollTop || 0;
    var main = el("main", { class: "main" }, el("div", { class: "page" }, fn()));
    var undo = state.undo ? el("div", { class: "undo" }, el("span", { text: state.undo.label + "." }), el("button", { type: "button", onclick: function () {
      if (state.undo.goals !== undefined) store.goals = JSON.parse(state.undo.goals);
      if (state.undo.notes !== undefined) store.notes = JSON.parse(state.undo.notes);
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
