import { NextRequest, type NextFetchEvent } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetEnvForTesting } from "@/lib/env";

// The real Clerk middleware, not a mock: it reads its keys when it is first imported.
const KEYS = {
  CLERK_SECRET_KEY: "sk_test_madeup",
  CLERK_PUBLISHABLE_KEY: `pk_test_${btoa("example.clerk.accounts.dev$")}`,
};

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTesting();
});

async function visit(path: string) {
  const { default: proxy } = await import("@/proxy");
  return proxy(new NextRequest(`http://localhost:3000${path}`), {} as NextFetchEvent);
}

it("lets signed-out visitors through with only the two Clerk keys set", async () => {
  for (const [name, value] of Object.entries(KEYS)) vi.stubEnv(name, value);
  vi.stubEnv("CLERK_ENCRYPTION_KEY", undefined);
  const response = await visit("/pricing");
  expect(response?.status).toBe(200);
  expect(response?.headers.get("x-clerk-auth-status")).toBe("signed-out");
  expect(response?.headers.get("location")).toBeNull();
});

it("does nothing without the Clerk keys", async () => {
  const response = await visit("/pricing");
  expect(response?.headers.get("x-middleware-next")).toBe("1");
});
