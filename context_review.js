// Date roles come directly from the mapped and unmapped evidence tables.
(function (root) {
  "use strict";
  const evidence = root.UfoContextEvidence;
  if (!evidence) throw new Error("Context date evidence is unavailable.");
  const labels = {
    all: "All date roles", catalog_unspecified: "Unspecified catalog date",
    reported_unspecified: "Unspecified reported date", catalog_date: "Catalog entry",
    formation_date: "Formation", discovery_date: "Discovery", death_interval: "Death interval",
    photography_date: "Photography", publication_date: "Publication", report_date: "Report"
  };
  const controls = {crops: [], animals: []};
  const selected = {crops: "all", animals: "all"};
  function role(domain, id) {
    const key = String(id);
    return evidence.roles[domain][key] || (domain === "crops" ? "catalog_unspecified" : "reported_unspecified");
  }
  function matches(domain, id, filter) {
    return !filter || filter === "all" || role(domain, id) === filter;
  }
  function label(domain, id) { return labels[role(domain, id)]; }
  function current(domain) { return selected[domain]; }
  function set(domain, value) {
    const next = Object.hasOwn(evidence.counts[domain].all, value) ? value : "all";
    controls[domain].forEach(function (node) { node.value = next; });
    if (selected[domain] === next) return;
    selected[domain] = next;
    root.dispatchEvent(new CustomEvent("ufo:context-role", {detail: {domain: domain, value: next}}));
  }
  function neighbors(rows, layers) {
    const f = layers || {};
    if ((!f.cropRole || f.cropRole === "all") && (!f.animalRole || f.animalRole === "all")
        && f.cropCirclesEnabled !== false && f.animalMutilationsEnabled !== false) return rows;
    return rows.filter(r => r[0] === 1
      ? f.cropCirclesEnabled !== false && matches("crops", r[2], f.cropRole)
      : f.animalMutilationsEnabled !== false && matches("animals", r[2], f.animalRole));
  }

  // Content-Encoding may have removed the gzip envelope. Pin either representation.
  async function read(url, declaration, signal) {
    const digest = declaration && declaration.sha256;
    if (!digest || !evidence.decoded[digest]) throw new Error("Context evidence version mismatch. Reload the page.");
    for (const cache of ["force-cache", "reload"]) {
      try {
        const response = await fetch(url, {cache: cache, signal: signal});
        if (!response.ok) throw new Error("Context data request failed (" + response.status + ").");
        const bytes = new Uint8Array(await response.arrayBuffer());
        const gzip = bytes[0] === 31 && bytes[1] === 139;
        const expected = gzip ? digest : evidence.decoded[digest];
        if (!root.crypto || !root.crypto.subtle) throw new Error("Use HTTPS to verify context data.");
        const hash = new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes));
        if (Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") !== expected) {
          throw new Error("Context data failed verification. Toggle this layer to retry.");
        }
        const raw = gzip
          ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
          : bytes;
        if (signal && signal.aborted) throw new DOMException("Cancelled", "AbortError");
        return JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(raw));
      } catch (error) {
        if (cache === "reload" || error.name === "AbortError" || signal && signal.aborted) throw error;
      }
    }
  }
  if (root.document) {
    for (const select of document.querySelectorAll("[data-context-role]")) {
      const domain = select.dataset.contextRole;
      const counts = evidence.counts[domain];
      controls[domain].push(select);
      for (const key of ["all", ...Object.keys(counts.all)]) {
        const total = obj => Object.values(obj).reduce((x, y) => x + y, 0);
        const n = key === "all" ? total(counts.all) : counts.all[key];
        const m = key === "all" ? total(counts.mapped) : counts.mapped[key] || 0;
        select.add(new Option(labels[key] + " (" + m.toLocaleString("en-US") + " of " + n.toLocaleString("en-US") + " mapped)", key));
      }
      select.addEventListener("change", () => set(domain, select.value));
    }
  }
  root.UfoContextReview = Object.freeze({role, matches, label, current, set, neighbors, read});
})(globalThis);
