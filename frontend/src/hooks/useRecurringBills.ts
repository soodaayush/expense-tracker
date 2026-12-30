import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteRecurringBill, fetchRecurringBills, updateRecurringBillAmount } from "../api/recurringBills";

export const RECURRING_BILLS_KEY = ["recurringBills"];

export function useRecurringBillsQuery() {
  return useQuery({ queryKey: RECURRING_BILLS_KEY, queryFn: fetchRecurringBills });
}

export function useUpdateRecurringBillAmount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: number | null }) => updateRecurringBillAmount(id, amount),
    onSettled: () => queryClient.invalidateQueries({ queryKey: RECURRING_BILLS_KEY }),
  });
}

export function useDeleteRecurringBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRecurringBill(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: RECURRING_BILLS_KEY }),
  });
}
