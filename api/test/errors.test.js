const test = require("node:test");
const assert = require("node:assert/strict");
const sql = require("mssql");
const { errorResponse, HttpError, isDatabaseUnavailable } = require("../dist/src/lib/errors");

test.beforeEach((t) => t.mock.method(console, "error", () => {}));

const requestError = (message, number) => new sql.RequestError(Object.assign(new Error(message), { info: { number } }), "EREQUEST");

test("a failed login is reported as the database being unavailable, without details", () => {
  const response = errorResponse(new sql.ConnectionError("Login failed for user 'secret-login'.", "ELOGIN"));
  assert.equal(response.status, 503);
  assert.match(response.jsonBody.error, /database is unavailable/);
  assert.doesNotMatch(JSON.stringify(response), /secret-login/);
  assert.match(console.error.mock.calls[0].arguments[1], /ELOGIN/);
});

test("Azure's paused and free-allowance errors count as unavailable", () => {
  assert.equal(isDatabaseUnavailable(requestError("not currently available", 40613)), true);
  assert.equal(isDatabaseUnavailable(requestError("monthly free amount", 42119)), true);
});

test("other failures are unchanged", () => {
  assert.equal(errorResponse(requestError("duplicate key", 2627)).status, 500);
  assert.equal(errorResponse(new Error("bug")).status, 500);
  assert.equal(errorResponse(new HttpError(404, "bill_not_found")).status, 404);
});
