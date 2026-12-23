import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { send } from "./http.js";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
  ".webmanifest": "application/manifest+json" };

// The built files never change while this runs, so each is read and compressed once.
const files = new Map();
export async function page(req, res, path) {
  if (!files.has(path)) {
    const body = await readFile(join("dist", path)).catch(() => null);
    if (!body) return false;
    files.set(path, { body, gz: /\.(html|js|css|svg|webmanifest)$/.test(path) ? gzipSync(body) : null });
  }
  const { body, gz } = files.get(path), zip = gz && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  // names in assets/ change with their contents, so browsers can keep them. The rest is asked for again, or an update wouldn't show
  res.setHeader("cache-control", /^[/\\]assets[/\\]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache");
  if (gz) res.setHeader("vary", "accept-encoding");
  if (zip) res.setHeader("content-encoding", "gzip");
  send(res, 200, zip ? gz : body, types[extname(path)] || "application/octet-stream");
  return true;
}
