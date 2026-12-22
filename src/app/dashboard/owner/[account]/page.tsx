import { eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FindingSummary, StatusBadge, timeAgo } from "@/components/review-ui";
import { Badge, Card, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { recentReviews, reposForAccount } from "@/lib/dashboard";
import { recordOwnerEvent, requireOwner } from "@/lib/owner";

type Props = { params: Promise<{ account: string }> };

// One installed account as the platform owner sees it: plan, repositories and recent reviews.
// Read-only; the view is recorded in owner_audit_events against the account.
export default async function OwnerAccountPage({ params }: Props) {
  const viewer = await requireOwner();
  const login = decodeURIComponent((await params).account);
  const [account] = await db()
    .select()
    .from(accounts)
    .where(eq(sql`lower(${accounts.login})`, login.toLowerCase()));
  if (!account) notFound();

  const [repos, reviews] = await Promise.all([reposForAccount(account.id), recentReviews(account.id)]);
  await recordOwnerEvent(viewer, "owner.viewed", `account ${account.login}`, account.id);

  return (
    <>
      <Link href="/dashboard/owner" className="text-sm text-zinc-500 hover:underline dark:text-zinc-400">
        All accounts
      </Link>
      <PageHeader
        title={account.login}
        description={[
          `${account.plan} plan`,
          account.type,
          account.nexoraOrgName ? `NEXORA: ${account.nexoraOrgName}` : null,
          account.installationId ? null : "app uninstalled",
          account.installationSuspended ? "suspended" : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <h2 className="mb-3 font-semibold">Repositories</h2>
          {repos.length === 0 ? (
            <p className="text-sm text-zinc-500">None.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {repos.map((repo) => (
                <li key={repo.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{repo.fullName}</span>
                  {repo.enabled ? null : <Badge>off</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Recent reviews</h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-zinc-500">No reviews yet.</p>
          ) : (
            <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
              {reviews.map(({ review, repoName }) => (
                <li key={review.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                  <span className="max-w-full min-w-0">
                    <span className="block truncate">
                      {repoName} #{review.prNumber} {review.prTitle ?? ""}
                    </span>
                    <span className="text-xs text-zinc-500">{timeAgo(review.createdAt)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <FindingSummary counts={review.findingCounts} />
                    <StatusBadge review={review} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
