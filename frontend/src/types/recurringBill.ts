export type Frequency = "weekly" | "biweekly" | "monthly" | "yearly";

export interface RecurringBill {
  id: string;
  payee: string;
  paymentMethod: string | null;
  amount: number | null;
  notes: string;
  frequency: Frequency;
  startDate: string;
  nextDueDate: string; // due date of the next bill that hasn't been added yet
}
