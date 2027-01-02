import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  SortingState,
  Table,
  useReactTable,
} from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";
import { failureHint } from "../../api/client";
import { isStillSaving, useCreateBill, useDeleteBill, useUpdateBill } from "../../hooks/useBills";
import { useAddPayee, usePayeesQuery } from "../../hooks/usePayees";
import { useAddPaymentMethod, usePaymentMethodsQuery } from "../../hooks/usePaymentMethods";
import { formatQuarterLabel, quarterKey, todayISO } from "../../lib/dateUtils";
import { isAmount, sanitizeAmountInput } from "../../lib/numberInput";
import { FREQUENCY_LABELS } from "../../lib/recurrence";
import { Bill } from "../../types/bill";
import { Frequency } from "../../types/recurringBill";
import ComboSelect from "./ComboSelect";
import DatePicker from "./DatePicker";
import EditableCell from "./EditableCell";
import RowActions from "./RowActions";

const currency = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

function isPastDue(bill: Bill): boolean {
  if (bill.paidDate) return false;
  return bill.dueDate < todayISO();
}

function isLatePaid(bill: Bill): boolean {
  return !!bill.paidDate && bill.paidDate > bill.dueDate;
}

interface GridMeta {
  payeeOptions: string[];
  paymentMethodOptions: string[];
  addPayee: (name: string) => void;
  addPaymentMethod: (name: string) => void;
  patch: (id: string, field: string, value: string) => void;
  remove: (id: string) => void;
}

function gridMeta(table: Table<Bill>): GridMeta {
  return table.options.meta as GridMeta;
}

// Defined once, outside the component: flexRender treats each `cell` function as a component
// type, so recreating these on render would remount every cell and discard an edit in progress.
// Anything that changes between renders is read through the table's `meta` instead.
const columns: ColumnDef<Bill>[] = [
  {
    id: "payee",
    header: "Payee",
    accessorKey: "payee",
    enableSorting: true,
    cell: ({ row, table }) => (
      <ComboSelect
        value={row.original.payee}
        options={gridMeta(table).payeeOptions}
        label="Payee"
        onCommit={(v) => gridMeta(table).patch(row.original.id, "payee", v)}
        onAddOption={(v) => gridMeta(table).addPayee(v)}
      />
    ),
  },
  {
    id: "paymentMethod",
    header: "Payment Method",
    accessorFn: (b) => b.paymentMethod ?? "",
    enableSorting: true,
    cell: ({ row, table }) => (
      <ComboSelect
        value={row.original.paymentMethod ?? ""}
        options={gridMeta(table).paymentMethodOptions}
        placeholder="None"
        label="Payment method"
        allowClear
        onCommit={(v) => gridMeta(table).patch(row.original.id, "paymentMethod", v)}
        onAddOption={(v) => gridMeta(table).addPaymentMethod(v)}
      />
    ),
  },
  {
    id: "amount",
    header: "Amount",
    accessorFn: (b) => b.amount ?? undefined,
    enableSorting: true,
    // Left to guess, the table compares amounts as text ("9" above "100") once one is missing.
    sortingFn: "basic",
    sortUndefined: "last",
    sortDescFirst: true,
    cell: ({ row, table }) => (
      <EditableCell
        type="number"
        align="right"
        label="Amount"
        value={row.original.amount?.toString() ?? ""}
        displayValue={row.original.amount != null ? currency.format(row.original.amount) : ""}
        onCommit={(v) => gridMeta(table).patch(row.original.id, "amount", v)}
      />
    ),
  },
  {
    id: "dueDate",
    header: "Due Date",
    accessorKey: "dueDate",
    enableSorting: true,
    cell: ({ row, table }) => (
      <DatePicker
        label="Due date"
        placeholder="Select date"
        required
        value={row.original.dueDate}
        onCommit={(v) => gridMeta(table).patch(row.original.id, "dueDate", v)}
      />
    ),
  },
  {
    id: "paidDate",
    header: "Paid Date",
    accessorFn: (b) => b.paidDate ?? "",
    enableSorting: true,
    cell: ({ row, table }) => (
      <DatePicker
        label="Paid date"
        value={row.original.paidDate ?? ""}
        placeholder="Unpaid"
        onCommit={(v) => gridMeta(table).patch(row.original.id, "paidDate", v)}
      />
    ),
  },
  {
    id: "notes",
    header: "Notes",
    accessorKey: "notes",
    enableSorting: false,
    cell: ({ row, table }) => (
      <EditableCell label="Notes" value={row.original.notes} onCommit={(v) => gridMeta(table).patch(row.original.id, "notes", v)} />
    ),
  },
  {
    id: "actions",
    header: "",
    enableSorting: false,
    cell: ({ row, table }) => (
      <RowActions
        bill={row.original}
        onTogglePaid={() =>
          gridMeta(table).patch(row.original.id, "paidDate", row.original.paidDate ? "" : todayISO())
        }
        onDelete={() => gridMeta(table).remove(row.original.id)}
      />
    ),
  },
];

// Phones show bills as cards with no header row to click, so they sort from this list instead.
const SORT_OPTIONS = [
  { value: "dueDate:desc", label: "Due date, newest first" },
  { value: "dueDate:asc", label: "Due date, oldest first" },
  { value: "amount:desc", label: "Amount, highest first" },
  { value: "amount:asc", label: "Amount, lowest first" },
  { value: "payee:asc", label: "Payee, A to Z" },
  { value: "payee:desc", label: "Payee, Z to A" },
  { value: "paymentMethod:asc", label: "Payment method, A to Z" },
  { value: "paymentMethod:desc", label: "Payment method, Z to A" },
  { value: "paidDate:desc", label: "Paid date, newest first" },
  { value: "paidDate:asc", label: "Paid date, oldest first" },
];

type StatusFilter = "all" | "unpaid" | "paid";

const emptyDraft = {
  payee: "",
  paymentMethod: "",
  amount: "",
  dueDate: "",
  paidDate: "",
  notes: "",
  repeat: "" as Frequency | "",
};

export default function BillsGrid({ bills, censored = false }: { bills: Bill[]; censored?: boolean }) {
  const updateBill = useUpdateBill(({ id }, err) =>
    setGridError(`Couldn't save your change to ${billName(id)}, so it was undone. ${failureHint(err)}`)
  );
  const deleteBill = useDeleteBill((id, err) =>
    setGridError(`Couldn't delete ${billName(id)}, so it was put back. ${failureHint(err)}`)
  );
  const createBill = useCreateBill((input, err) => {
    setGridError(`Couldn't add the ${input.payee} bill. ${failureHint(err)}`);
    setAddOpen(true);
    // Give back what was typed, unless the next bill has already been started.
    setDraft((current) =>
      current === emptyDraft
        ? {
            payee: input.payee,
            paymentMethod: input.paymentMethod ?? "",
            amount: input.amount?.toString() ?? "",
            dueDate: input.dueDate,
            paidDate: input.paidDate ?? "",
            notes: input.notes,
            repeat: input.repeat ?? "",
          }
        : current
    );
  });
  const payeesQuery = usePayeesQuery();
  const addPayee = useAddPayee();
  const payeeOptions = (payeesQuery.data ?? []).map((p) => p.name);
  const paymentMethodsQuery = usePaymentMethodsQuery();
  const addPaymentMethod = useAddPaymentMethod();
  const paymentMethodOptions = (paymentMethodsQuery.data ?? []).map((p) => p.name);

  const [sorting, setSorting] = useState<SortingState>([{ id: "dueDate", desc: true }]);
  // The quarter itself rather than its position, which shifts as quarters come and go. null means
  // the newest one.
  const [selectedQuarter, setSelectedQuarter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [draft, setDraft] = useState(emptyDraft);
  // Only matters on phones, where the add form is collapsed until asked for.
  const [addOpen, setAddOpen] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);

  const filteredBills = useMemo(() => {
    return bills.filter((bill) => {
      if (statusFilter === "unpaid" && bill.paidDate) return false;
      if (statusFilter === "paid" && !bill.paidDate) return false;
      if (search && !bill.payee.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [bills, search, statusFilter]);

  // Quarters (by due date) newest-first, matching the default sort.
  const quarters = useMemo(() => {
    const keys = new Set(filteredBills.map((bill) => quarterKey(bill.dueDate)));
    return [...keys].sort().reverse();
  }, [filteredBills]);

  // A new search or filter starts from its newest result.
  useEffect(() => {
    setSelectedQuarter(null);
  }, [search, statusFilter]);

  // If the selected quarter has no bills left (deleted, moved or filtered out), show the closest
  // earlier one, or the oldest there is.
  const closestIndex = quarters.findIndex((key) => selectedQuarter === null || key <= selectedQuarter);
  const quarterIndex = closestIndex === -1 ? Math.max(quarters.length - 1, 0) : closestIndex;
  const currentQuarterKey = quarters[quarterIndex];
  const quarterBills = useMemo(
    () => (currentQuarterKey ? filteredBills.filter((bill) => quarterKey(bill.dueDate) === currentQuarterKey) : []),
    [filteredBills, currentQuarterKey]
  );

  function billName(id: string): string {
    return bills.find((bill) => bill.id === id)?.payee ?? "that bill";
  }

  function canChange(id: string): boolean {
    if (isStillSaving(id)) {
      setGridError(`The ${billName(id)} bill is still being saved. Try again in a moment.`);
      return false;
    }
    setGridError(null);
    return true;
  }

  function patch(id: string, field: string, value: string) {
    if (!canChange(id)) return;
    if (field === "amount") {
      updateBill.mutate({ id, patch: { amount: value === "" ? null : Number(value) } });
    } else if (field === "paidDate") {
      updateBill.mutate({ id, patch: { paidDate: value === "" ? null : value } });
    } else if (field === "paymentMethod") {
      updateBill.mutate({ id, patch: { paymentMethod: value === "" ? null : value } });
    } else {
      updateBill.mutate({ id, patch: { [field]: value } });
    }
  }

  const table = useReactTable({
    data: quarterBills,
    columns,
    // Without this, rows are keyed by position, so an open edit could land on a different bill
    // when rows are added, removed or re-sorted.
    getRowId: (bill) => bill.id,
    meta: {
      payeeOptions,
      paymentMethodOptions,
      addPayee: (name) => addPayee.mutate(name),
      addPaymentMethod: (name) => addPaymentMethod.mutate(name),
      patch,
      remove: (id) => {
        if (canChange(id)) deleteBill.mutate(id);
      },
    } satisfies GridMeta,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  function handleAdd() {
    setGridError(null);
    if (!draft.payee.trim()) {
      setGridError("Payee is required");
      return;
    }
    if (!draft.dueDate) {
      setGridError("Due date is required");
      return;
    }
    if (draft.amount !== "" && !isAmount(draft.amount)) {
      setGridError("Amount must be a number");
      return;
    }
    createBill.mutate({
      payee: draft.payee.trim(),
      paymentMethod: draft.paymentMethod === "" ? null : draft.paymentMethod,
      amount: draft.amount === "" ? null : Number(draft.amount),
      dueDate: draft.dueDate,
      paidDate: draft.paidDate === "" ? null : draft.paidDate,
      notes: draft.notes,
      repeat: draft.repeat === "" ? null : draft.repeat,
    });
    // Go to the quarter it landed in, or it would seem to vanish.
    setSelectedQuarter(quarterKey(draft.dueDate));
    setDraft(emptyDraft);
    setAddOpen(false);
  }

  const quarterPager = quarters.length > 0 && (
    <div className="grid-pager">
      <button
        className="btn-link"
        onClick={() => setSelectedQuarter(quarters[quarterIndex + 1])}
        disabled={quarterIndex >= quarters.length - 1}
      >
        Previous
      </button>
      <span>
        {formatQuarterLabel(currentQuarterKey)} ({quarterIndex + 1} of {quarters.length} quarters,{" "}
        {quarterBills.length} {quarterBills.length === 1 ? "bill" : "bills"})
      </span>
      <button
        className="btn-link"
        onClick={() => setSelectedQuarter(quarters[quarterIndex - 1])}
        disabled={quarterIndex <= 0}
      >
        Next
      </button>
    </div>
  );

  return (
    <div className="grid-wrapper">
      <div className="grid-toolbar">
        <input
          className="search-input"
          placeholder="Search payee…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="status-filter">
          {(["all", "unpaid", "paid"] as StatusFilter[]).map((status) => (
            <button
              key={status}
              className={`btn-chip${statusFilter === status ? " btn-chip-active" : ""}`}
              onClick={() => setStatusFilter(status)}
            >
              {status[0].toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>
        <select
          className="sort-select"
          aria-label="Sort bills"
          value={sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? "desc" : "asc"}` : ""}
          onChange={(e) => {
            const [id, direction] = e.target.value.split(":");
            setSorting([{ id, desc: direction === "desc" }]);
          }}
        >
          {!sorting[0] && <option value="">Unsorted</option>}
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`btn add-toggle ${addOpen ? "btn-secondary" : "btn-primary"}`}
          aria-expanded={addOpen}
          aria-controls="add-bill-form"
          onClick={() => setAddOpen((open) => !open)}
        >
          {addOpen ? "Close" : "+ New bill"}
        </button>
      </div>

      <div id="add-bill-form" className={`add-row${addOpen ? " add-row-open" : ""}`}>
        <div className="field">
          <label htmlFor="add-payee">Payee</label>
          <ComboSelect
            id="add-payee"
            label="Payee"
            value={draft.payee}
            options={payeeOptions}
            placeholder="Payee"
            onCommit={(v) => setDraft((d) => ({ ...d, payee: v }))}
            onAddOption={(v) => addPayee.mutate(v)}
          />
        </div>
        <div className="field">
          <label htmlFor="add-payment-method">Payment method</label>
          <ComboSelect
            id="add-payment-method"
            label="Payment method"
            value={draft.paymentMethod}
            options={paymentMethodOptions}
            placeholder="None"
            allowClear
            onCommit={(v) => setDraft((d) => ({ ...d, paymentMethod: v }))}
            onAddOption={(v) => addPaymentMethod.mutate(v)}
          />
        </div>
        <div className="field">
          <label htmlFor="add-amount">Amount</label>
          <input
            id="add-amount"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={draft.amount}
            onChange={(e) => setDraft({ ...draft, amount: sanitizeAmountInput(e.target.value) })}
          />
        </div>
        <div className="field">
          <label htmlFor="add-due-date">Due date</label>
          <DatePicker
            id="add-due-date"
            label="Due date"
            placeholder="Select date"
            required
            value={draft.dueDate}
            onCommit={(v) => setDraft((d) => ({ ...d, dueDate: v }))}
          />
        </div>
        <div className="field">
          <label htmlFor="add-paid-date">Paid date</label>
          <DatePicker
            id="add-paid-date"
            label="Paid date"
            placeholder="Unpaid"
            value={draft.paidDate}
            onCommit={(v) => setDraft((d) => ({ ...d, paidDate: v }))}
          />
        </div>
        <div className="field">
          <label htmlFor="add-notes">Notes</label>
          <input
            id="add-notes"
            placeholder="Notes"
            value={draft.notes}
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="add-repeat">Repeat</label>
          <select
            id="add-repeat"
            value={draft.repeat}
            onChange={(e) => setDraft({ ...draft, repeat: e.target.value as Frequency | "" })}
          >
            <option value="">Doesn't repeat</option>
            {Object.entries(FREQUENCY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <button className="btn btn-primary" onClick={handleAdd}>
            + Add bill
          </button>
        </div>
      </div>
      {gridError && (
        <div className="grid-inset">
          <p className="auth-error" role="alert">
            {gridError}
          </p>
        </div>
      )}

      {quarterPager}

      <div className="table-scroll">
      <table className="bills-table bill-cards">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  onClick={header.column.getToggleSortingHandler()}
                  className={header.column.getCanSort() ? "sortable" : ""}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                  {{ asc: " ▲", desc: " ▼" }[header.column.getIsSorted() as string] ?? ""}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className={censored ? "privacy-blur" : ""}>
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              className={isLatePaid(row.original) ? "row-late-paid" : isPastDue(row.original) ? "row-past-due" : ""}
            >
              {row.getVisibleCells().map((cell) => (
                <td
                  key={cell.id}
                  className={`col-${cell.column.id}`}
                  data-label={cell.column.columnDef.header as string}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
          {quarterBills.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="empty-state">
                {bills.length === 0 ? "No bills yet." : "No bills match your search or filter."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>

      {quarterPager}
    </div>
  );
}
