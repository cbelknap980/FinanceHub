/* Finance Hub: decides where the numbers come from, then starts the app.
   - Opened as a file on the computer: reads data/hub-data.js beside the app folder.
   - Opened as the published page: reads the numbers from the private data repo named in site.js, with an access key
     pasted once and kept in this browser. It looks for newer numbers while the page is open. */
(function () {
  "use strict";
  var C = window.HubCore, SITE = window.HUB_SITE || {}, V = window.HUB_APP_VERSION || "";
  var KEY = "finance-hub-key";                 // the access key, in this browser only
  var FRESH = "finance-hub-fresh";             // set across a reload that brought newer numbers
  var startup = document.getElementById("startup"), connect = document.getElementById("connect");
  var local = location.protocol === "file:";
  var etag = "", lastCheck = null, checking = false, timer = null;

  function get(k, session) { try { return (session ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } }
  function set(k, v, session) {
    try { var st = session ? sessionStorage : localStorage; if (v === null) st.removeItem(k); else st.setItem(k, v); return true; } catch (e) { return false; }
  }
  function script(src, done) {
    var s = document.createElement("script");
    s.src = src + (V ? "?v=" + V : "");
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.body.appendChild(s);
  }
  var fail = window.HubFail;
  // until the numbers are in, the start-up screen says it is loading, not that it failed
  startup.classList.add("loading");
  startup.querySelector("h1").textContent = "Finance Hub";
  document.getElementById("startup-why").textContent = local ? "Loading..." : "Loading your numbers...";
  function startApp() {
    script("app.js", function (ok) { if (!ok) fail("The file app.js did not load."); });
  }

  window.HubStart = {
    local: local,
    where: function () { return local ? "The file data/hub-data.js on this computer" : "Your private GitHub repo " + SITE.data_repo; },
    lastCheck: function () { return lastCheck; },
    checkNow: function (done) { check(done); },
    forget: function () { set(KEY, null); location.reload(); }
  };

  if (!C) return fail("The file core.js did not load.");
  if (local) {
    script("../data/hub-data.js", function () {
      if (!window.HUB_DATA) return fail("The data file data/hub-data.js was not found or could not be read. It is made from each Quicken export.",
        "Open the file app/index.html from the finance-hub folder, with the data file at data/hub-data.js beside the app folder. If it still fails, tell Claude what this screen says.");
      startApp();
    });
    return;
  }

  // ---------------------------------------------------------------- published page
  function url() {
    return "https://api.github.com/repos/" + SITE.data_repo + "/contents/" + encodeURIComponent(SITE.data_file) + "?ref=" + encodeURIComponent(SITE.data_branch || "main");
  }
  /** done(status, data, tag): status 200 with data, 304 when nothing changed, 0 when GitHub could not be reached, otherwise GitHub's error status. */
  function fetchData(key, known, done) {
    var headers = { "Authorization": "Bearer " + key, "Accept": "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (known) headers["If-None-Match"] = known;
    // done is always called outside the promise's own error handling, so a fault in the app is never reported as "GitHub could not be reached"
    function finish(status, data, tag) { setTimeout(function () { done(status, data, tag); }, 0); }
    fetch(url(), { headers: headers, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
      if (r.status !== 200) return finish(r.status, null, "");
      var tag = r.headers.get("ETag") || "";
      return r.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        finish(200, data, tag);
      });
    }).catch(function () { finish(0, null, ""); });
  }

  function showConnect(why) {
    startup.hidden = true; connect.hidden = false;
    document.getElementById("connect-repo").textContent = SITE.data_repo;
    document.getElementById("connect-why").textContent = why || "";
    var field = document.getElementById("connect-key"), go = document.getElementById("connect-go");
    function tryKey() {
      if (go.disabled) return;                 // one try at a time, and none after it worked
      var key = field.value.trim();
      if (!key) { document.getElementById("connect-why").textContent = "Paste the access key first."; return; }
      go.disabled = true; go.textContent = "Checking...";
      fetchData(key, "", function (status, data, tag) {
        var problem = status !== 200 ? C.sourceProblem(status, SITE.data_repo) : C.dataProblem(data, 1);
        if (problem) { go.disabled = false; go.textContent = "Connect"; document.getElementById("connect-why").textContent = problem; return; }
        var kept = set(KEY, key);
        field.value = "";
        begin(data, tag);
        if (!kept) toast("This browser would not save the access key, so the page will ask for it again next time.", null, 0);
      });
    }
    go.onclick = tryKey;
    field.onkeydown = function (e) { if (e.key === "Enter") tryKey(); };
    field.focus();
  }

  function begin(data, tag) {
    etag = tag; lastCheck = new Date();
    window.HUB_DATA = data;
    connect.hidden = true;
    startApp();
    if (get(FRESH, true)) { set(FRESH, null, true); toast("Newer numbers loaded: bank lines through " + C.usDate(data.meta.export_last_date) + ".", null, 9000); }
    var every = Math.max(1, SITE.check_minutes || 5) * 60000;
    timer = setInterval(function () { if (!document.hidden) check(); }, every);
    document.addEventListener("visibilitychange", function () { if (!document.hidden && lastCheck && new Date() - lastCheck > 60000) check(); });
  }

  /** True while a reload would cost something: a field in use, a note not yet added, an open panel of lines or an offer to undo. */
  function busy() {
    var a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT")) return true;
    if (document.querySelector(".drill, .undo:not(#hub-toast)")) return true;
    return Array.prototype.some.call(document.querySelectorAll("textarea"), function (t) { return t.value.trim() !== ""; });
  }
  /** Look for newer numbers. Nothing changed: stay quiet. Newer: load them, unless that would interrupt something.
   *  done(what, why): "same", "newer", "busy" (a look is already running), "nokey" (the key is gone from this browser) or "problem". */
  function check(done) {
    var key = get(KEY);
    if (!key) { if (done) done("nokey"); return; }
    if (checking) { if (done) done("busy"); return; }
    checking = true;
    fetchData(key, etag, function (status, data) {
      checking = false;
      if (status === 304 || (status === 200 && data && window.HUB_DATA && data.meta && data.meta.built_at === window.HUB_DATA.meta.built_at)) { lastCheck = new Date(); if (done) done("same"); return; }
      var problem = status !== 200 ? C.sourceProblem(status, SITE.data_repo) : C.dataProblem(data, 1);
      if (problem) {
        // a key that stopped working is said out loud; a dropped connection is not, because the next look usually succeeds
        if (status === 401 || status === 403 || status === 404) toast("The page can no longer read your numbers. " + problem, "Paste a key", 0, function () { location.reload(); });
        if (done) done("problem", problem);
        return;
      }
      lastCheck = new Date();
      if (done) done("newer");
      if (busy()) toast("Newer numbers are ready.", "Load them", 0);
      else reloadFresh();
    });
  }
  function reloadFresh() { set(FRESH, "1", true); location.reload(); }

  function toast(text, action, ms, act) {
    var old = document.getElementById("hub-toast");
    if (old) old.remove();
    var box = document.createElement("div");
    box.id = "hub-toast"; box.className = "undo"; box.setAttribute("role", "status");
    var span = document.createElement("span"); span.textContent = text; box.appendChild(span);
    if (action) { var b = document.createElement("button"); b.type = "button"; b.textContent = action; b.onclick = act || reloadFresh; box.appendChild(b); }
    var x = document.createElement("button"); x.type = "button"; x.textContent = "Dismiss"; x.onclick = function () { box.remove(); }; box.appendChild(x);
    document.body.appendChild(box);
    if (ms) setTimeout(function () { box.remove(); }, ms);
  }

  if (!SITE.data_repo || !SITE.data_file) return fail("The page does not know where its numbers are kept (site.js is missing or empty).");
  var saved = get(KEY);
  if (!saved) return showConnect("");
  fetchData(saved, "", function (status, data, tag) {
    if (status === 0) return fail(C.sourceProblem(0, SITE.data_repo), "The numbers are read from GitHub each time the page opens, so it needs a connection.");
    if (status === 401 || status === 403 || status === 404) return showConnect(C.sourceProblem(status, SITE.data_repo));
    if (status !== 200) return fail(C.sourceProblem(status, SITE.data_repo));
    var problem = C.dataProblem(data, 1);
    if (problem) return fail(problem);
    begin(data, tag);
  });
})();
