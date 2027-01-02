const test = require("node:test");
const assert = require("node:assert/strict");
const { buildDigestEmail } = require("../dist/src/lib/email");

const bill = (payee, dueDate) => ({ id: payee, payee, dueDate, amount: 5, paidDate: null, notes: "" });
const email = (...bills) => buildDigestEmail(bills, "https://example.com", "2026-12-30");
const late = bill("Water", "2026-12-29");
const today = bill("Rent", "2026-12-30");
const soon = bill("Gas", "2027-01-02");

test("overdue bills aren't described as due soon", () => {
  assert.equal(email(late).subject, "Bill overdue: Water");
  assert.equal(email(today).subject, "Bill due soon: Rent");
  assert.equal(email(today, soon).subject, "2 bills due soon");
  assert.equal(email(late, late).subject, "2 bills overdue");
  assert.equal(email(late, today, soon).subject, "2 bills due soon, 1 overdue");
});

test("each overdue bill is marked", () => {
  const { html, plainText } = email(late, soon);
  for (const body of [html, plainText]) assert.equal(body.match(/\(overdue\)/g).length, 1);
});
