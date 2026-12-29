import { app } from "@azure/functions";
import { deleteRecurringBill } from "../lib/db";
import { HttpError } from "../lib/errors";
import { withAuth } from "../middleware/withAuth";

app.http("recurringBillsDelete", {
  methods: ["DELETE"],
  route: "recurring-bills/{id}",
  authLevel: "anonymous",
  handler: withAuth(async (request, _context, session) => {
    const id = request.params.id;
    if (!id) throw new HttpError(400, "missing_id");

    try {
      await deleteRecurringBill(session.userId, id);
      return { status: 200, jsonBody: { ok: true } };
    } catch (err) {
      if ((err as { statusCode?: number })?.statusCode === 404) throw new HttpError(404, "recurring_bill_not_found");
      throw err;
    }
  }),
});
