// What every request goes through before it reaches a page or the API.

// Sent with everything. Styles are the only thing allowed inline (the components set positions that way).
export const HEADERS = {
  "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "same-origin",
  "permissions-policy": "camera=(), geolocation=(), microphone=()",
};

// Why a change can't be trusted to come from Homestead's own pages, or null if it can. Without this, any website open in a
// browser at home could write to an install that has no sign-in, or one behind a sign-in proxy.
//  - Sec-Fetch-Site is set by the browser itself, on https and localhost
//  - elsewhere, a page on another site can't send JSON unless we allow it, and we never do
export function crossSite(req) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return null;
  const from = req.headers["sec-fetch-site"];
  if (from && from !== "same-origin" && from !== "none") return { code: 403, error: "This came from another website" };
  const hasBody = Number(req.headers["content-length"]) > 0 || !!req.headers["transfer-encoding"];
  if (hasBody && !/^application\/json\b/i.test(req.headers["content-type"] || "")) return { code: 415, error: "Send JSON, with the header content-type: application/json" };
  return null;
}

// Sign-in is open to strangers, and its library reads a body of any size. Its requests are all tiny.
export function badAuthBody(req, limit = 100e3) {
  if (Number(req.headers["content-length"]) > limit) return { code: 413, error: "too big" };
  if (req.headers["transfer-encoding"]) return { code: 411, error: "content-length required" };
  return null;
}

// Whose sign-in attempts to count together. X-Forwarded-For can be made up by the caller, so it only counts when the
// connection comes from a private address (a proxy), and then only its last entry, which is the one that proxy added.
export function clientAddress(req) {
  const direct = String(req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
  const isPrivate = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd]|fe80)/i.test(direct);
  const last = String(req.headers["x-forwarded-for"] || "").split(",").at(-1).trim();
  return isPrivate && last ? last : direct;
}

// Who a sign-in proxy says this is, for the allow list. Remote-Email comes with Remote-User (Authelia, Authentik). Next to any
// other header it could be made up by the caller, as the proxy wouldn't know to replace it.
export const proxyEmail = (headers, name) => (name === "remote-user" && headers["remote-email"]) || headers[name];

// Text for a header, which can only hold plain letters. Emoji and accents go in encoded (RFC 2047), which ntfy reads back.
export const headerText = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);

// A push that failed: no answer at all, too busy, or a fault at their end. Anything else (unsubscribed, refused) would only fail again.
export const worthRetrying = (status) => !status || status === 429 || status >= 500;

export async function readText(req, limit) {
  req.setEncoding?.("utf8"); // so a £ or an emoji split between two chunks is put back together
  let raw = "";
  for await (const c of req) { raw += c; if (raw.length > limit) throw Object.assign(new Error("too big"), { code: 413 }); }
  return raw;
}
