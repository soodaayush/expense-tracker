import { useState } from "react";
import { Link } from "react-router-dom";
import EditableCell from "../components/grid/EditableCell";
import { usePrivacyMode } from "../hooks/usePrivacyMode";
import { useDeleteRecurringBill, useRecurringBillsQuery, useUpdateRecurringBillAmount } from "../hooks/useRecurringBills";
import { formatDisplayDate } from "../lib/dateUtils";
import { describeSchedule } from "../lib/recurrence";

const currency = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

export default function RecurringBillsPage() {
  const recurringQuery = useRecurringBillsQuery();
  const updateAmount = useUpdateRecurringBillAmount();
  const deleteRecurring = useDeleteRecurringBill();
  const { privacyMode } = usePrivacyMode();

  const [message, setMessage] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const recurringBills = recurringQuery.data ?? [];

  function handleAmount(id: string, value: string) {
    setMessage(null);
    updateAmount.mutate(
      { id, amount: value === "" ? null : Number(value) },
      { onError: (err) => setMessage(`Couldn't change the amount. ${err.message}`) }
    );
  }

  function handleStop(id: string) {
    setMessage(null);
    setConfirmingId(null);
    deleteRecurring.mutate(id, { onError: (err) => setMessage(`Couldn't stop that bill. ${err.message}`) });
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>Recurring Bills</h1>
        <Link to="/" className="btn-link">
          Back to bills
        </Link>
      </header>

      <p>
        Each bill is added to your list a week before it's due. Changing an amount or stopping a bill only
        affects bills that haven't been added yet. To set one up, choose a Repeat option when you add a bill.
      </p>

      {message && (
        <p className="auth-error" role="alert">
          {message}
        </p>
      )}
      {recurringQuery.isLoading && <p>Loading…</p>}
      {recurringQuery.isError && (
        <p className="auth-error">Failed to load recurring bills. {recurringQuery.error.message}</p>
      )}

      {recurringQuery.data && (
        <div className="grid-wrapper">
          <div className="table-scroll">
            <table className="bills-table bill-cards">
              <thead>
                <tr>
                  <th>Payee</th>
                  <th>Payment method</th>
                  <th>Amount</th>
                  <th>Repeats</th>
                  <th>Next to be added</th>
                  <th></th>
                </tr>
              </thead>
              <tbody className={privacyMode ? "privacy-blur" : ""}>
                {recurringBills.map((r) => (
                  <tr key={r.id}>
                    <td className="col-payee">{r.payee}</td>
                    <td className="col-paymentMethod" data-label="Payment method">
                      {r.paymentMethod ?? "None"}
                    </td>
                    <td className="col-amount">
                      <EditableCell
                        type="number"
                        label={`Amount for ${r.payee}`}
                        value={r.amount?.toString() ?? ""}
                        displayValue={r.amount != null ? currency.format(r.amount) : ""}
                        placeholder="Not set"
                        onCommit={(value) => handleAmount(r.id, value)}
                      />
                    </td>
                    <td className="col-repeats" data-label="Repeats">
                      {describeSchedule(r.frequency, r.startDate)}
                    </td>
                    <td className="col-next" data-label="Next to be added">
                      {formatDisplayDate(r.nextDueDate)}
                    </td>
                    <td className="col-actions">
                      {confirmingId === r.id ? (
                        <span className="row-confirm">
                          <button className="btn-chip btn-chip-danger" onClick={() => handleStop(r.id)}>
                            Confirm
                          </button>
                          <button className="btn-chip" onClick={() => setConfirmingId(null)}>
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button className="btn-chip" onClick={() => setConfirmingId(r.id)}>
                          Stop
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {recurringBills.length === 0 && (
                  <tr>
                    <td colSpan={6} className="empty-state">
                      No recurring bills yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
