import { PricingCards } from "@/components/pricing";
import { Button, Card, Meter, PageHeader } from "@/components/ui";
import type { Account } from "@/db/schema";
import { isOrgAdmin, type Viewer } from "@/lib/auth/viewer";
import { effectivePlan, PLANS } from "@/lib/billing/plans";
import { requireAccount } from "@/lib/dashboard";
import { nexora, type NexoraConfig } from "@/lib/env";
import { canLink } from "@/lib/nexora/link";
import { linkedOrgPlan } from "@/lib/nexora/org-plans";
import { reviewsUsed } from "@/lib/usage";
import { unlinkNexora } from "../../actions";
import { AccountNav } from "../nav";

type Props = {
  params: Promise<{ account: string }>;
  searchParams: Promise<{ link?: string }>;
};

export const metadata = { title: "Billing" };

const LINK_MESSAGES: Record<string, { tone: "ok" | "error"; text: string }> = {
  done: { tone: "ok", text: "Linked. The organisation's CodeReviewer plan now applies to this account." },
  removed: { tone: "ok", text: "This account is no longer billed through a NEXORA organisation." },
  forbidden: {
    tone: "error",
    text: "Only the GitHub account itself, or the person who installed CodeReviewer on it, can link or unlink it.",
  },
  linked: { tone: "error", text: "This account is already linked to a NEXORA organisation. Unlink it first." },
  expired: { tone: "error", text: "The link request expired. Please start again." },
  browser: { tone: "error", text: "The link request was started in another browser. Please start again here." },
  mismatch: { tone: "error", text: "The link request did not match this account or user. Please start again." },
};

export default async function BillingPage({ params, searchParams }: Props) {
  const { viewer, account } = await requireAccount((await params).account);
  // In an organisation, only its admins manage billing.
  const manages = viewer.kind === "github" || isOrgAdmin(viewer);
  const { link } = await searchParams;
  const nexoraConfig = nexora();
  const orgPlan = await linkedOrgPlan(account);
  const plan = effectivePlan(orgPlan);
  const used = await reviewsUsed(account.id);
  const linkMessage = link ? LINK_MESSAGES[link] : undefined;
  const consoleBilling = nexoraConfig ? `${nexoraConfig.consoleUrl}/billing` : null;

  return (
    <>
      <PageHeader title={account.login} description="Plan and usage" />
      <AccountNav login={account.login} current="billing" />

      {linkMessage && (
        <div
          role={linkMessage.tone === "ok" ? "status" : "alert"}
          className={`mb-6 rounded-lg border p-4 text-sm ${
            linkMessage.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
          }`}
        >
          {linkMessage.text}
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card>
          <h2 className="text-sm text-zinc-500">Current plan</h2>
          <p className="mt-1 text-2xl font-semibold">{plan.name}</p>
          <p className="mt-1 text-sm text-zinc-500">
            Plans are bought, changed and cancelled in NEXORA Console, with your other NEXORA products.
          </p>
        </Card>
        <Card>
          <Meter value={used} max={plan.reviewsPerMonth} label="Reviews this month" />
          <p className="mt-3 text-xs text-zinc-500">Quotas reset on the 1st of each month (UTC).</p>
        </Card>
      </div>

      {nexoraConfig ? (
        <NexoraBilling config={nexoraConfig} viewer={viewer} account={account} orgPlan={orgPlan} />
      ) : (
        <Card className="mt-6">
          <h2 className="font-semibold">Paid plans are not available on this instance</h2>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            CodeReviewer plans are sold only through NEXORA. Without the NEXORA connection (NEXORA_SYNC_SECRET), every
            account is on the Free plan.
          </p>
        </Card>
      )}

      {manages && consoleBilling && (
        <>
          <h2 className="mt-10 mb-6 font-semibold">Plans</h2>
          <PricingCards
            current={plan.id}
            action={(p) => {
              if (p.id === plan.id) {
                return (
                  <Button variant="secondary" disabled className="w-full">
                    Current plan
                  </Button>
                );
              }
              if (!account.nexoraOrgId) return null;
              return (
                <a
                  href={consoleBilling}
                  className="inline-flex w-full items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  {p.id === "free" ? "Cancel in NEXORA Console" : `Choose ${p.name} in NEXORA Console`}
                </a>
              );
            }}
          />
        </>
      )}
    </>
  );
}

/** Billing through a NEXORA organisation: link, unlink, and where the plan is managed. */
function NexoraBilling({
  config,
  viewer,
  account,
  orgPlan,
}: {
  config: NexoraConfig;
  viewer: Viewer;
  account: Account;
  orgPlan: Account["plan"] | null;
}) {
  // Linking needs a GitHub sign-in by the owner or installer; an organisation admin may also unlink.
  const allowed = viewer.kind === "github" ? canLink(viewer.user, account) : isOrgAdmin(viewer);
  const start = `/api/auth/login?next=${encodeURIComponent(
    `/api/nexora/link/continue?account=${encodeURIComponent(account.login)}`,
  )}`;

  return (
    <Card className="mt-6">
      <h2 className="font-semibold">NEXORA organisation</h2>
      {account.nexoraOrgId ? (
        <>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            Billed through <strong>{account.nexoraOrgName ?? account.nexoraOrgId}</strong>, with its other NEXORA
            products. Its CodeReviewer plan: {orgPlan ? PLANS[orgPlan].name : "not received yet"}. Change the plan in
            NEXORA Console.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href={`${config.consoleUrl}/billing`}
              className="bg-brand-600 hover:bg-brand-700 inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium text-white shadow-sm"
            >
              Open Console billing
            </a>
            {allowed && (
              <form action={unlinkNexora}>
                <input type="hidden" name="accountId" value={account.id} />
                <Button variant="secondary">Unlink</Button>
              </form>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            CodeReviewer is billed with your other NEXORA products. Link this account to your NEXORA organisation, then
            choose its plan in NEXORA Console. You sign in with GitHub again, then an organisation admin confirms in
            Console. Until it is linked, this account is on the Free plan.
          </p>
          {allowed ? (
            // A plain link: the target is a route handler that starts GitHub sign-in, never prefetched.
            <a
              href={start}
              className="mt-4 inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Link to a NEXORA organisation
            </a>
          ) : (
            <p className="mt-3 text-sm text-zinc-500">
              Only {account.login} itself, or the person who installed CodeReviewer on it, can link it.
            </p>
          )}
        </>
      )}
    </Card>
  );
}
