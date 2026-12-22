import { closeDb } from "@/db";
import { env, github, nexora } from "@/lib/env";
import { getBoss, REVIEW_QUEUE, stopQueue, type ReviewJob } from "@/lib/queue";
import { pullOrgPlans } from "@/lib/nexora/pull";
import { runMaintenance } from "./maintenance";
import { processReviewJob } from "./process";

const MAINTENANCE_QUEUE = "maintenance";
const PLAN_PULL_QUEUE = "nexora-plan-pull";

async function main() {
  const { WORKER_CONCURRENCY, ANTHROPIC_API_KEY } = env();
  const missing = [!github() && "the six GITHUB_* variables", !ANTHROPIC_API_KEY && "ANTHROPIC_API_KEY"].filter(
    Boolean,
  );
  if (missing.length > 0) {
    // Stay up instead of crash-looping under the container restart policy; restart once configured.
    const message = `[worker] reviews are off until ${missing.join(" and ")} are set; restart the worker after setting them`;
    console.warn(message);
    setInterval(() => console.warn(message), 60 * 60 * 1000);
    if (!nexora()) return;
  }

  const boss = await getBoss();
  if (missing.length === 0) {
    await boss.createQueue(MAINTENANCE_QUEUE);
    await boss.schedule(MAINTENANCE_QUEUE, "17 3 * * *");

    await boss.work<ReviewJob>(REVIEW_QUEUE, { localConcurrency: WORKER_CONCURRENCY }, async ([job]) => {
      if (!job) return;
      const started = Date.now();
      const label = `${job.data.owner}/${job.data.repo}#${job.data.prNumber}`;
      try {
        const result = await processReviewJob(job.data, undefined, job.id);
        console.log(`[worker] ${label} ${result.status} in ${Date.now() - started}ms`);
      } catch (error) {
        console.error(`[worker] ${label} failed`, error);
        throw error;
      }
    });

    await boss.work(MAINTENANCE_QUEUE, async () => {
      await runMaintenance();
      console.log("[worker] maintenance complete");
    });
    console.log(`[worker] listening on ${REVIEW_QUEUE} with concurrency ${WORKER_CONCURRENCY}`);
  }

  // Billing lives in NEXORA Core: pull every organisation's plan hourly so a missed push heals.
  if (nexora()) {
    await boss.createQueue(PLAN_PULL_QUEUE);
    await boss.schedule(PLAN_PULL_QUEUE, "23 * * * *");
    await boss.work(PLAN_PULL_QUEUE, async () => {
      try {
        const result = await pullOrgPlans();
        console.log(`[worker] NEXORA plans pulled: ${result?.applied ?? 0} applied, ${result?.freed ?? 0} freed`);
      } catch (error) {
        console.error("[worker] NEXORA plan pull failed", error instanceof Error ? error.message : error);
      }
    });
  }

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal} received, finishing active jobs`);
    await stopQueue();
    await closeDb();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("[worker] failed to start", error);
  process.exit(1);
});
