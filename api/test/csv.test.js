const test = require("node:test");
const assert = require("node:assert/strict");
const { validateBillPatch, validateImportRow } = require("../dist/src/lib/csv");

const row = { payee: "Water", dueDate: "2026-12-25" };

test("real dates are accepted", () => {
  assert.equal(validateImportRow(row).ok, true);
  assert.equal(validateImportRow({ ...row, dueDate: "2028-02-29" }).ok, true);
});

test("impossible dates are rejected", () => {
  for (const date of ["2026-25-12", "2026-02-31", "0000-01-01", "0026-12-01", "9999-12-31"]) {
    assert.equal(validateImportRow({ ...row, dueDate: date }).ok, false, date);
    assert.equal(validateImportRow({ ...row, paidDate: date }).ok, false, date);
    assert.equal(validateBillPatch({ dueDate: date }).ok, false, date);
    assert.equal(validateBillPatch({ paidDate: date }).ok, false, date);
  }
});

test("values the database can't hold are rejected, so they can't fail the rows around them", () => {
  const bad = [
    { payee: "x".repeat(201) }, { paymentMethod: "x".repeat(201) }, { amount: 1e10 }, { amount: -1e10 },
    { amount: "abc" }, { amount: true }, { amount: [] }, { payee: 5 },
  ];
  for (const field of bad) {
    assert.equal(validateImportRow({ ...row, ...field }).ok, false, JSON.stringify(field).slice(0, 40));
    assert.equal(validateBillPatch(field).ok, false, JSON.stringify(field).slice(0, 40));
  }
  assert.equal(validateImportRow({ ...row, amount: 9999999999.99, payee: "x".repeat(200) }).ok, true);
});

test("a blank amount means none, not zero", () => {
  for (const amount of [null, "", "  "]) assert.equal(validateBillPatch({ amount }).patch.amount, null);
  assert.equal(validateBillPatch({ amount: 0 }).patch.amount, 0);
});
