import { app } from "@azure/functions";
import { updateRecurringBillAmount } from "../lib/db";
import { HttpError } from "../lib/errors";
import { validateRecurringAmount } from "../lib/recurring";
import { withAuth } from "../middleware/withAuth";

app.http("recurringBillsUpdate", {
  methods: ["PATCH"],
  route: "recurring-bills/{id}",
  authLevel: "anonymous",
  handler: withAuth(async (request, _context, session) => {
    const id = request.params.id;
    if (!id) throw new HttpError(400, "missing_id");

    const validation = validateRecurringAmount(await request.json().catch(() => null));
    if (!validation.ok) throw new HttpError(400, validation.message);

    try {
      await updateRecurringBillAmount(session.userId, id, validation.amount);
      return { status: 200, jsonBody: { ok: true } };
    } catch (err) {
      if ((err as { statusCode?: number })?.statusCode === 404) throw new HttpError(404, "recurring_bill_not_found");
      throw err;
    }
  }),
});
