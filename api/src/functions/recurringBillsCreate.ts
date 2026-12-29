import { app } from "@azure/functions";
import { createRecurringBill } from "../lib/db";
import { HttpError } from "../lib/errors";
import { validateRecurringBill } from "../lib/recurring";
import { withAuth } from "../middleware/withAuth";

app.http("recurringBillsCreate", {
  methods: ["POST"],
  route: "recurring-bills",
  authLevel: "anonymous",
  handler: withAuth(async (request, _context, session) => {
    const validation = validateRecurringBill(await request.json().catch(() => null));
    if (!validation.ok) throw new HttpError(400, validation.message);

    const bill = await createRecurringBill(session.userId, validation.bill, validation.frequency);
    return { status: 201, jsonBody: { bill } };
  }),
});
