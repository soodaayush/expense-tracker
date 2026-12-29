const test = require("node:test");
const assert = require("node:assert/strict");
const { isLocalServer } = require("./migrate");

test("databases are only created on this machine", () => {
  for (const server of ["localhost", "LOCALHOST", "127.0.0.1"]) assert.equal(isLocalServer(server), true, server);
  for (const server of ["x.database.windows.net", "tcp:x.database.windows.net", "localhost.database.windows.net", "10.0.0.5"]) {
    assert.equal(isLocalServer(server), false, server);
  }
});
