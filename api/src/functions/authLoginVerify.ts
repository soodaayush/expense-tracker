import { app } from "@azure/functions";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { HttpError } from "../lib/errors";
import { withCookies } from "../lib/http";
import { clearChallengeCookie, createSessionCookie, readChallengeCookie } from "../lib/session";
import { getCredential, getUser, updateCredentialCounter } from "../lib/db";
import { verifyAuthentication } from "../lib/webauthn";
import { withErrors } from "../middleware/withAuth";

interface VerifyBody {
  response: AuthenticationResponseJSON;
}

app.http("authLoginVerify", {
  methods: ["POST"],
  route: "auth/login/verify",
  authLevel: "anonymous",
  handler: withErrors(async (request) => {
    const body = (await request.json().catch(() => null)) as VerifyBody | null;
    const credentialId = body?.response?.id;
    if (!body || typeof credentialId !== "string" || credentialId.length > 500) {
      throw new HttpError(400, "authentication_not_verified");
    }

    const challenge = readChallengeCookie(request);
    if (!challenge) throw new HttpError(400, "missing_or_expired_challenge");

    const credential = await getCredential(credentialId);
    if (!credential) throw new HttpError(401, "unknown_credential");
    if (!credential.userId) throw new HttpError(401, "credential_needs_migration");

    const result = await verifyAuthentication(body.response, challenge, credential);
    if (!result.verified) throw new HttpError(401, "authentication_not_verified");

    const [user] = await Promise.all([
      getUser(credential.userId),
      updateCredentialCounter(credential.credentialId, result.authenticationInfo.newCounter),
    ]);

    return withCookies({ status: 200, jsonBody: { verified: true } }, [
      clearChallengeCookie(),
      createSessionCookie(credential.userId, user?.displayName),
    ]);
  }),
});
