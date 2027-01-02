import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "./App";
import { IDLE_TIMEOUT_MS } from "./lib/idle";
import { Bill } from "./types/bill";
import { RecurringBill } from "./types/recurringBill";

vi.mock("@simplewebauthn/browser", () => ({ startAuthentication: async () => ({}), startRegistration: async () => ({}) }));

let user: string | null;
let nextLogin: string;
let failWrites: boolean;
let writeDelays: number[];
let bills: Record<string, Bill[]>;
let payees: string[];
let recurring: RecurringBill[];
let storage: Map<string, string>;
let writes: { method: string; url: string; body: Partial<Bill> }[];

function bill(owner: string, n: number): Bill {
  return {
    id: `${owner}${n}`, payeeId: `p${n}`, payee: `${owner}-payee${n}`, paymentMethodId: null, paymentMethod: null,
    amount: n * 10, dueDate: `2026-12-0${n}`, paidDate: null, notes: `${owner}-note${n}`, createdAt: "", updatedAt: "",
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  await new Promise((resolve) => setTimeout(resolve, 20));
  const method = init?.method ?? "GET";
  if (url === "/api/auth/session") return json({ authenticated: user !== null });
  if (url === "/api/auth/logout") { user = null; return json({ ok: true }); }
  if (url === "/api/auth/login/options") return json({});
  if (url === "/api/auth/login/verify") { user = nextLogin; return json({ verified: true }); }
  if (url === "/api/notifications/preferences") {
    return json({ preferences: { email: null, enabled: false, leadDays: 3, sendHour: 9, sendMinute: 0, timeZone: "America/Halifax" } });
  }
  if (url === "/api/payees") return json({ payees: payees.map((name, i) => ({ id: `p${i + 1}`, name })) });
  if (url === "/api/payment-methods") return json({ paymentMethods: [] });
  if (url.startsWith("/api/recurring-bills")) {
    if (method === "GET") return json({ recurringBills: recurring });
    writes.push({ method, url, body: init?.body ? JSON.parse(init.body as string) : {} });
    if (failWrites) return json({ error: "internal_error" }, 500);
    if (method === "DELETE") recurring = [];
    return json({ ok: true });
  }
  if (!url.startsWith("/api/bills")) throw new Error(`unexpected request: ${method} ${url}`);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (method === "GET") return json({ bills: bills[user] });
  const body = init?.body ? JSON.parse(init.body as string) : {};
  writes.push({ method, url, body });
  if (writeDelays.length > 0) await new Promise((resolve) => setTimeout(resolve, writeDelays.shift()));
  if (failWrites) return json({ error: "internal_error" }, 500);
  const id = url.split("/").pop()!;
  if (method === "PATCH") bills[user] = bills[user].map((b) => (b.id === id ? { ...b, ...body } : b));
  if (method === "DELETE") bills[user] = bills[user].filter((b) => b.id !== id);
  return json({ ok: true });
}

beforeEach(() => {
  user = "A";
  nextLogin = "B";
  failWrites = false;
  writeDelays = [];
  bills = { A: [bill("A", 1), bill("A", 2)], B: [bill("B", 1)] };
  writes = [];
  recurring = [];
  payees = ["A-payee1"];
  vi.stubGlobal("fetch", fakeFetch);
  // Newer Node versions define their own unusable localStorage, which hides jsdom's.
  storage = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByText("A-note1");
}

const settle = (ms = 150) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const notesInput = () => screen.getByLabelText<HTMLInputElement>("Notes", { selector: ".cell-input" });

function editNote(from: string, to: string) {
  fireEvent.click(screen.getByText(from));
  fireEvent.change(notesInput(), { target: { value: to } });
}

async function logInAsNextUser() {
  fireEvent.click(await screen.findByText("Log in with passkey"));
  // Whatever appears first must already be B's: even a flash of A's cached bills is a leak.
  expect((await screen.findByText(/^[AB]-note1$/)).textContent).toBe("B-note1");
}

test("the next account doesn't see the previous one's bills after logout", async () => {
  await openApp();
  fireEvent.click(screen.getByText(/^Menu/));
  fireEvent.click(await screen.findByText("Log out"));
  await logInAsNextUser();
});

test("the next account doesn't see the previous one's bills after an idle logout", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await openApp();
  await act(() => vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS));
  await logInAsNextUser();
});

test("coming back to a closed tab after the idle limit needs a new login", async () => {
  storage.set("lastActiveAt", String(Date.now() - IDLE_TIMEOUT_MS));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByText("Log in with passkey");
  expect(user).toBeNull(); // the server session ended too
  await logInAsNextUser();
});

test("coming back to a closed tab sooner stays signed in", async () => {
  storage.set("lastActiveAt", String(Date.now() - IDLE_TIMEOUT_MS + 60_000));
  await openApp();
  await settle();
  expect(user).toBe("A");
});

test("being active in another tab keeps this one signed in", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await openApp();
  await act(() => vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS - 60_000));
  storage.set("lastActiveAt", String(Date.now()));
  await act(() => vi.advanceTimersByTimeAsync(120_000));
  expect(screen.getByText("A-note1")).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS));
  await screen.findByText("Log in with passkey");
});

test("an edit in progress survives another save finishing", async () => {
  await openApp();
  editNote("A-note1", "first");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  editNote("A-note2", "still typing");
  await settle();
  expect(notesInput().value).toBe("still typing");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  await settle();
  expect(bills.A.map((b) => b.notes)).toEqual(["first", "still typing"]);
});

test("an edit stays with its bill when the rows above it change", async () => {
  await openApp();
  // Newest first, so A2 is above A1 and deleting it shifts A1 up a row.
  fireEvent.click(screen.getAllByLabelText("Delete row")[0]);
  fireEvent.click(screen.getByText("Confirm"));
  editNote("A-note1", "for bill one");
  await settle();
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  await settle();
  expect(bills.A).toMatchObject([{ id: "A1", notes: "for bill one" }]);
});

test("a failed edit is undone and explained", async () => {
  await openApp();
  failWrites = true;
  editNote("A-note1", "lost");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  expect((await screen.findByRole("alert")).textContent).toContain("Couldn't save your change to A-payee1");
  expect(screen.getByText("A-note1")).toBeTruthy();
});

test("a gateway timeout while loading is explained", async () => {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
    url === "/api/bills" ? new Response("Backend call failure", { status: 500 }) : fakeFetch(url, init)
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
  expect((await screen.findByText(/Failed to load bills/)).textContent).toContain("database may be waking up");
});

async function fillInMonthlyBill() {
  fireEvent.click(screen.getAllByLabelText("Payee")[0]);
  fireEvent.click(await screen.findByRole("button", { name: "A-payee1" }));
  fireEvent.click(screen.getByText("Select date"));
  fireEvent.click(await screen.findByRole("button", { name: "Today" }));
  fireEvent.change(screen.getByLabelText("Repeat"), { target: { value: "monthly" } });
  fireEvent.click(screen.getByText("+ Add bill"));
}

test("adding a repeating bill creates a schedule and resets the form", async () => {
  await openApp();
  await fillInMonthlyBill();
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({ method: "POST", url: "/api/recurring-bills", body: { payee: "A-payee1", frequency: "monthly" } });
  expect(screen.getByLabelText<HTMLSelectElement>("Repeat").value).toBe("");
});

test("a repeating bill that fails to save keeps its repeat setting", async () => {
  await openApp();
  failWrites = true;
  await fillInMonthlyBill();
  await screen.findByRole("alert");
  expect(screen.getByLabelText<HTMLSelectElement>("Repeat").value).toBe("monthly");
});

test("a recurring bill can be repriced and stopped", async () => {
  recurring = [
    { id: "r1", payee: "Claude", paymentMethod: null, amount: 20, notes: "", frequency: "monthly", startDate: "2027-01-03", nextDueDate: "2027-02-03" },
  ];
  await openApp();
  fireEvent.click(screen.getByText(/^Menu/));
  fireEvent.click(await screen.findByText("Recurring Bills"));
  await screen.findByText("Monthly on the 3rd");
  fireEvent.click(screen.getByText("$20.00"));
  const amount = screen.getByLabelText("Amount for Claude");
  fireEvent.change(amount, { target: { value: "25" } });
  fireEvent.keyDown(amount, { key: "Enter" });
  await waitFor(() => expect(writes[0]).toEqual({ method: "PATCH", url: "/api/recurring-bills/r1", body: { amount: 25 } }));
  fireEvent.click(screen.getByText("Stop"));
  fireEvent.click(screen.getByText("Confirm"));
  await screen.findByText("No recurring bills yet.");
});

test("a failed add is explained and keeps what was typed", async () => {
  await openApp();
  failWrites = true;
  fireEvent.click(screen.getAllByLabelText("Payee")[0]);
  fireEvent.click(await screen.findByRole("button", { name: "A-payee1" }));
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "12.34" } });
  fireEvent.click(screen.getByText("Select date"));
  fireEvent.click(await screen.findByRole("button", { name: "Today" }));
  fireEvent.click(screen.getByText("+ Add bill"));
  expect((await screen.findByRole("alert")).textContent).toContain("Couldn't add the A-payee1 bill");
  await waitFor(() => expect(screen.getByPlaceholderText<HTMLInputElement>("0.00").value).toBe("12.34"));
});

test("marking a bill paid in the evening records the local date", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-12-30T01:00:00Z") });
  await openApp();
  fireEvent.click(screen.getAllByText("Mark paid")[0]);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].body).toEqual({ paidDate: "2026-12-29" });
});

test("the sort list for phones reorders the bills", async () => {
  await openApp();
  const notes = () => screen.getAllByText(/^A-note/).map((el) => el.textContent);
  expect(notes()).toEqual(["A-note2", "A-note1"]);
  fireEvent.change(screen.getByLabelText("Sort bills"), { target: { value: "dueDate:asc" } });
  expect(notes()).toEqual(["A-note1", "A-note2"]);
});

test("the add form for phones closes after adding, and reopens if that fails", async () => {
  await openApp();
  failWrites = true;
  fireEvent.click(screen.getByText("+ New bill"));
  fireEvent.click(screen.getAllByLabelText("Payee")[0]);
  fireEvent.click(await screen.findByRole("button", { name: "A-payee1" }));
  fireEvent.click(screen.getByText("Select date"));
  fireEvent.click(await screen.findByRole("button", { name: "Today" }));
  fireEvent.click(screen.getByText("+ Add bill"));
  expect(screen.getByText("+ New bill").getAttribute("aria-expanded")).toBe("false");
  await screen.findByRole("alert");
  expect(screen.getByText("Close").getAttribute("aria-expanded")).toBe("true");
});

function openPayee(name: string) {
  fireEvent.click(screen.getByText(name, { selector: ".cell-display" }));
  return screen.getByLabelText<HTMLInputElement>("Payee", { selector: ".cell-input" });
}

test("opening a payee and pressing Enter changes nothing", async () => {
  payees = ["Car A-payee1", "A-payee1"];
  await openApp();
  fireEvent.keyDown(openPayee("A-payee1"), { key: "Enter" });
  await settle();
  expect(writes).toEqual([]);
});

test("Enter picks an exact match or a name starting with what was typed, not one containing it", async () => {
  payees = ["Car Rent", "Rent", "Water Co"];
  await openApp();
  let input = openPayee("A-payee1");
  fireEvent.change(input, { target: { value: "rent" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(writes[0].body).toEqual({ payee: "Rent" }));
  input = openPayee("A-payee2");
  fireEvent.change(input, { target: { value: "wat" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(writes[1].body).toEqual({ payee: "Water Co" }));
});

test("tabbing out of a payee saves it once and closes the list", async () => {
  payees = ["Rent", "Rental car"];
  await openApp();
  const input = openPayee("A-payee1");
  fireEvent.change(input, { target: { value: "Rent" } });
  fireEvent.blur(input, { relatedTarget: screen.getByPlaceholderText("Search payee…") });
  await settle();
  expect(writes.map((w) => w.body)).toEqual([{ payee: "Rent" }]);
  expect(screen.queryByText("Rental car")).toBeNull();
});

test("a lone minus sign doesn't erase the amount", async () => {
  await openApp();
  fireEvent.click(screen.getByText("$10.00", { selector: ".cell-display" }));
  const input = screen.getByLabelText("Amount", { selector: ".cell-input" });
  fireEvent.change(input, { target: { value: "-" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await settle();
  expect(writes).toEqual([]);
  expect(screen.getByText("$10.00", { selector: ".cell-display" })).toBeTruthy();
});

test("a due date can't be cleared", async () => {
  await openApp();
  fireEvent.click(screen.getAllByLabelText("Due date").pop()!);
  await screen.findByRole("button", { name: "Today" });
  expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
});

test("amounts sort as numbers when some bills don't have one", async () => {
  bills.A = [9, 100, null, 20].map((amount, i) => ({ ...bill("A", i + 1), amount }));
  await openApp();
  const notes = () => screen.getAllByText(/^A-note/).map((el) => el.textContent);
  fireEvent.change(screen.getByLabelText("Sort bills"), { target: { value: "amount:desc" } });
  expect(notes()).toEqual(["A-note2", "A-note4", "A-note1", "A-note3"]);
  fireEvent.change(screen.getByLabelText("Sort bills"), { target: { value: "amount:asc" } });
  expect(notes()).toEqual(["A-note1", "A-note4", "A-note2", "A-note3"]);
});

test("two quick edits to one bill are saved in order", async () => {
  await openApp();
  writeDelays = [200, 0];
  editNote("A-note1", "first");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  await screen.findByText("first");
  editNote("first", "second");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  await settle(100);
  expect(screen.getByText("second")).toBeTruthy();
  await settle(400);
  expect(bills.A[0].notes).toBe("second");
  expect(screen.getByText("second")).toBeTruthy();
});

test("a failed edit doesn't undo another one made after it", async () => {
  await openApp();
  writeDelays = [50, 300];
  failWrites = true;
  editNote("A-note1", "fails");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  editNote("A-note2", "works");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  await screen.findByRole("alert");
  failWrites = false;
  expect(screen.getByText("A-note1")).toBeTruthy();
  expect(screen.getByText("works")).toBeTruthy();
  await settle(400);
  expect(bills.A[1].notes).toBe("works");
});

test("a bill that is still being added can't be changed yet", async () => {
  await openApp();
  writeDelays = [300];
  fireEvent.click(screen.getAllByLabelText("Payee")[0]);
  fireEvent.click(await screen.findByRole("button", { name: "A-payee1" }));
  fireEvent.click(screen.getByText("Select date"));
  fireEvent.click(await screen.findByRole("button", { name: "Today" }));
  fireEvent.click(screen.getByText("+ Add bill"));
  await settle(50);
  fireEvent.click(screen.getAllByText("Mark paid")[0]); // the newest
  expect((await screen.findByRole("alert")).textContent).toContain("still being saved");
  expect(writes).toHaveLength(1);
});

test("the quarter being viewed stays put when a newer one appears", async () => {
  bills.A = [{ ...bill("A", 1), dueDate: "2026-02-01" }, { ...bill("A", 2), dueDate: "2026-05-01" }];
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByText("A-note2");
  fireEvent.click(screen.getAllByText("Previous")[0]);
  await screen.findByText("A-note1");
  bills.A = [...bills.A, { ...bill("A", 3), dueDate: "2026-08-01" }];
  await act(() => queryClient.invalidateQueries({ queryKey: ["bills"] }));
  await waitFor(() => expect(document.querySelector(".grid-pager")?.textContent).toContain("Q1 2026 (3 of 3 quarters"));
  expect(screen.getByText("A-note1")).toBeTruthy();
});

test("a search with no matches doesn't claim there are no bills", async () => {
  await openApp();
  fireEvent.change(screen.getByPlaceholderText("Search payee…"), { target: { value: "zzz" } });
  expect(screen.getByText("No bills match your search or filter.")).toBeTruthy();
});

test("a session that ends while the app is open goes to the login page", async () => {
  await openApp();
  user = null;
  editNote("A-note1", "too late");
  fireEvent.keyDown(notesInput(), { key: "Enter" });
  await screen.findByText("Log in with passkey");
  await logInAsNextUser();
});

test("switching accounts in another tab switches this one", async () => {
  await openApp();
  user = "B";
  window.dispatchEvent(new StorageEvent("storage", { key: "sessionChangedAt" }));
  await screen.findByText("B-note1");
  expect(screen.queryByText("A-note1")).toBeNull();
});

test("a new user's reminders default to their own time zone", async () => {
  await openApp();
  fireEvent.click(screen.getByText("Notifications"));
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
  expect((await screen.findByLabelText<HTMLSelectElement>("Time zone")).value).toBe(own);
  fireEvent.change(screen.getByLabelText("Remind me this many days before"), { target: { value: "14" } });
  expect(screen.getByText(/only added a week ahead/)).toBeTruthy();
});

test("changing the filter or search from an older quarter doesn't crash", async () => {
  bills.A = [
    { ...bill("A", 1), dueDate: "2026-12-01" },
    { ...bill("A", 2), dueDate: "2026-08-01", paidDate: "2026-08-01" },
    { ...bill("A", 3), dueDate: "2026-05-01", paidDate: "2026-05-01" },
  ];
  await openApp();
  // Each paid row has a "Paid" button too; the filter comes first.
  const filter = (name: string) => screen.getAllByRole("button", { name })[0];
  const goBack = () => fireEvent.click(screen.getAllByText("Previous")[0]);

  goBack();
  goBack();
  fireEvent.click(filter("Unpaid"));
  expect(screen.getByText("A-note1")).toBeTruthy();

  fireEvent.click(filter("All"));
  goBack();
  goBack();
  fireEvent.click(filter("Paid"));
  expect(screen.getByText("A-note2")).toBeTruthy();

  fireEvent.click(filter("All"));
  goBack();
  fireEvent.change(screen.getByPlaceholderText(/Search payee/), { target: { value: "payee1" } });
  expect(screen.getByText("A-note1")).toBeTruthy();
});
