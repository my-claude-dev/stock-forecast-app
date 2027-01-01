import { timingSafeEqual } from "node:crypto";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);

  if (bufA.length !== bufB.length) {
    // Still run a timingSafeEqual of matching length so a length mismatch
    // doesn't return faster than a full comparison would.
    timingSafeEqual(bufA, bufA);
    return false;
  }

  return timingSafeEqual(bufA, bufB);
}

/**
 * Checks a submitted username/password against BASIC_AUTH_USER /
 * BASIC_AUTH_PASSWORD (env var names kept from the app's original Basic
 * Auth gate — see session.ts for why it's no longer delivered that way).
 * Fails closed: without both configured, nothing is accepted.
 */
export function verifyCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.BASIC_AUTH_USER;
  const expectedPassword = process.env.BASIC_AUTH_PASSWORD;

  if (!expectedUser || !expectedPassword) {
    return false;
  }

  return safeCompare(username, expectedUser) && safeCompare(password, expectedPassword);
}
