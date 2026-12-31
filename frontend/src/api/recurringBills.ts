import { Bill, BillInput } from "../types/bill";
import { Frequency, RecurringBill } from "../types/recurringBill";
import { apiFetch } from "./client";

export async function fetchRecurringBills(): Promise<RecurringBill[]> {
  const data = await apiFetch<{ recurringBills: RecurringBill[] }>("/recurring-bills");
  return data.recurringBills;
}

export async function createRecurringBill(input: BillInput, frequency: Frequency): Promise<Bill> {
  const data = await apiFetch<{ bill: Bill }>("/recurring-bills", {
    method: "POST",
    body: JSON.stringify({ ...input, frequency }),
  });
  return data.bill;
}

export async function updateRecurringBillAmount(id: string, amount: number | null): Promise<void> {
  await apiFetch(`/recurring-bills/${id}`, { method: "PATCH", body: JSON.stringify({ amount }) });
}

export async function deleteRecurringBill(id: string): Promise<void> {
  await apiFetch(`/recurring-bills/${id}`, { method: "DELETE" });
}
