import { logger } from "@invoice/infra";
import { createServiceContext, processNextJob } from "@invoice/services";

const context = createServiceContext();
const pollIntervalMs = Number(process.env.WORKER_POLL_INTERVAL_MS ?? 1000);
const once = process.argv.includes("--once");

let running = true;
const stop = () => {
  running = false;
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function main(): Promise<void> {
  logger.info("worker.started", { pollIntervalMs, once });

  do {
    try {
      const result = processNextJob(context);
      if (result.processed) {
        logger.info("job.processed", {
          jobId: result.jobId,
          documentId: result.documentId,
          caseId: result.caseId,
          status: result.status,
          error: result.error,
        });
      }
    } catch (error) {
      logger.error("worker.loop_failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  } while (running && !once);

  logger.info("worker.stopped");
}

main().catch((error: unknown) => {
  logger.error("worker.fatal", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
