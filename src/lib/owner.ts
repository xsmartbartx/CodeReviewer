import { and, count, desc, eq, gte, ilike, max, or, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { accounts, ownerAuditEvents, repositories, reviews, users } from "@/db/schema";
import { currentViewer, type Viewer } from "@/lib/auth/viewer";
import { env } from "@/lib/env";

/**
 * The platform owner: a NEXORA sign-in whose Clerk user ID is on NEXORA_OWNER_USER_IDS. A user
 * ID, not an email: an address can move between accounts, an ID can't. GitHub sign-ins are
 * never the owner. Empty pin = nobody.
 */
export function ownerPin(): string[] {
  return env()
    .NEXORA_OWNER_USER_IDS.split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export function isPlatformOwner(viewer: Viewer | null): boolean {
  if (viewer?.kind !== "nexora" || !viewer.user.clerkUserId) return false;
  return ownerPin().includes(viewer.user.clerkUserId);
}

/** The owner's viewer; everyone else gets a plain 404, so the page's existence isn't disclosed. */
export async function requireOwner(): Promise<Viewer & { kind: "nexora" }> {
  const viewer = await currentViewer();
  if (!viewer || viewer.kind !== "nexora" || !isPlatformOwner(viewer)) notFound();
  return viewer;
}

/** Every owner read lands here, so the owner's access is on record. */
export async function recordOwnerEvent(
  viewer: Viewer & { kind: "nexora" },
  action: string,
  subject: string,
  accountId: string | null = null,
) {
  await db()
    .insert(ownerAuditEvents)
    .values({ clerkUserId: viewer.user.clerkUserId!, action, subject: subject.slice(0, 255), accountId });
}

export async function ownerOverview() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [[u], [a], [r], [rv]] = await Promise.all([
    db().select({ n: count() }).from(users),
    db().select({ n: count() }).from(accounts),
    db().select({ n: count() }).from(repositories).where(eq(repositories.active, true)),
    db().select({ n: count() }).from(reviews).where(gte(reviews.createdAt, since)),
  ]);
  return { users: u?.n ?? 0, accounts: a?.n ?? 0, repositories: r?.n ?? 0, reviewsLast30Days: rv?.n ?? 0 };
}

export const OWNER_PAGE_SIZE = 50;

/** Every installed account, newest first, with its repository count and last review. */
export async function ownerAccounts(q: string, offset: number) {
  const repoCounts = db()
    .select({ accountId: repositories.accountId, n: count().as("n") })
    .from(repositories)
    .where(eq(repositories.active, true))
    .groupBy(repositories.accountId)
    .as("repo_counts");
  const lastReview = db()
    .select({ accountId: reviews.accountId, at: max(reviews.createdAt).as("at") })
    .from(reviews)
    .groupBy(reviews.accountId)
    .as("last_review");
  const search = q
    ? or(ilike(accounts.login, `%${q}%`), ilike(sql`coalesce(${accounts.nexoraOrgName}, '')`, `%${q}%`))
    : undefined;
  return db()
    .select({
      account: accounts,
      repositories: sql<number>`coalesce(${repoCounts.n}, 0)`.mapWith(Number),
      lastReviewAt: lastReview.at,
    })
    .from(accounts)
    .leftJoin(repoCounts, eq(repoCounts.accountId, accounts.id))
    .leftJoin(lastReview, eq(lastReview.accountId, accounts.id))
    .where(and(search))
    .orderBy(desc(accounts.createdAt), accounts.id)
    .limit(OWNER_PAGE_SIZE)
    .offset(offset);
}
