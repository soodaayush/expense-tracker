import { Frequency } from "../types/recurringBill";
import { formatDisplayDate, parseISODate } from "./dateUtils";

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: "Weekly",
  biweekly: "Every 2 weeks",
  monthly: "Monthly",
  yearly: "Yearly",
};

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

// e.g. "Monthly on the 3rd"
export function describeSchedule(frequency: Frequency, startDate: string): string {
  const label = FREQUENCY_LABELS[frequency];
  const date = parseISODate(startDate);
  if (!date) return label;
  if (frequency === "monthly") {
    const day = date.getDate();
    return `${label} on the ${ordinal(day)}${day > 28 ? " (or the month's last day)" : ""}`;
  }
  if (frequency === "yearly") return `${label} on ${formatDisplayDate(startDate).replace(/,? \d{4}$/, "")}`;
  return `${label} on ${new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(date)}`;
}
