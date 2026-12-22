import type { Plan } from "@/db/schema";

export type PlanDefinition = {
  id: Plan;
  name: string;
  priceMonthly: number;
  reviewsPerMonth: number;
  maxFilesPerReview: number;
  tagline: string;
  features: string[];
};

/**
 * One place to tune pricing. On the default model (claude-sonnet-5-5, $2 / $10 per million
 * input / output tokens) a typical review costs about $0.08 in model usage. That is an
 * estimate, not a cap: at the diff-size limit a review makes up to 8 calls of 16,000 output
 * tokens each, about $1.55 per attempt at most. Keep reviewsPerMonth x cost well under the price.
 */
export const PLANS: Record<Plan, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    reviewsPerMonth: 20,
    maxFilesPerReview: 50,
    tagline: "For side projects and trying it out.",
    features: [
      "20 reviews per month",
      "Public and private repositories",
      "Inline comments and summaries",
      "Up to 50 files per review",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 39,
    reviewsPerMonth: 250,
    maxFilesPerReview: 150,
    tagline: "For small teams shipping every day.",
    features: [
      "250 reviews per month",
      "Incremental reviews on every push",
      "Request-changes workflow and checks",
      "Up to 150 files per review",
    ],
  },
  team: {
    id: "team",
    name: "Team",
    priceMonthly: 149,
    reviewsPerMonth: 1000,
    maxFilesPerReview: 300,
    tagline: "For organizations with many repositories.",
    features: ["1,000 reviews per month", "Everything in Pro", "Up to 300 files per review", "Priority email support"],
  },
};

/**
 * The plan an account is entitled to right now. Every plan is bought in the NEXORA Console (NEXORA
 * ADR-0021): `orgPlan` is the plan of the NEXORA organisation the account is linked to, as Core last
 * said. An account that is not linked, or an install without NEXORA, is on Free.
 */
export function effectivePlan(orgPlan: Plan | null): PlanDefinition {
  return PLANS[orgPlan ?? "free"];
}

/** Quotas reset on the first day of each calendar month (UTC). */
export function periodStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
