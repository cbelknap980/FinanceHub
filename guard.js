/* Finance Hub: the first file to load. If anything fails before the app is on screen, the start-up screen says why. */
(function () {
  "use strict";
  /** Show the start-up screen with the reason the app could not start. */
  window.HubFail = function (why, help) {
    var box = document.getElementById("startup"), app = document.getElementById("app"), connect = document.getElementById("connect");
    box.classList.remove("loading");
    box.querySelector("h1").textContent = "Finance Hub could not start";
    document.getElementById("startup-why").textContent = why;
    if (help) document.getElementById("startup-help").textContent = help;
    if (connect) connect.hidden = true;
    if (app) app.hidden = true;
    box.hidden = false;
  };
  window.addEventListener("error", function (e) {
    var app = document.getElementById("app"), connect = document.getElementById("connect");
    if (!app || !app.hidden || (connect && !connect.hidden)) return;
    window.HubFail("Something failed while starting: " + (e.message || "unknown error") + ".");
  });
  document.addEventListener("DOMContentLoaded", function () {
    var b = document.getElementById("startup-reload");
    if (b) b.addEventListener("click", function () { location.reload(); });
  });
})();
