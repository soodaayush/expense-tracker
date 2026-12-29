const test = require("node:test");
const assert = require("node:assert/strict");
const { validateRecurringAmount, validateRecurringBill } = require("../dist/src/lib/recurring");

const bill = { payee: "Claude", amount: 20, dueDate: "2027-01-03", frequency: "monthly" };

test("a repeating bill needs a valid bill, frequency and sensible year", () => {
  assert.equal(validateRecurringBill(bill).ok, true);
  for (const bad of [{ frequency: "daily" }, { frequency: undefined }, { payee: "" }, { dueDate: "2027-02-30" }, { dueDate: "0207-01-03" }, { dueDate: "9999-01-01" }]) {
    assert.equal(validateRecurringBill({ ...bill, ...bad }).ok, false, JSON.stringify(bad));
  }
  assert.equal(validateRecurringBill(null).ok, false);
});

test("an amount can be changed or cleared, but not left out", () => {
  assert.deepEqual(validateRecurringAmount({ amount: 25 }), { ok: true, amount: 25 });
  assert.deepEqual(validateRecurringAmount({ amount: null }), { ok: true, amount: null });
  assert.equal(validateRecurringAmount({}).ok, false);
  assert.equal(validateRecurringAmount({ amount: "abc" }).ok, false);
});
