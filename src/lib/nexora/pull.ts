import type { Plan } from "@/db/schema";
import { nexora } from "@/lib/env";
import { applyOrgPlanList, isPlan, ORG_ID } from "./org-plans";
import { sign } from "./signature";

export const PULL_PATH = "/v1/internal/entitlements/codereviewer";

/**
 * Hourly pull of every organisation's CodeReviewer plan from NEXORA Core, which owns billing. Heals a
 * push missed while CodeReviewer was down. Signed like the push, over `"<unix-seconds>.GET <path>"`
 * with the shared secret. Throws when Core cannot be read, so nothing changes; null when NEXORA is off.
 */
export async function pullOrgPlans(
  options: { fetchImpl?: typeof fetch; now?: number } = {},
): Promise<{ applied: number; freed: number } | null> {
  const config = nexora();
  if (!config) return null;
  const now = options.now ?? Date.now();
  const seconds = Math.floor(now / 1000);
  const response = await (options.fetchImpl ?? fetch)(`${config.apiUrl}${PULL_PATH}`, {
    headers: {
      "x-nexora-timestamp": String(seconds),
      "x-nexora-signature": sign(config.syncSecret, seconds, `GET ${PULL_PATH}`),
    },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`NEXORA Core answered HTTP ${response.status}`);
  const body = (await response.json()) as { entitlements?: unknown };
  if (!Array.isArray(body.entitlements)) throw new Error("NEXORA Core sent an unexpected body");
  const plans: { orgId: string; plan: Plan }[] = [];
  const unknown: string[] = [];
  for (const e of body.entitlements) {
    const { org_id: orgId, plan_id: plan } = (e ?? {}) as Record<string, unknown>;
    // Whoever an unreadable entry was about would look absent and drop to Free.
    if (typeof orgId !== "string" || !ORG_ID.test(orgId)) throw new Error("NEXORA Core sent an unexpected body");
    if (isPlan(plan)) plans.push({ orgId, plan });
    else unknown.push(orgId); // a plan this version does not know: keep the current one
  }
  return applyOrgPlanList(plans, new Date(seconds * 1000), unknown);
}
