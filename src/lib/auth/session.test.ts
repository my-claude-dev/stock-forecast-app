import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionToken, isValidSessionToken } from "./session";

const SECRET = "test-secret";

describe("session tokens", () => {
  it("accepts a token it just issued", () => {
    const token = createSessionToken(SECRET);
    expect(isValidSessionToken(token, SECRET)).toBe(true);
  });

  it("rejects a token signed with a different secret", () => {
    const token = createSessionToken(SECRET);
    expect(isValidSessionToken(token, "other-secret")).toBe(false);
  });

  it("rejects a tampered payload", () => {
    const token = createSessionToken(SECRET);
    const [, signature] = token.split(".");
    const tamperedPayload = Buffer.from(JSON.stringify({ exp: Date.now() + 1e12 })).toString(
      "base64url",
    );

    expect(isValidSessionToken(`${tamperedPayload}.${signature}`, SECRET)).toBe(false);
  });

  it("rejects missing, empty, or malformed tokens", () => {
    expect(isValidSessionToken(undefined, SECRET)).toBe(false);
    expect(isValidSessionToken("", SECRET)).toBe(false);
    expect(isValidSessionToken("not-a-token", SECRET)).toBe(false);
  });

  describe("expiry", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("rejects a token once it has expired", () => {
      const token = createSessionToken(SECRET);
      expect(isValidSessionToken(token, SECRET)).toBe(true);

      vi.advanceTimersByTime(1000 * 60 * 60 * 24 * 91); // 91 days (past the 90-day session)

      expect(isValidSessionToken(token, SECRET)).toBe(false);
    });
  });
});
