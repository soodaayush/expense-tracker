import { app } from "@azure/functions";
import { checkName } from "../lib/csv";
import { HttpError } from "../lib/errors";
import { ensurePaymentMethodKnown, listPaymentMethods } from "../lib/db";
import { withAuth } from "../middleware/withAuth";

app.http("paymentMethodsCreate", {
  methods: ["POST"],
  route: "payment-methods",
  authLevel: "anonymous",
  handler: withAuth(async (request, _context, session) => {
    const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
    const checked = checkName(body?.name, "Name");
    if (!checked.ok) throw new HttpError(400, checked.message);
    const name = checked.value;

    await ensurePaymentMethodKnown(session.userId, name);
    const paymentMethods = await listPaymentMethods(session.userId);
    return { status: 201, jsonBody: { paymentMethods } };
  }),
});
