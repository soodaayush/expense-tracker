import { app } from "@azure/functions";
import { randomUUID } from "node:crypto";
import { withCookies } from "../lib/http";
import { createPendingSignupCookie } from "../lib/session";
import { buildRegistrationOptions, cleanLabel } from "../lib/webauthn";
import { withErrors } from "../middleware/withAuth";

app.http("authSignupOptions", {
  methods: ["POST"],
  route: "auth/signup/options",
  authLevel: "anonymous",
  handler: withErrors(async (request) => {
    const body = (await request.json().catch(() => null)) as { displayName?: unknown } | null;
    const displayName = cleanLabel(body?.displayName);
    const userId = randomUUID();

    const options = await buildRegistrationOptions({
      userId,
      displayName,
      excludeCredentials: [],
    });

    return withCookies({ status: 200, jsonBody: options }, [
      createPendingSignupCookie({ challenge: options.challenge, userId, displayName }),
    ]);
  }),
});
