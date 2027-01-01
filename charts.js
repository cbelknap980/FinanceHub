/* Finance Hub: charts. Draws numbers the builder made. The only arithmetic here turns cents into pixels. */
(function () {
  "use strict";
  var C = window.HubCore;
  var NS = "http://www.w3.org/2000/svg";
  var INK = "#1a2330", MUTED = "#5f6b7a", GRID = "#e7e9ed", AXIS = "#c2c7ce", SURFACE = "#ffffff", WASH = "#eef2f7";
  var COLORS = { blue: "#257de0", orange: "#f47230", aqua: "#00b894", gray: "#b9c0ca" };
  var tipEl = null;

  function s(tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]); });
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }

  // ---------------------------------------------------------------- tooltip (one for the whole page)
  function tip() {
    if (!tipEl || !tipEl.isConnected) { tipEl = h("div", "tip"); tipEl.setAttribute("role", "status"); tipEl.hidden = true; document.body.appendChild(tipEl); }
    return tipEl;
  }
  /** rows: [{name, value, color, kind: "bar" | "line" | "ref" | "total"}]. Names and values go in as text, never as markup. */
  function showTip(title, rows, x, y) {
    var t = tip();
    t.replaceChildren(h("div", "tip-title", title));
    rows.forEach(function (r) {
      var row = h("div", "tip-row" + (r.kind === "total" ? " total" : ""));
      var key = h("span", "tip-key " + (r.kind === "bar" || !r.kind ? "sq" : r.kind));
      if (r.color) key.style.background = r.color;
      row.appendChild(key); row.appendChild(h("span", "tip-name", r.name)); row.appendChild(h("span", "tip-value", r.value));
      t.appendChild(row);
    });
    t.hidden = false;
    var w = t.offsetWidth, ht = t.offsetHeight, vw = document.documentElement.clientWidth;
    var left = x + 14 + w > vw - 8 ? x - 14 - w : x + 14;
    t.style.left = Math.max(8, left) + "px";
    t.style.top = Math.max(8, y - ht / 2) + "px";
  }
  function hideTip() { if (tipEl) tipEl.hidden = true; }

  // ---------------------------------------------------------------- shapes
  /** A bar from the zero line (y0) to its data end (y1): rounded at the data end, square at the zero line. */
  function barPath(x, w, y0, y1, round) {
    var r = round ? Math.min(4, w / 2, Math.abs(y1 - y0)) : 0, d = y1 < y0 ? 1 : -1;   // d = 1 when the bar goes up
    return "M" + x + "," + y0 + "L" + x + "," + (y1 + d * r) + "Q" + x + "," + y1 + " " + (x + r) + "," + y1 + "L" + (x + w - r) + "," + y1 +
      "Q" + (x + w) + "," + y1 + " " + (x + w) + "," + (y1 + d * r) + "L" + (x + w) + "," + y0 + "Z";
  }
  /** Names the series. On a graph of several lines it also gives where each line stands now, so no label has to sit on the lines. */
  function legend(o) {
    var box = h("div", "legend"), upto = o.upto === undefined ? o.labels.length : o.upto;
    o.series.forEach(function (sr) {
      var item = h("span", "legend-item"), key = h("span", "legend-key " + (o.kind === "lines" ? "line" : "sq"));
      key.style.background = sr.color; item.appendChild(key); item.appendChild(document.createTextNode(sr.name));
      if (o.kind === "lines" && o.series.length > 1 && upto > 0) item.appendChild(h("strong", "legend-value", o.fmt(sr.values[upto - 1] || 0)));
      box.appendChild(item);
    });
    if (o.ref) {
      var it = h("span", "legend-item"); it.appendChild(h("span", "legend-key ref")); it.appendChild(document.createTextNode(o.ref.label));
      it.appendChild(h("strong", "legend-value", o.ref.values ? o.fmt(o.ref.values[o.ref.values.length - 1]) + " by year end" : o.fmt(o.ref.value)));
      box.appendChild(it);
    }
    return box;
  }

  /**
   * A chart of one value per month.
   *   kind     "columns" (one bar per month, several series stack) or "lines" (one line per series)
   *   labels   the month names
   *   series   [{name, color, values}] in whole cents
   *   upto     how many months have data; later months are left empty
   *   ref      {label, value} for a level line or {label, values} for a line that moves; drawn dashed
   *   fmt      cents to the text shown in tooltips and labels
   *   title    what the chart shows, read by screen readers
   */
  function chart(opts) {
    var node = h("div", "chart");
    var holder = h("div", "chart-plot");
    if (opts.series.length > 1 || opts.ref) node.appendChild(legend(opts));
    node.appendChild(holder);
    node.draw = function (wide) { var w = wide || holder.clientWidth; if (w > 0) draw(holder, opts, w); };
    return node;
  }

  function draw(holder, o, W) {
    var n = o.labels.length, upto = o.upto === undefined ? n : Math.min(n, o.upto), H = o.height || 220, fmt = o.fmt;
    var stacked = o.kind === "columns";
    // ---- the range the axis must cover
    var lo = 0, hi = 0, i, k;
    var stacks = [];                                         // per month: [{series, from, to}]
    for (i = 0; i < upto; i++) {
      var up = 0, down = 0, segs = [];
      for (k = 0; k < o.series.length; k++) {
        var v = o.series[k].values[i] || 0;
        if (stacked) { if (v >= 0) { segs.push({ k: k, from: up, to: up + v }); up += v; } else { segs.push({ k: k, from: down, to: down + v }); down += v; } hi = Math.max(hi, up); lo = Math.min(lo, down); }
        else { hi = Math.max(hi, v); lo = Math.min(lo, v); }
      }
      stacks.push(segs);
    }
    var refAt = function (j) { return !o.ref ? null : o.ref.values ? o.ref.values[j] : o.ref.value; };
    if (o.ref) for (i = 0; i < n; i++) { var rv = refAt(i); if (rv !== null && rv !== undefined) { hi = Math.max(hi, rv); lo = Math.min(lo, rv); } }
    var ticks = C.niceTicks(lo, hi, H < 170 ? 3 : 4), tMin = ticks[0], tMax = ticks[ticks.length - 1];
    var tickText = C.axisLabels(ticks);
    var left = Math.max.apply(null, tickText.map(function (t) { return t.length; })) * 6.6 + 12, right = 14, top = 16, bottom = 24;
    var pw = W - left - right, ph = H - top - bottom, band = pw / n;
    var y = function (v) { return top + ph * (tMax - v) / (tMax - tMin); };
    var cx = function (j) { return left + band * (j + 0.5); };

    var root = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": o.title, tabindex: "0", class: "chart-svg" });
    var wash = s("rect", { x: 0, y: top, width: band, height: ph, fill: WASH, visibility: "hidden" });
    if (stacked) root.appendChild(wash);
    ticks.forEach(function (t, ti) {
      root.appendChild(s("line", { x1: left, x2: W - right, y1: y(t), y2: y(t), stroke: t === 0 ? AXIS : GRID, "stroke-width": 1, "shape-rendering": "crispEdges" }));
      root.appendChild(s("text", { x: left - 8, y: y(t) + 4, "text-anchor": "end", class: "tick" }, tickText[ti]));
    });
    var every = band < 30 ? 2 : 1;
    o.labels.forEach(function (lab, j) { if (j % every === 0) root.appendChild(s("text", { x: cx(j), y: H - 7, "text-anchor": "middle", class: "tick" + (j >= upto ? " faint" : "") }, lab)); });

    var labelsToDraw = [];                                   // {x, y, text, anchor}
    if (stacked) {
      var bw = Math.min(24, Math.max(6, band * 0.62));
      var ends = [];
      stacks.forEach(function (segs, j) {
        var lastUp = -1, lastDown = -1;
        segs.forEach(function (g, gi) { if (g.to > g.from) lastUp = gi; if (g.to < g.from) lastDown = gi; });
        segs.forEach(function (g, gi) {
          if (g.to === g.from) return;
          var y0 = y(g.from), y1 = y(g.to), goingUp = g.to > g.from, sr = o.series[g.k];
          root.appendChild(s("path", { d: barPath(cx(j) - bw / 2, bw, y0, y1, gi === (goingUp ? lastUp : lastDown)), fill: sr.signed && !goingUp ? COLORS.orange : sr.color }));
          if (g.from !== 0 && Math.abs(y1 - y0) > 4) root.appendChild(s("rect", { x: cx(j) - bw / 2, y: y0 - 1, width: bw, height: 2, fill: SURFACE }));   // the gap between stacked parts
        });
        var upTo = segs.reduce(function (a, g) { return Math.max(a, g.to); }, 0), downTo = segs.reduce(function (a, g) { return Math.min(a, g.to); }, 0);
        ends.push({ j: j, total: upTo + downTo, yTop: y(upTo), yBottom: y(downTo) });
      });
      // label the newest month and the largest one; the axis and the tooltip carry the rest
      var pick = {}, biggest = null;
      ends.forEach(function (e) { if (e.total !== 0 && (biggest === null || Math.abs(e.total) > Math.abs(biggest.total))) biggest = e; });
      if (biggest) pick[biggest.j] = biggest;
      for (i = ends.length - 1; i >= 0; i--) if (ends[i].total !== 0) { pick[ends[i].j] = ends[i]; break; }
      Object.keys(pick).forEach(function (j) { var e = pick[j]; labelsToDraw.push({ x: cx(e.j), y: e.total >= 0 || e.yBottom + 13 > H - 21 ? e.yTop - 5 : e.yBottom + 13, text: fmt(e.total), anchor: "middle" }); });      // under a bar that goes down, unless that would sit on the month's name: then above it
    } else {
      o.series.forEach(function (sr, si) {
        var pts = [];
        for (i = 0; i < upto; i++) pts.push([cx(i), y(sr.values[i] || 0)]);
        if (!pts.length) return;
        var line = pts.map(function (p, pi) { return (pi ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1); }).join("");
        if (o.series.length === 1) root.appendChild(s("path", { d: line + "L" + pts[pts.length - 1][0].toFixed(1) + "," + y(0) + "L" + pts[0][0].toFixed(1) + "," + y(0) + "Z", fill: sr.color, opacity: 0.1 }));
        root.appendChild(s("path", { d: line, fill: "none", stroke: sr.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        var end = pts[pts.length - 1];
        root.appendChild(s("circle", { cx: end[0], cy: end[1], r: 4.5, fill: sr.color, stroke: SURFACE, "stroke-width": 2 }));
        // one line is labelled at its end; with several lines the legend gives each one's latest number instead
        if (o.series.length === 1) labelsToDraw.push({ x: Math.min(end[0] + 10, W - 4), y: end[1] - 10, text: fmt(sr.values[upto - 1] || 0), anchor: "end" });
      });
    }

    if (o.ref) {
      var rp = [];
      for (i = 0; i < n; i++) { var r0 = refAt(i); if (r0 !== null && r0 !== undefined) rp.push([o.ref.values ? cx(i) : (i === 0 ? left : i === n - 1 ? W - right : cx(i)), y(r0), r0]); }
      if (rp.length) {
        root.appendChild(s("path", { d: rp.map(function (p, pi) { return (pi ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(""), fill: "none", stroke: MUTED, "stroke-width": 1.5, "stroke-dasharray": "6 4" }));
      }
    }
    labelsToDraw.forEach(function (l) { root.appendChild(s("text", { x: l.x, y: Math.max(11, l.y), "text-anchor": l.anchor, class: "datalabel" }, l.text)); });

    // ---- hover and keyboard: the pointer only has to be over a month, never on a mark
    var cross = s("line", { y1: top, y2: top + ph, stroke: AXIS, "stroke-width": 1, visibility: "hidden", "shape-rendering": "crispEdges" });
    var dots = o.series.map(function (sr) { return s("circle", { r: 4.5, fill: sr.color, stroke: SURFACE, "stroke-width": 2, visibility: "hidden" }); });
    if (!stacked) { root.appendChild(cross); dots.forEach(function (d) { root.appendChild(d); }); }
    var at = -1;
    function point(j) {
      if (upto === 0) return;
      j = Math.max(0, Math.min(upto - 1, j)); at = j;
      if (stacked) { wash.setAttribute("x", left + band * j); wash.setAttribute("visibility", "visible"); }
      else {
        cross.setAttribute("x1", cx(j)); cross.setAttribute("x2", cx(j)); cross.setAttribute("visibility", "visible");
        dots.forEach(function (d, di) { d.setAttribute("cx", cx(j)); d.setAttribute("cy", y(o.series[di].values[j] || 0)); d.setAttribute("visibility", "visible"); });
      }
      var rows = o.series.map(function (sr) { var v = sr.values[j] || 0; return { name: sr.name, value: fmt(v), color: stacked && sr.signed && v < 0 ? COLORS.orange : sr.color, kind: stacked ? "bar" : "line" }; });
      if (stacked && o.series.length > 1) rows.push({ name: "Together", value: fmt(o.series.reduce(function (a, sr) { return a + (sr.values[j] || 0); }, 0)), kind: "total" });
      var rj = refAt(j);
      if (rj !== null && rj !== undefined) rows.push({ name: o.ref.label, value: fmt(rj), kind: "ref" });
      var box = root.getBoundingClientRect();
      showTip(o.titles ? o.titles[j] : o.labels[j] + (o.period ? " " + o.period : "") + (o.partial && j === upto - 1 ? " " + o.partial : ""), rows, box.left + cx(j) + (stacked ? Math.min(12, band / 2) : 0), box.top + top + ph * 0.35);
    }
    function leave() { at = -1; wash.setAttribute("visibility", "hidden"); cross.setAttribute("visibility", "hidden"); dots.forEach(function (d) { d.setAttribute("visibility", "hidden"); }); hideTip(); }
    root.addEventListener("pointermove", function (e) {
      var box = root.getBoundingClientRect(), px = e.clientX - box.left, py = e.clientY - box.top;
      if (px < left || px > W - right || py < top - 6 || py > top + ph + 6) return leave();
      var j = Math.floor((px - left) / band);
      if (j >= upto) return leave();
      if (j !== at) point(j);
    });
    root.addEventListener("pointerleave", leave);
    if (o.open) {                                            // a click on a month opens what is behind it
      root.classList.add("opens");
      root.addEventListener("click", function (e) {
        var box = root.getBoundingClientRect(), j = Math.floor((e.clientX - box.left - left) / band);
        if (j >= 0 && j < upto) o.open(j);
      });
    }
    root.addEventListener("focus", function () { if (root.matches(":focus-visible")) point(upto - 1); });
    root.addEventListener("blur", leave);
    root.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { point((at < 0 ? upto : at) - 1); e.preventDefault(); }
      else if (e.key === "ArrowRight") { point(at + 1); e.preventDefault(); }
      else if (e.key === "Enter" && o.open && at >= 0) { e.preventDefault(); o.open(at); }
      else if (e.key === "Escape") leave();
    });
    holder.replaceChildren(root);
  }

  /**
   * From one number to another, step by step. steps: [{label, v}] moves by v, [{label, to, text}] is a level reached. Whole cents.
   */
  function steps(o) {
    var node = h("div", "chart"), holder = h("div", "chart-plot");
    node.appendChild(holder);
    node.draw = function (wide) {
      var W = wide || holder.clientWidth, H = o.height || 230, n = o.steps.length, run = 0, lo = 0, hi = 0;
      if (W <= 0) return;
      var bars = o.steps.map(function (st) {
        var level = st.to !== undefined, from = level ? 0 : run, to = level ? st.to : run + st.v;
        run = to; lo = Math.min(lo, from, to); hi = Math.max(hi, from, to);
        return { l: st.label, from: from, to: to, level: level, text: st.text || o.fmt(level ? st.to : st.v) };
      });
      var band = W / n, top = 22, bottom = band < 72 ? 36 : 26, ph = H - top - bottom, span = (hi - lo) || 1, bw = Math.min(96, band * 0.72), y = function (v) { return top + ph * (hi - v) / span; };
      var root = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": o.title + ": " + bars.map(function (b) { return b.l + " " + b.text; }).join(", "), class: "chart-svg" });
      root.appendChild(s("line", { x1: 0, x2: W, y1: y(0), y2: y(0), stroke: AXIS, "stroke-width": 1, "shape-rendering": "crispEdges" }));
      var tight = band < 72;                                                       // two short lines under a bar, so the names never run together
      bars.forEach(function (b, i) {
        var x = band * i + (band - bw) / 2, a = Math.min(y(b.from), y(b.to)), z = Math.max(y(b.from), y(b.to));
        root.appendChild(s("rect", { x: x, y: a, width: bw, height: Math.max(2, z - a), rx: 3, fill: b.level ? MUTED : b.to >= b.from ? COLORS.blue : COLORS.orange }));
        if (i < n - 1) root.appendChild(s("line", { x1: x + bw, x2: x + band, y1: y(b.to), y2: y(b.to), stroke: AXIS, "stroke-width": 1, "stroke-dasharray": "3 3" }));
        root.appendChild(s("text", { x: x + bw / 2, y: Math.max(12, a - 6), "text-anchor": "middle", class: "datalabel" }, tight ? b.text.replace(/^about /, "") : b.text));
        var cut = tight ? b.l.lastIndexOf(" ") : -1, words = cut > 0 ? [b.l.slice(0, cut), b.l.slice(cut + 1)] : [b.l];
        words.forEach(function (w, k) { root.appendChild(s("text", { x: x + bw / 2, y: H - 7 - (words.length === 1 && tight ? 12 : (words.length - 1 - k) * 12), "text-anchor": "middle", class: "tick" }, w)); });
      });
      holder.replaceChildren(root);
    };
    return node;
  }

  /** Twelve small bars for a tile: the shape of the year at a glance. The newest month is blue when it is a plus and orange when it is a minus. */
  function spark(values, upto, label) {
    var W = 120, H = 30, n = values.length, band = W / n, bw = Math.max(3, band - 3), lo = 0, hi = 0, i;
    upto = upto === undefined ? n : Math.min(n, upto);
    for (i = 0; i < upto; i++) { hi = Math.max(hi, values[i] || 0); lo = Math.min(lo, values[i] || 0); }
    var span = (hi - lo) || 1, y = function (v) { return 1 + (H - 2) * (hi - v) / span; };
    var root = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, class: "spark", role: "img", "aria-label": label });
    root.appendChild(s("line", { x1: 0, x2: W, y1: y(0), y2: y(0), stroke: AXIS, "stroke-width": 1, "shape-rendering": "crispEdges" }));
    for (i = 0; i < upto; i++) {
      var v = values[i] || 0;
      if (!v) continue;
      var y0 = y(0), y1 = y(v);
      if (Math.abs(y1 - y0) < 1.5) y1 = y0 + (v > 0 ? -1.5 : 1.5);
      root.appendChild(s("rect", { x: i * band + (band - bw) / 2, y: Math.min(y0, y1), width: bw, height: Math.abs(y1 - y0), rx: 1, fill: i !== upto - 1 ? COLORS.gray : v < 0 ? COLORS.orange : COLORS.blue }));
    }
    return root;
  }

  /**
   * A ring that shows how one total splits. slices: [{name, v, color, open}] in whole cents, all plus. o.big and o.small go in the middle.
   * The amounts also stand in the list beside it, so nothing is told by color alone.
   */
  function ring(o) {
    var node = h("div", "chart ring"), size = o.size || 220, r = size / 2, inner = r * 0.64, mid = (r + inner) / 2;
    var root = s("svg", { width: size, height: size, viewBox: "0 0 " + size + " " + size, role: "img", class: "chart-svg", "aria-label": o.title + ": " + o.slices.map(function (x) { return x.name + " " + o.fmt(x.v); }).join(", ") });
    var parts = C.shares(o.slices.map(function (x) { return x.v; }));
    function at(turn, rad) { var a = turn * 2 * Math.PI - Math.PI / 2; return (r + rad * Math.cos(a)).toFixed(2) + "," + (r + rad * Math.sin(a)).toFixed(2); }
    parts.forEach(function (p, i) {
      if (!p.share) return;
      var sl = o.slices[i], R0 = r - 1, big = p.share > 0.5 ? 1 : 0, full = p.share > 0.9999;
      var shape = full ? s("circle", { cx: r, cy: r, r: mid, fill: "none", stroke: sl.color, "stroke-width": r - inner - 1 })
        : s("path", { d: "M" + at(p.from, R0) + "A" + R0 + "," + R0 + " 0 " + big + " 1 " + at(p.to, R0) + "L" + at(p.to, inner) + "A" + inner + "," + inner + " 0 " + big + " 0 " + at(p.from, inner) + "Z", fill: sl.color, stroke: SURFACE, "stroke-width": 2, "stroke-linejoin": "round" });
      shape.setAttribute("class", "slice" + (sl.open ? " click" : "")); shape.setAttribute("data-slice", sl.name);
      shape.addEventListener("pointermove", function (e) { showTip(sl.name, [{ name: C.percent(p.share, p.share < 0.1 ? 1 : 0) + " of what is here", value: o.fmt(sl.v), color: sl.color, kind: "bar" }], e.clientX, e.clientY); });
      shape.addEventListener("pointerleave", hideTip);
      if (sl.open) shape.addEventListener("click", sl.open);
      root.appendChild(shape);
    });
    if (o.big) root.appendChild(s("text", { x: r, y: r + (o.small ? 2 : 7), "text-anchor": "middle", class: "ring-big" }, o.big));
    if (o.small) root.appendChild(s("text", { x: r, y: r + 21, "text-anchor": "middle", class: "ring-small" }, o.small));
    node.appendChild(root);
    return node;
  }

  /** Draw every chart now in the page. Charts need their real width, so this runs after the page is laid out. */
  function drawAll(scope, wide) { Array.prototype.forEach.call((scope || document).querySelectorAll(".chart"), function (n) { if (n.draw) n.draw(wide); }); }
  var waiting = null;
  window.addEventListener("resize", function () { clearTimeout(waiting); waiting = setTimeout(function () { hideTip(); drawAll(); }, 80); });
  /* On paper every card is one column wide and narrower than the screen. A graph drawn for the screen would be cut off or shrunk
     until its labels cannot be read, so each one is drawn again at paper width before printing and at its own width after. */
  var PAPER = 690;
  window.addEventListener("beforeprint", function () { clearTimeout(waiting); hideTip(); drawAll(null, PAPER); });
  window.addEventListener("afterprint", function () { drawAll(); });

  window.HubCharts = { chart: chart, steps: steps, ring: ring, spark: spark, drawAll: drawAll, hideTip: hideTip, colors: COLORS };
})();
