import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyCredentials } from "./credentials";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("verifyCredentials", () => {
  it("accepts the exact configured username and password", () => {
    vi.stubEnv("BASIC_AUTH_USER", "alice");
    vi.stubEnv("BASIC_AUTH_PASSWORD", "s3cret!");

    expect(verifyCredentials("alice", "s3cret!")).toBe(true);
  });

  it("rejects a wrong username or password", () => {
    vi.stubEnv("BASIC_AUTH_USER", "alice");
    vi.stubEnv("BASIC_AUTH_PASSWORD", "s3cret!");

    expect(verifyCredentials("bob", "s3cret!")).toBe(false);
    expect(verifyCredentials("alice", "wrong")).toBe(false);
  });

  it("fails closed when the credentials are not configured", () => {
    vi.stubEnv("BASIC_AUTH_USER", "");
    vi.stubEnv("BASIC_AUTH_PASSWORD", "");

    expect(verifyCredentials("anything", "anything")).toBe(false);
  });
});
