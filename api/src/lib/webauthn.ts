import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type VerifiedAuthenticationResponse,
  type VerifiedRegistrationResponse,
} from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { CredentialRecord } from "./db";
import { HttpError } from "./errors";

export const RP_NAME = "Bill Tracker";

export function rpID(): string {
  const value = process.env.RP_ID;
  if (!value) throw new Error("RP_ID is not set");
  return value;
}

export function origin(): string {
  const value = process.env.ORIGIN;
  if (!value) throw new Error("ORIGIN is not set");
  return value;
}

const MAX_LABEL_LENGTH = 100;

// Account and device names are cut to size up front. Refusing them later would leave a passkey on
// the device for an account that was never saved.
export function cleanLabel(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  return [...raw.trim()].slice(0, MAX_LABEL_LENGTH).join("").trim() || undefined;
}

// The library throws on a bad or mismatched passkey response, which is the caller's problem, not a
// server error.
async function verify<T>(run: () => Promise<T>, failure: HttpError): Promise<T> {
  try {
    return await run();
  } catch (err) {
    console.warn("passkey check failed:", (err as Error).message);
    throw failure;
  }
}

export async function buildRegistrationOptions(opts: {
  userId: string;
  displayName?: string;
  excludeCredentials: CredentialRecord[];
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const name = opts.displayName?.trim() || "Bill Tracker account";
  return generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rpID(),
    userID: new TextEncoder().encode(opts.userId),
    userName: name,
    userDisplayName: name,
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "preferred",
    },
    excludeCredentials: opts.excludeCredentials.map((cred) => ({
      id: cred.credentialId,
      transports: cred.transports as AuthenticatorTransportFuture[] | undefined,
    })),
  });
}

export async function verifyRegistration(
  response: RegistrationResponseJSON,
  expectedChallenge: string
): Promise<VerifiedRegistrationResponse> {
  const expectedOrigin = origin();
  const expectedRPID = rpID();
  return verify(
    () => verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID }),
    new HttpError(400, "registration_not_verified")
  );
}

export async function buildAuthenticationOptions(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return generateAuthenticationOptions({
    rpID: rpID(),
    userVerification: "preferred",
  });
}

export async function verifyAuthentication(
  response: AuthenticationResponseJSON,
  expectedChallenge: string,
  credential: CredentialRecord
): Promise<VerifiedAuthenticationResponse> {
  const expectedOrigin = origin();
  const expectedRPID = rpID();
  return verify(
    () =>
      verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin,
        expectedRPID,
        credential: {
          id: credential.credentialId,
          publicKey: Buffer.from(credential.publicKey, "base64url"),
          counter: credential.counter,
          transports: credential.transports as AuthenticatorTransportFuture[] | undefined,
        },
      }),
    new HttpError(401, "authentication_not_verified")
  );
}
