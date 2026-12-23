import { afterEach, describe, expect, it, vi } from "vitest";
import { hashViewerPassword, verifyViewerPassword, viewerCredentials } from "@/lib/auth/viewerPassword";

afterEach(() => vi.unstubAllEnvs());

describe("shared viewer credentials", () => {
  it("requires an explicitly configured username and well-formed verifier", () => {
    vi.stubEnv("LEDGER_VIEWER_USERNAME", "ledger");
    vi.stubEnv("LEDGER_VIEWER_PASSWORD_HASH", "plaintext-password");
    expect(viewerCredentials()).toBeNull();
  });

  it("accepts only the configured username and password, and salts each verifier", async () => {
    const password = "a local password fixture";
    const first = await hashViewerPassword(password);
    const second = await hashViewerPassword(password);
    expect(second).not.toBe(first);
    vi.stubEnv("LEDGER_VIEWER_USERNAME", "ledger");
    vi.stubEnv("LEDGER_VIEWER_PASSWORD_HASH", first);
    const config = viewerCredentials()!;
    expect(await verifyViewerPassword("ledger", password, config)).toBe(true);
    expect(await verifyViewerPassword("someone", password, config)).toBe(false);
    expect(await verifyViewerPassword("ledger", "wrong password", config)).toBe(false);
    vi.stubEnv("LEDGER_VIEWER_PASSWORD_HASH", second);
    expect(viewerCredentials()?.namespace).not.toBe(config.namespace);
  });
});
