import { HttpHandler, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { errorResponse } from "../lib/errors";
import { SessionPayload, verifySessionCookie } from "../lib/session";

const ID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type AuthedHandler = (
  request: HttpRequest,
  context: InvocationContext,
  session: SessionPayload
) => Promise<HttpResponseInit>;

export function withAuth(handler: AuthedHandler): HttpHandler {
  return async (request, context) => {
    try {
      const session = await verifySessionCookie(request);
      if (!session) {
        return { status: 401, jsonBody: { error: "unauthorized" } };
      }
      // Every id is a GUID. Anything else can't exist, and the SQL driver would throw on it.
      const id = request.params.id;
      if (id !== undefined && !ID_RE.test(id)) {
        return { status: 404, jsonBody: { error: "not_found" } };
      }
      return await handler(request, context, session);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function withErrors(handler: HttpHandler): HttpHandler {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
