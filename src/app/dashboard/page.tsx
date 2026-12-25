import Image from "next/image";
import Link from "next/link";
import { Badge, ButtonLink, Card, EmptyState, Meter, PageHeader } from "@/components/ui";
import { accountsForViewer, requireViewer } from "@/lib/dashboard";
import { clerk, nexora } from "@/lib/env";
import { installUrl } from "@/lib/github/app";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const viewer = await requireViewer();
  const rows = await accountsForViewer(viewer);
  const install = installUrl();

  if (viewer.kind === "nexora" && rows.length === 0) {
    const accountUrl = clerk()?.accountUrl ?? "";
    return (
      <>
        <PageHeader title="Accounts" description="GitHub accounts linked to your NEXORA organisation." />
        {viewer.orgId ? (
          <EmptyState title="No GitHub accounts are linked to this organisation yet">
            <p>
              {nexora()
                ? "First install CodeReviewer on GitHub. Then link that GitHub account to this organisation: sign in with GitHub as the account's owner or as whoever installed the app, and an organisation admin confirms in NEXORA Console."
                : "Install CodeReviewer on GitHub and pick the repositories to review."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <ButtonLink href={install}>Install the GitHub App</ButtonLink>
              {nexora() && (
                // A plain link: the target is a route handler that starts GitHub sign-in, never prefetched.
                <a
                  href="/api/nexora/link/continue"
                  className="inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  Link your GitHub account
                </a>
              )}
            </div>
          </EmptyState>
        ) : (
          <EmptyState title="Choose an organisation">
            <p>CodeReviewer shows the GitHub accounts linked to your active NEXORA organisation.</p>
            <a className="text-brand-600 mt-4 inline-block underline" href={`${accountUrl}/organizations`}>
              Choose or create an organisation
            </a>
          </EmptyState>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Accounts"
        description={
          viewer.kind === "nexora"
            ? "GitHub accounts linked to your NEXORA organisation."
            : "GitHub accounts and organizations where CodeReviewer is installed and you have access."
        }
        action={
          <ButtonLink href={install} variant="secondary">
            Add an organization
          </ButtonLink>
        }
      />
      {rows.length === 0 ? (
        <EmptyState title="Install CodeReviewer on GitHub">
          <p>Install the GitHub App on your account or organization and pick the repositories to review.</p>
          <p className="mt-1">
            Already installed?{" "}
            <Link className="text-brand-600 underline" href="/api/auth/login">
              Sign in again
            </Link>{" "}
            to refresh your access.
          </p>
          <ButtonLink href={install} className="mt-6">
            Install the GitHub App
          </ButtonLink>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {rows.map(({ account, plan, used }) => (
            <Link key={account.id} href={`/dashboard/${account.login}`} className="group">
              <Card className="group-hover:border-brand-400 transition">
                <div className="flex items-center gap-3">
                  {account.avatarUrl && (
                    <Image src={account.avatarUrl} alt="" width={40} height={40} className="rounded-lg" unoptimized />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{account.login}</div>
                    <div className="text-xs text-zinc-500">{account.type}</div>
                  </div>
                  <Badge tone={plan.id === "free" ? "neutral" : "brand"}>{plan.name}</Badge>
                  {account.installationSuspended && <Badge tone="amber">Suspended</Badge>}
                  {!account.installationId && <Badge tone="red">Uninstalled</Badge>}
                </div>
                <div className="mt-5">
                  <Meter value={used} max={plan.reviewsPerMonth} label="Reviews this month" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
