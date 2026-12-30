import { app } from "@azure/functions";
import { listRecurringBills } from "../lib/db";
import { withAuth } from "../middleware/withAuth";

app.http("recurringBillsList", {
  methods: ["GET"],
  route: "recurring-bills",
  authLevel: "anonymous",
  handler: withAuth(async (_request, _context, session) => {
    return { status: 200, jsonBody: { recurringBills: await listRecurringBills(session.userId) } };
  }),
});
