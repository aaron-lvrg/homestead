import { readText } from "./guard.js";

export const send = (res, code, body, type = "application/json") => {
  if (!res.hasHeader("cache-control")) res.setHeader("cache-control", "no-store"); // your figures shouldn't be left in a browser's or proxy's cache
  res.writeHead(code, { "content-type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

export async function readJson(req, limit = 1e6) {
  const body = JSON.parse((await readText(req, limit)) || "{}");
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw Object.assign(new Error("bad body"), { code: 400 });
  return body;
}
