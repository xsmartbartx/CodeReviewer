import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db";
import { accounts, ownerAuditEvents, users } from "@/db/schema";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetEnvForTesting } from "@/lib/env";
import { createTestDb } from "./helpers/db";

// The platform owner: only a NEXORA sign-in whose Clerk user ID is pinned gets in; everyone
// else (and everyone while the pin is empty) gets a 404, and each owner view is recorded.
const jar = new Map<string, string>();
let claims: { userId: string | null; sessionId: string | null };
const getUser = vi.fn(async (id: string) => ({
  id,
  username: id,
  firstName: null,
  lastName: null,
  imageUrl: null,
  primaryEmailAddress: { emailAddress: `${id}@example.com` },
}));
class NotFound extends Error {}

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => claims,
  clerkClient: async () => ({ users: { getUser } }),
}));

const { currentViewer } = await import("@/lib/auth/viewer");
const { isPlatformOwner, ownerAccounts, ownerOverview, requireOwner } = await import("@/lib/owner");
const { default: OwnerPage } = await import("@/app/dashboard/owner/page");
const { default: OwnerAccountPage } = await import("@/app/dashboard/owner/[account]/page");

let database: Db;

function configure(pin: string) {
  process.env.CLERK_SECRET_KEY = "sk_test_x";
  process.env.CLERK_PUBLISHABLE_KEY = "pk_test_x";
  process.env.NEXORA_OWNER_USER_IDS = pin;
  resetEnvForTesting();
}

beforeEach(async () => {
  database = await createTestDb();
  jar.clear();
  claims = { userId: null, sessionId: null };
});
afterEach(() => {
  delete process.env.CLERK_SECRET_KEY;
  delete process.env.CLERK_PUBLISHABLE_KEY;
  delete process.env.NEXORA_OWNER_USER_IDS;
  resetEnvForTesting();
});

const signInNexora = (userId: string) => {
  claims = { userId, sessionId: `sess_${userId}` };
};

describe("platform owner", () => {
  it("is nobody while the pin is empty", async () => {
    configure("");
    signInNexora("user_owner");
    expect(isPlatformOwner(await currentViewer())).toBe(false);
    await expect(requireOwner()).rejects.toBeInstanceOf(NotFound);
  });

  it("is only the pinned NEXORA user", async () => {
    configure("user_owner");
    signInNexora("user_other");
    await expect(requireOwner()).rejects.toBeInstanceOf(NotFound);

    signInNexora("user_owner");
    expect((await requireOwner()).user.clerkUserId).toBe("user_owner");
  });

  it("is never a GitHub sign-in, whatever the pin", async () => {
    configure("user_owner");
    const [user] = await database.insert(users).values({ githubId: 7, login: "gh" }).returning();
    jar.set(SESSION_COOKIE, (await createSession(user!.id)).token);
    signInNexora("user_owner"); // a GitHub session wins over the NEXORA one
    await expect(requireOwner()).rejects.toBeInstanceOf(NotFound);
  });

  it("sees every account, and each view is recorded", async () => {
    configure("user_owner");
    signInNexora("user_owner");
    await database.insert(accounts).values([
      { githubAccountId: 1, login: "acme", installationId: 11 },
      { githubAccountId: 2, login: "globex", installationId: 12, nexoraOrgName: "Globex Ltd" },
    ]);

    expect((await ownerOverview()).accounts).toBe(2);
    expect((await ownerAccounts("", 0)).map((r) => r.account.login).sort()).toEqual(["acme", "globex"]);
    expect((await ownerAccounts("globex ltd", 0)).map((r) => r.account.login)).toEqual(["globex"]);

    await OwnerPage({ searchParams: Promise.resolve({ q: "acme" }) });
    await OwnerAccountPage({ params: Promise.resolve({ account: "ACME" }) });
    await expect(OwnerAccountPage({ params: Promise.resolve({ account: "missing" }) })).rejects.toBeInstanceOf(
      NotFound,
    );

    const events = await database.select().from(ownerAuditEvents);
    expect(events.map((e) => e.subject)).toEqual(["accounts q=acme", "account acme"]);
    expect(events.every((e) => e.clerkUserId === "user_owner" && e.action === "owner.viewed")).toBe(true);
    expect(events[1]?.accountId).not.toBeNull();
  });
});
