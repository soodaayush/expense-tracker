const test = require("node:test");
const assert = require("node:assert/strict");
const { createSessionCookie } = require("../dist/src/lib/session");
const { cleanLabel, verifyRegistration } = require("../dist/src/lib/webauthn");
const { withAuth } = require("../dist/src/middleware/withAuth");

process.env.SESSION_SECRET = "test-only";
process.env.RP_ID = "localhost";
process.env.ORIGIN = "http://localhost";

const request = (id) => ({
  headers: new Headers({ cookie: createSessionCookie("u1").split(";")[0] }),
  params: id === undefined ? {} : { id },
});
const handler = withAuth(async () => ({ status: 200 }));

test("ids that aren't GUIDs are not found, instead of a database error", async () => {
  assert.equal((await handler(request("temp-1"))).status, 404);
  assert.equal((await handler(request("6f9619ff-8b86-d011-b42d-00c04fc964ff"))).status, 200);
  assert.equal((await handler(request())).status, 200);
});

test("long or odd account names are cut to size before a passkey is made", () => {
  assert.equal(cleanLabel("  Home  "), "Home");
  assert.equal(cleanLabel("x".repeat(300)).length, 100);
  for (const value of [undefined, null, 5, {}, "   "]) assert.equal(cleanLabel(value), undefined);
});

test("a broken passkey response is refused, not a server error", async (t) => {
  t.mock.method(console, "warn", () => {});
  for (const response of [{}, 5, { id: "a", rawId: "b" }]) {
    await assert.rejects(verifyRegistration(response, "challenge"), { status: 400 });
  }
});
