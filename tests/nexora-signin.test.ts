import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db";
import { accounts, memberships, nexoraLinkRequests, sessions, users } from "@/db/schema";
import { createSession, hashToken, SESSION_COOKIE } from "@/lib/auth/session";
import { resetEnvForTesting } from "@/lib/env";
import { LINK_COOKIE } from "@/lib/nexora/link";
import { createTestDb } from "./helpers/db";

// The request's cookies and Clerk's view of it, set per test.
const jar = new Map<string, string>();
let claims: { userId: string | null; sessionId: string | null; orgId?: string | null; orgRole?: string | null };
const getUser = vi.fn(async (id: string) => ({
  id,
  username: "ada",
  firstName: "Ada",
  lastName: "Lovelace",
  imageUrl: "https://img.test/ada.png",
  primaryEmailAddress: { emailAddress: "ada@example.com" },
}));
const revokeSession = vi.fn(async (id: string) => ({ id }));
const auth = vi.fn(async () => claims);

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: () => auth(),
  clerkClient: async () => ({ users: { getUser }, sessions: { revokeSession } }),
}));

const { currentViewer, isOrgAdmin } = await import("@/lib/auth/viewer");
const { accountsForViewer, viewerCanAccess, accountForViewer } = await import("@/lib/dashboard");
const { unlinkNexora } = await import("@/app/dashboard/actions");
const { GET: continueLink } = await import("@/app/api/nexora/link/continue/route");
const { POST: logout } = await import("@/app/api/auth/logout/route");

const ORG = "org_2abcdefghijkl";
const OTHER_ORG = "org_2zyxwvutsrqpo";
let database: Db;

function enableClerk() {
  process.env.CLERK_SECRET_KEY = "sk_test_x";
  process.env.CLERK_PUBLISHABLE_KEY = "pk_test_x";
  resetEnvForTesting();
}

beforeEach(async () => {
  database = await createTestDb();
  jar.clear();
  claims = { userId: null, sessionId: null };
  auth.mockClear();
  getUser.mockClear();
  revokeSession.mockClear();
  enableClerk();
});
afterEach(() => {
  delete process.env.CLERK_SECRET_KEY;
  delete process.env.CLERK_PUBLISHABLE_KEY;
  resetEnvForTesting();
});

async function seed() {
  const [linked, otherOrgs, unlinked] = await database
    .insert(accounts)
    .values([
      { githubAccountId: 10, login: "acme", installationId: 1, nexoraOrgId: ORG, installerGithubId: 42 },
      { githubAccountId: 11, login: "globex", installationId: 2, nexoraOrgId: OTHER_ORG },
      { githubAccountId: 12, login: "initech", installationId: 3 },
    ])
    .returning();
  return { linked: linked!, otherOrgs: otherOrgs!, unlinked: unlinked! };
}

async function signInWithGitHub(githubId: number, accountIds: string[] = []) {
  const [user] = await database
    .insert(users)
    .values({ githubId, login: `gh${githubId}` })
    .returning();
  for (const accountId of accountIds) await database.insert(memberships).values({ userId: user!.id, accountId });
  jar.set(SESSION_COOKIE, (await createSession(user!.id)).token);
  return user!;
}

function signInWithNexora(orgRole: string | null = "org:member", orgId: string | null = ORG) {
  claims = { userId: "user_clerk1", sessionId: "sess_1", orgId, orgRole };
}

async function expectRedirect(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
}

describe("who is signed in", () => {
  it("is nobody, and Clerk is never asked, while the Clerk keys are unset", async () => {
    delete process.env.CLERK_SECRET_KEY;
    resetEnvForTesting();
    signInWithNexora();
    expect(await currentViewer()).toBeNull();
    expect(auth).not.toHaveBeenCalled();
  });

  it("is the NEXORA user, created from the Clerk profile on the first visit only", async () => {
    signInWithNexora("org:admin");
    const viewer = await currentViewer();
    expect(viewer).toMatchObject({ kind: "nexora", orgId: ORG, orgRole: "org:admin", sessionId: "sess_1" });
    expect(viewer!.user).toMatchObject({
      clerkUserId: "user_clerk1",
      githubId: null,
      login: "ada",
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
    await currentViewer();
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(await database.select().from(users)).toHaveLength(1);
  });

  it("prefers a GitHub session, so the sign-in linking needs never mixes the two", async () => {
    await signInWithGitHub(42);
    signInWithNexora("org:admin");
    expect((await currentViewer())?.kind).toBe("github");
    expect(auth).not.toHaveBeenCalled();
  });

  it("treats a request Clerk could not read as signed out", async () => {
    auth.mockRejectedValueOnce(new Error("clerkMiddleware not detected"));
    vi.spyOn(console, "warn").mockImplementationOnce(() => {});
    expect(await currentViewer()).toBeNull();
  });
});

describe("what a NEXORA viewer can see", () => {
  it("exactly the accounts linked to the active organisation", async () => {
    const { linked, otherOrgs, unlinked } = await seed();
    signInWithNexora();
    const viewer = (await currentViewer())!;
    expect((await accountsForViewer(viewer)).map((r) => r.account.login)).toEqual(["acme"]);
    expect(await viewerCanAccess(viewer, linked.id)).toBe(true);
    expect(await viewerCanAccess(viewer, otherOrgs.id)).toBe(false);
    expect(await viewerCanAccess(viewer, unlinked.id)).toBe(false);
    expect(await accountForViewer(viewer, "ACME")).toMatchObject({ id: linked.id });
    expect(await accountForViewer(viewer, "initech")).toBeNull();
  });

  it("nothing without an active organisation", async () => {
    await seed();
    signInWithNexora(null, null);
    const viewer = (await currentViewer())!;
    expect(await accountsForViewer(viewer)).toEqual([]);
    expect(isOrgAdmin(viewer)).toBe(false);
  });

  it("while a GitHub viewer still sees what GitHub lists for them, linked or not", async () => {
    const { linked, unlinked, otherOrgs } = await seed();
    await signInWithGitHub(7, [linked.id, unlinked.id]);
    const viewer = (await currentViewer())!;
    expect((await accountsForViewer(viewer)).map((r) => r.account.login)).toEqual(["acme", "initech"]);
    expect(await viewerCanAccess(viewer, otherOrgs.id)).toBe(false);
  });
});

describe("managing a linked account", () => {
  const form = (accountId: string) => {
    const data = new FormData();
    data.set("accountId", accountId);
    return data;
  };
  const linkedOrg = async () => (await database.select().from(accounts)).find((a) => a.login === "acme")!.nexoraOrgId;

  it("an organisation member cannot unlink", async () => {
    const { linked } = await seed();
    signInWithNexora("org:member");
    await expectRedirect(unlinkNexora(form(linked.id)));
    expect(await linkedOrg()).toBe(ORG);
  });

  it("an organisation admin can unlink", async () => {
    const { linked } = await seed();
    signInWithNexora("org:admin");
    await expectRedirect(unlinkNexora(form(linked.id)));
    expect(await linkedOrg()).toBeNull();
  });

  it("an admin of another organisation cannot touch it", async () => {
    const { linked } = await seed();
    signInWithNexora("org:admin", OTHER_ORG);
    await unlinkNexora(form(linked.id));
    expect(await linkedOrg()).toBe(ORG);
  });

  it("on GitHub, the installer can unlink and a collaborator cannot", async () => {
    const { linked } = await seed();
    await signInWithGitHub(7, [linked.id]);
    await expectRedirect(unlinkNexora(form(linked.id)));
    expect(await linkedOrg()).toBe(ORG);

    jar.clear();
    await signInWithGitHub(42, [linked.id]);
    await expectRedirect(unlinkNexora(form(linked.id)));
    expect(await linkedOrg()).toBeNull();
  });
});

describe("starting a link from GitHub sign-in", () => {
  beforeEach(() => {
    process.env.NEXORA_SYNC_SECRET = "nexora-shared-secret";
    process.env.NEXORA_CONSOLE_URL = "https://console.example.test";
    resetEnvForTesting();
  });
  afterEach(() => {
    delete process.env.NEXORA_SYNC_SECRET;
    delete process.env.NEXORA_CONSOLE_URL;
  });

  async function start(query = "") {
    const url = new URL(`http://localhost:3000/api/nexora/link/continue${query}`);
    const response = await continueLink({ nextUrl: url } as unknown as Parameters<typeof continueLink>[0]);
    return { response, to: new URL(response.headers.get("location")!) };
  }
  const requests = () => database.select().from(nexoraLinkRequests);

  // The installer (GitHub id 42) can see all of these; only "initech" is left to link.
  async function seedLinkable() {
    const { linked } = await seed();
    const rows = await database
      .insert(accounts)
      .values([
        { githubAccountId: 20, login: "hooli", installationId: 4, installerGithubId: 42 },
        { githubAccountId: 21, login: "seen-only", installationId: 5, installerGithubId: 99 },
        { githubAccountId: 22, login: "uninstalled", installationId: null, installerGithubId: 42 },
      ])
      .returning();
    const [hooli, seenOnly, uninstalled] = rows;
    return { linked, hooli: hooli!, seenOnly: seenOnly!, uninstalled: uninstalled! };
  }

  it("without an account, takes the only one the user may link to Console", async () => {
    const { linked, hooli, seenOnly, uninstalled } = await seedLinkable();
    await signInWithGitHub(42, [linked.id, hooli.id, seenOnly.id, uninstalled.id]);
    for (const query of ["", "?account="]) {
      const { response, to } = await start(query);
      expect(to.origin + to.pathname).toBe("https://console.example.test/link/codereviewer");
      expect(to.searchParams.get("account")).toBe(hooli.id);
      expect(response.headers.get("set-cookie")).toContain(`${LINK_COOKIE}=${to.searchParams.get("nonce")};`);
    }
    expect((await requests()).map((r) => r.accountId)).toEqual([hooli.id, hooli.id]);
  });

  it("without an account, lists them on the dashboard when none can be linked", async () => {
    const { linked, seenOnly, uninstalled } = await seedLinkable();
    await signInWithGitHub(42, [linked.id, seenOnly.id, uninstalled.id]);
    expect((await start()).to.href).toBe("http://localhost:3000/dashboard");
    expect(await requests()).toEqual([]);
  });

  it("without an account, lets the user choose on the dashboard when several can be linked", async () => {
    const { hooli } = await seedLinkable();
    const [second] = await database
      .insert(accounts)
      .values({ githubAccountId: 42, login: "gh42", installationId: 6 })
      .returning();
    await signInWithGitHub(42, [hooli.id, second!.id]);
    expect((await start()).to.href).toBe("http://localhost:3000/dashboard");
    expect(await requests()).toEqual([]);
  });

  it("still refuses a named account the user can see but may not link", async () => {
    const { hooli, seenOnly } = await seedLinkable();
    await signInWithGitHub(42, [hooli.id, seenOnly.id]);
    expect((await start("?account=seen-only")).to.pathname).toBe("/dashboard/seen-only/billing");
    expect((await start("?account=seen-only")).to.search).toBe("?link=forbidden");
    expect(await requests()).toEqual([]);
  });

  it("asks for a GitHub sign-in first when there is none or it is old", async () => {
    const { hooli } = await seedLinkable();
    const next = async (query?: string) => {
      const { to } = await start(query);
      expect(to.pathname).toBe("/api/auth/login");
      return to.searchParams.get("next");
    };
    expect(await next()).toBe("/api/nexora/link/continue");

    await signInWithGitHub(42, [hooli.id]);
    await database
      .update(sessions)
      .set({ createdAt: new Date(Date.now() - 11 * 60 * 1000) })
      .where(eq(sessions.id, hashToken(jar.get(SESSION_COOKIE)!)));
    expect(await next()).toBe("/api/nexora/link/continue");
    expect(await next("?account=hooli")).toBe("/api/nexora/link/continue?account=hooli");
    expect(await requests()).toEqual([]);
  });
});

describe("signing out", () => {
  const request = () =>
    new Request("http://localhost:3000/api/auth/logout", { method: "POST" }) as unknown as Parameters<typeof logout>[0];

  it("ends the NEXORA session when there is no GitHub session", async () => {
    signInWithNexora();
    const response = await logout(Object.assign(request(), { cookies: { get: () => undefined } }));
    expect(response.status).toBe(303);
    expect(revokeSession).toHaveBeenCalledExactlyOnceWith("sess_1");
  });

  it("ends only CodeReviewer's GitHub session when there is one", async () => {
    await signInWithGitHub(42);
    signInWithNexora();
    const token = jar.get(SESSION_COOKIE)!;
    await logout(Object.assign(request(), { cookies: { get: () => ({ value: token }) } }));
    expect(revokeSession).not.toHaveBeenCalled();
  });
});
