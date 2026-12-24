/* Finance Hub: where the published page finds its numbers. The page itself holds no figures.
   Opened as a file on the computer (file://), the app ignores this and reads data/hub-data.js beside the app folder. */
window.HUB_SITE = {
  data_repo: "cbelknap980/finance-hub-data",   // private GitHub repo that holds the built numbers
  data_branch: "main",
  data_file: "hub-data.json",
  check_minutes: 5                             // how often an open page looks for newer numbers
};
