/* Reads and writes the saved data. The only file that knows where it's kept (localStorage, key "hoc-tu-v1"). */
(function () {
  "use strict";
  const HT = window.HocTu;
  const KEY = "hoc-tu-v1";
  function read() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; /* storage unavailable */ }
  }
  // Returns false when the browser refuses to save (usually storage full).
  function write(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }
  // Characters used. Falls back to measuring the data itself when storage is unavailable.
  function used(data) {
    try { return (localStorage.getItem(KEY) || JSON.stringify(data)).length; } catch (e) { return JSON.stringify(data).length; }
  }

  HT.storage = { read, write, used };
})();
