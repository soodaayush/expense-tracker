const test = require("node:test");
const assert = require("node:assert/strict");
const { validateBillPatch, validateImportRow } = require("../dist/src/lib/csv");

const row = { payee: "Water", dueDate: "2026-12-25" };

test("real dates are accepted", () => {
  assert.equal(validateImportRow(row).ok, true);
  assert.equal(validateImportRow({ ...row, dueDate: "2028-02-29" }).ok, true);
});

test("impossible dates are rejected", () => {
  for (const date of ["2026-25-12", "2026-02-31", "0000-01-01"]) {
    assert.equal(validateImportRow({ ...row, dueDate: date }).ok, false, date);
    assert.equal(validateImportRow({ ...row, paidDate: date }).ok, false, date);
    assert.equal(validateBillPatch({ dueDate: date }).ok, false, date);
    assert.equal(validateBillPatch({ paidDate: date }).ok, false, date);
  }
});
