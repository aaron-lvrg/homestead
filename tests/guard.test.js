import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { badAuthBody, clientAddress, crossSite, headerText, proxyEmail, readText, worthRetrying } from "../server/guard.js";

const req = (method, headers = {}, remoteAddress = "127.0.0.1") => ({ method, headers, socket: { remoteAddress } });
const json = { "content-type": "application/json", "content-length": "5" };

test("changes from another website are refused, our own aren't", () => {
  assert.equal(crossSite(req("POST", json)), null);
  assert.equal(crossSite(req("POST", { ...json, "sec-fetch-site": "same-origin" })), null);
  assert.equal(crossSite(req("DELETE")), null); // no body, and a browser asks first before sending one of these across sites
  assert.equal(crossSite(req("GET", { "sec-fetch-site": "cross-site" })), null); // following a link to Homestead
  assert.equal(crossSite(req("POST", { ...json, "sec-fetch-site": "cross-site" })).code, 403);
  assert.equal(crossSite(req("POST", { ...json, "sec-fetch-site": "same-site" })).code, 403); // another app on a neighbouring subdomain
  for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data", undefined]) // what a plain web form can send
    assert.equal(crossSite(req("POST", { "content-type": type, "content-length": "5" })).code, 415);
});

test("sign-in only takes small bodies with a stated size", () => {
  assert.equal(badAuthBody(req("POST", json)), null);
  assert.equal(badAuthBody(req("GET")), null);
  assert.equal(badAuthBody(req("POST", { "content-length": "3000000" })).code, 413);
  assert.equal(badAuthBody(req("POST", { "transfer-encoding": "chunked" })).code, 411);
});

test("the allow list goes by what the sign-in proxy sent, not an extra Remote-Email", () => {
  assert.equal(proxyEmail({ "remote-user": "sam", "remote-email": "sam@example.com" }, "remote-user"), "sam@example.com");
  assert.equal(proxyEmail({ "remote-user": "sam@example.com" }, "remote-user"), "sam@example.com");
  assert.equal(proxyEmail({ "x-forwarded-email": "bad@example.com", "remote-email": "sam@example.com" }, "x-forwarded-email"), "bad@example.com");
});

test("a made-up X-Forwarded-For doesn't get around the sign-in limit", () => {
  const xff = (v) => ({ "x-forwarded-for": v });
  assert.equal(clientAddress(req("POST", xff("1.1.1.1"), "203.0.113.9")), "203.0.113.9"); // straight from the internet
  assert.equal(clientAddress(req("POST", xff("1.1.1.1, 203.0.113.9"), "172.18.0.2")), "203.0.113.9"); // the proxy added the real one
  assert.equal(clientAddress(req("POST", xff("203.0.113.9"), "::ffff:10.0.0.2")), "203.0.113.9");
  assert.equal(clientAddress(req("POST", {}, "::ffff:192.168.1.20")), "192.168.1.20");
});

test("characters split between two chunks survive", async () => {
  const text = "a£💷漢".repeat(50), bytes = Buffer.from(text), chunks = [];
  for (let i = 0; i < bytes.length; i += 7) chunks.push(bytes.subarray(i, i + 7));
  assert.equal(await readText(Readable.from(chunks, { objectMode: false }), 1e6), text);
  await assert.rejects(readText(Readable.from(chunks, { objectMode: false }), 10), { code: 413 });
});

test("a title with an emoji can go in a header", () => {
  assert.equal(headerText("Homestead"), "Homestead");
  const sent = headerText("🎉 Payday!");
  assert.doesNotThrow(() => new Headers({ Title: sent }));
  assert.equal(Buffer.from(sent.slice(10, -2), "base64").toString(), "🎉 Payday!");
});

test("a reminder is only tried again when that could help", () => {
  for (const status of [undefined, 429, 500, 503]) assert.equal(worthRetrying(status), true, String(status));
  for (const status of [400, 403, 404, 410, 413]) assert.equal(worthRetrying(status), false, String(status));
});
