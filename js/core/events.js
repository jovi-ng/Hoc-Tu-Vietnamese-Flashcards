/* Lets a lower layer announce something without knowing who cares (a failed save, a saved note).
   Listeners run straight away, in the order they were added. */
(function () {
  "use strict";
  const HT = window.HocTu;
  const listeners = {};
  function on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); }
  function emit(name, data) { (listeners[name] || []).forEach((fn) => fn(data)); }

  HT.events = { on, emit };
})();
