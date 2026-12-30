import { app } from "@azure/functions";
import { listBills } from "../lib/db";
import { compressedJson } from "../lib/http";
import { withAuth } from "../middleware/withAuth";

app.http("billsList", {
  methods: ["GET"],
  route: "bills",
  authLevel: "anonymous",
  handler: withAuth(async (request, _context, session) => {
    const bills = await listBills(session.userId);
    return compressedJson(request, { bills });
  }),
});
