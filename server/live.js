// Tells every open page when something has changed, so it can fetch the latest. Only says that something did, never what.
const pages = new Set();
const tell = (text) => { for (const res of pages) res.write(`data: ${text}\n\n`); };

export function live(res) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" }); // the last two stop proxies holding it back
  res.write("data: ping\n\n");
  pages.add(res);
  res.on("close", () => pages.delete(res));
}

// tab: the page that made the change, which has it already
export const changed = (tab) => tell(/^\w{1,40}$/.test(tab ?? "") ? tab : "server");
export const endLive = () => { for (const res of pages) res.end(); };
setInterval(() => tell("ping"), 20e3).unref(); // how a page knows it's still connected
