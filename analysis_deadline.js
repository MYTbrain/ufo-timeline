// Start a work deadline only once the worker takes this specific request.
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory;
  else root.UfoAnalysisDeadline = factory;
})(globalThis, function analysisDeadline(worker, requestId, expired, workMs, clock = globalThis, queueMs = 120000) {
  let active = true, phase = "queue";
  let timer = clock.setTimeout(expire, queueMs);
  worker.addEventListener("message", started);
  function started(event) {
    const m = event.data || {};
    if (!active || phase !== "queue" || m.requestId !== requestId || m.type !== "analysisRequestStarted") return;
    phase = "work";
    clock.clearTimeout(timer);
    timer = clock.setTimeout(expire, workMs);
  }
  function cancel() {
    if (!active) return;
    active = false;
    clock.clearTimeout(timer);
    worker.removeEventListener("message", started);
  }
  function expire() {
    if (!active) return;
    cancel();
    expired(phase);
  }
  return { cancel, get phase() { return phase; } };
});
