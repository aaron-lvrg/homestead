// Keeps open pages in step with each other. tests/sync.test.js covers the first two.

// Loads everything, but never puts back what was there before something you've just tapped: if anything was saved while a load
// was on its way, that load is thrown away and done again. read() fetches it all, show() puts it on screen.
export function createLoader(read, show) {
  let edits = 0, saving = 0, again = false, running = null;
  const idle = [];
  async function run() {
    try {
      while (again) {
        again = false;
        const at = edits, got = await read();
        if (saving) await new Promise((r) => idle.push(r));
        if (at === edits) show(got); else again = true;
      }
    } finally { running = null; }
  }
  return {
    load: () => { again = true; return (running ??= run()); },
    stale: () => { edits += 1; },
    async save(send) {
      edits += 1; saving += 1;
      try { return await send(); }
      finally { edits += 1; saving -= 1; if (!saving) for (const done of idle.splice(0)) done(); }
    },
  };
}

// Sends changes one at a time, in order. With no signal they're kept and tried again, until the page is closed.
export function createQueue({ send, onStuck, onSent, onRefused, retry = 5000 }) {
  const waiting = [];
  let busy = false, stuck = false, timer;
  async function flush() {
    clearTimeout(timer);
    if (busy) return;
    busy = true;
    try {
      while (waiting.length) {
        try { await send(waiting[0]); } catch (e) {
          if (!e.status || e.status >= 500) {
            waiting[0] = { ...waiting[0], again: true }; // it may have got there, with only the answer lost
            stuck = true;
            onStuck();
            timer = setTimeout(flush, retry);
            return;
          }
          waiting.shift();
          onRefused(e);
          continue;
        }
        waiting.shift();
      }
      if (stuck) { stuck = false; onSent(); }
    } finally { busy = false; }
  }
  return { waiting, add: (change) => { waiting.push(change); return flush(); } };
}

export const TAB = Math.random().toString(36).slice(2); // not crypto.randomUUID, which plain http doesn't have

// Runs onChange when another device changes something. The server says something every 20 seconds, so silence means the
// connection is gone (a phone changing network, or a proxy holding it back): catch up and connect again.
export function listen(onChange) {
  let source, silence, retry;
  const close = () => { clearTimeout(silence); clearTimeout(retry); source?.close(); };
  const beat = () => { clearTimeout(silence); silence = setTimeout(() => open(true), 45e3); };
  function open(missed) {
    close();
    if (missed) onChange();
    source = new EventSource("/api/live");
    source.onopen = () => { if (missed) onChange(); missed = true; beat(); };
    source.onmessage = (e) => { beat(); if (e.data !== "ping" && e.data !== TAB) onChange(); };
    source.onerror = () => { if (source.readyState === EventSource.CLOSED) { clearTimeout(retry); retry = setTimeout(() => open(true), 10e3); } };
    beat();
  }
  // Only while it's on screen: browsers allow a few connections per site, and phones drop them in the background anyway
  const onVisible = () => { if (document.visibilityState === "visible") open(false); else close(); };
  onVisible();
  document.addEventListener("visibilitychange", onVisible);
  return () => { document.removeEventListener("visibilitychange", onVisible); close(); };
}
