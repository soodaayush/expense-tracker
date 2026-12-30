import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { HttpRequest, HttpResponseInit } from "@azure/functions";

const gzipAsync = promisify(gzip);

// For responses that can get big: a few years of bills is hundreds of KB as plain JSON, and shrinks
// to about a tenth of that.
export async function compressedJson(request: HttpRequest, body: unknown): Promise<HttpResponseInit> {
  if (!/\bgzip\b/.test(request.headers.get("accept-encoding") ?? "")) return { status: 200, jsonBody: body };
  return {
    status: 200,
    headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", Vary: "Accept-Encoding" },
    body: await gzipAsync(JSON.stringify(body)),
  };
}

export function withCookies(body: HttpResponseInit, cookies: string[]): HttpResponseInit {
  return {
    ...body,
    headers: cookies.map((cookie) => ["Set-Cookie", cookie] as [string, string]),
  };
}
