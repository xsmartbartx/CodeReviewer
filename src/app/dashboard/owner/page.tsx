import Link from "next/link";
import { Badge, Card, PageHeader } from "@/components/ui";
import { OWNER_PAGE_SIZE, ownerAccounts, ownerOverview, recordOwnerEvent, requireOwner } from "@/lib/owner";

export const metadata = { title: "All accounts" };

// The platform owner's view of every installed account. Anyone else gets a 404 (requireOwner),
// and each view is recorded in owner_audit_events.
export default async function OwnerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const viewer = await requireOwner();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 200) : "";
  const offset = Math.max(0, Number(typeof params.offset === "string" ? params.offset : 0) || 0);

  const [overview, rows] = await Promise.all([ownerOverview(), ownerAccounts(q, offset)]);
  await recordOwnerEvent(viewer, "owner.viewed", q ? `accounts q=${q}` : "accounts");

  const stats = [
    { label: "Users", value: overview.users },
    { label: "Accounts", value: overview.accounts },
    { label: "Repositories", value: overview.repositories },
    { label: "Reviews, last 30 days", value: overview.reviewsLast30Days },
  ];

  return (
    <>
      <PageHeader title="All accounts" description="Platform owner. Every view here is recorded." />
      <dl className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">{stat.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{stat.value}</dd>
          </Card>
        ))}
      </dl>

      <form action="/dashboard/owner" className="mb-4 flex gap-2">
        <label htmlFor="owner-q" className="sr-only">
          Search accounts
        </label>
        <input
          id="owner-q"
          name="q"
          defaultValue={q}
          placeholder="GitHub login or NEXORA organisation"
          className="flex-1 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium dark:border-zinc-700">
          Search
        </button>
      </form>

      <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-zinc-500">No accounts match.</p>
        ) : (
          rows.map(({ account, repositories, lastReviewAt }) => (
            <Link
              key={account.id}
              href={`/dashboard/owner/${encodeURIComponent(account.login)}`}
              className="flex items-center justify-between gap-4 p-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
            >
              <span>
                <span className="font-medium">{account.login}</span>
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                  {account.nexoraOrgName ? `NEXORA: ${account.nexoraOrgName} · ` : ""}
                  {repositories} repositor{repositories === 1 ? "y" : "ies"}
                  {lastReviewAt ? ` · last review ${new Date(lastReviewAt).toLocaleDateString("en-GB")}` : ""}
                  {account.installationSuspended ? " · suspended" : ""}
                </span>
              </span>
              <Badge>{account.plan}</Badge>
            </Link>
          ))
        )}
      </div>

      <div className="mt-4 flex justify-between text-sm">
        {offset > 0 ? (
          <Link href={{ pathname: "/dashboard/owner", query: { q, offset: Math.max(0, offset - OWNER_PAGE_SIZE) } }}>
            Previous
          </Link>
        ) : (
          <span />
        )}
        {rows.length === OWNER_PAGE_SIZE ? (
          <Link href={{ pathname: "/dashboard/owner", query: { q, offset: offset + OWNER_PAGE_SIZE } }}>Next</Link>
        ) : null}
      </div>
    </>
  );
}
