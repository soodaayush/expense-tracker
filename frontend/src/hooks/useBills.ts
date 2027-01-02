import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createBill, deleteBill, fetchBills, importBills, updateBill } from "../api/bills";
import { createRecurringBill } from "../api/recurringBills";
import { PAYEES_KEY } from "./usePayees";
import { PAYMENT_METHODS_KEY } from "./usePaymentMethods";
import { RECURRING_BILLS_KEY } from "./useRecurringBills";
import { Bill, BillInput, BillPatch, ImportResult } from "../types/bill";
import { Frequency } from "../types/recurringBill";

export const BILLS_KEY = ["bills"];

// Matches the server's MAX_IMPORT_ROWS backstop (api/src/functions/billsImport.ts) — large
// imports are split into requests this size so no single request can lag out or time out
// regardless of total row count.
export const IMPORT_CHUNK_SIZE = 500;

export interface ImportProgress {
  totalChunks: number;
  completedChunks: number;
  inserted: number;
  errors: ImportResult["errors"];
}

function chunkRows<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

export function useBillsQuery() {
  return useQuery({ queryKey: BILLS_KEY, queryFn: fetchBills });
}

// Saves to the same bill go out one at a time, so two quick edits can't arrive in the wrong order.
const saving = new Map<string, Promise<unknown>>();

function inOrder<T>(id: string, send: () => Promise<T>): Promise<T> {
  const run = (saving.get(id) ?? Promise.resolve()).then(send, send);
  saving.set(id, run);
  const done = () => {
    if (saving.get(id) === run) saving.delete(id);
  };
  run.then(done, done);
  return run;
}

let tempCount = 0;
const TEMP_PREFIX = "temp-";

// A new bill shows up right away, but can't be changed until the server has given it a real id.
export function isStillSaving(id: string): boolean {
  return id.startsWith(TEMP_PREFIX);
}

interface OptimisticOptions<TVariables> {
  mutationFn: (vars: TVariables) => Promise<Bill | void>;
  apply: (bills: Bill[], vars: TVariables, tempId: string) => Bill[];
  // Takes back only this change, since others may have been made after it.
  undo: (bills: Bill[], vars: TVariables, before: Bill[], tempId: string) => Bill[];
  onSaved?: (bills: Bill[], saved: Bill, tempId: string) => Bill[];
  invalidateNames?: boolean;
  onError?: (vars: TVariables, err: Error) => void;
}

function useOptimisticMutation<TVariables>(options: OptimisticOptions<TVariables>) {
  const queryClient = useQueryClient();
  // No cached bills means the user logged out mid-save, so don't put their data back.
  const update = (change: (bills: Bill[]) => Bill[]) =>
    queryClient.setQueryData<Bill[]>(BILLS_KEY, (current) => current && change(current));

  return useMutation({
    mutationKey: BILLS_KEY,
    mutationFn: options.mutationFn,
    onMutate: async (vars: TVariables) => {
      await queryClient.cancelQueries({ queryKey: BILLS_KEY });
      const before = queryClient.getQueryData<Bill[]>(BILLS_KEY) ?? [];
      const tempId = `${TEMP_PREFIX}${++tempCount}`;
      update((bills) => options.apply(bills, vars, tempId));
      return { before, tempId };
    },
    onSuccess: (saved, _vars, { tempId }) => {
      if (saved) update((bills) => options.onSaved?.(bills, saved, tempId) ?? bills);
    },
    // onError lives here rather than on each mutate() call because React Query only runs per-call
    // callbacks for the most recent call, which would hide failures during rapid edits.
    onError: (err, vars, context) => {
      if (context) update((bills) => options.undo(bills, vars, context.before, context.tempId));
      options.onError?.(vars, err);
    },
    onSettled: () => {
      // Reloading while another change is still being saved would briefly show the old values.
      if (queryClient.isMutating({ mutationKey: BILLS_KEY }) === 1) {
        queryClient.invalidateQueries({ queryKey: BILLS_KEY });
      }
      if (options.invalidateNames) {
        queryClient.invalidateQueries({ queryKey: PAYEES_KEY });
        queryClient.invalidateQueries({ queryKey: PAYMENT_METHODS_KEY });
      }
    },
  });
}

export type NewBill = BillInput & { repeat: Frequency | null };

export function useCreateBill(onError?: (input: NewBill, err: Error) => void) {
  const queryClient = useQueryClient();
  return useOptimisticMutation<NewBill>({
    mutationFn: async ({ repeat, ...input }) => {
      if (!repeat) return createBill(input);
      const bill = await createRecurringBill(input, repeat);
      queryClient.invalidateQueries({ queryKey: RECURRING_BILLS_KEY });
      return bill;
    },
    apply: (bills, { repeat: _repeat, ...input }, tempId) => [
      ...bills,
      {
        id: tempId,
        payeeId: tempId,
        paymentMethodId: tempId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...input,
      },
    ],
    undo: (bills, _input, _before, tempId) => bills.filter((bill) => bill.id !== tempId),
    onSaved: (bills, saved, tempId) => bills.map((bill) => (bill.id === tempId ? saved : bill)),
    invalidateNames: true,
    onError,
  });
}

interface BillEdit {
  id: string;
  patch: BillPatch;
}

function undoEdit(bill: Bill, patch: BillPatch, before: Bill): Bill {
  const undone: Bill = { ...bill };
  for (const field of Object.keys(patch) as (keyof BillPatch)[]) {
    // Leave it alone if it has been edited again since.
    if (bill[field] === patch[field]) Object.assign(undone, { [field]: before[field] });
  }
  return undone;
}

export function useUpdateBill(onError?: (vars: BillEdit, err: Error) => void) {
  return useOptimisticMutation<BillEdit>({
    mutationFn: ({ id, patch }) => inOrder(id, () => updateBill(id, patch)),
    apply: (bills, { id, patch }) => bills.map((bill) => (bill.id === id ? { ...bill, ...patch } : bill)),
    undo: (bills, { id, patch }, before) => {
      const original = before.find((bill) => bill.id === id);
      return original ? bills.map((bill) => (bill.id === id ? undoEdit(bill, patch, original) : bill)) : bills;
    },
    invalidateNames: true,
    onError,
  });
}

export function useDeleteBill(onError?: (id: string, err: Error) => void) {
  return useOptimisticMutation<string>({
    mutationFn: (id) => inOrder(id, () => deleteBill(id)),
    apply: (bills, id) => bills.filter((bill) => bill.id !== id),
    undo: (bills, id, before) => {
      const original = before.find((bill) => bill.id === id);
      return original && !bills.some((bill) => bill.id === id) ? [...bills, original] : bills;
    },
    onError,
  });
}

// Sends large imports as a sequence of small requests instead of one all-or-nothing request —
// this is what fixed the prod incident where a single 10k-row import lagged out mid-request and
// silently lost whatever hadn't been processed yet, with the client never receiving a response.
// Splitting into chunks bounds each request's duration regardless of total row count, and
// `progress.completedChunks` lets a caller resume from exactly where a failed attempt stopped
// instead of resending already-committed rows.
export function useImportBills() {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<ImportProgress | null>(null);

  const mutation = useMutation({
    mutationFn: async (rows: BillInput[]) => {
      const chunks = chunkRows(rows, IMPORT_CHUNK_SIZE);
      const result: ImportResult = { inserted: 0, errors: [] };
      setProgress({ totalChunks: chunks.length, completedChunks: 0, inserted: 0, errors: [] });

      for (let i = 0; i < chunks.length; i++) {
        const offset = i * IMPORT_CHUNK_SIZE;
        const chunkResult = await importBills(chunks[i]);
        result.inserted += chunkResult.inserted;
        result.errors.push(...chunkResult.errors.map((e) => ({ ...e, rowIndex: e.rowIndex + offset })));
        setProgress({ totalChunks: chunks.length, completedChunks: i + 1, inserted: result.inserted, errors: result.errors });
      }
      return result;
    },
    onSettled: () => {
      // Invalidate on both success and failure — a failed attempt may still have committed
      // some earlier chunks, and the grid should reflect that.
      queryClient.invalidateQueries({ queryKey: BILLS_KEY });
      queryClient.invalidateQueries({ queryKey: PAYEES_KEY });
      queryClient.invalidateQueries({ queryKey: PAYMENT_METHODS_KEY });
    },
  });

  return { ...mutation, progress };
}
