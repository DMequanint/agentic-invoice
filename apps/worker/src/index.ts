import { assertEnvironment, logger, metrics, startTracing, stopTracing } from "@invoice/infra";
import { createServiceContext, processNextJob } from "@invoice/services";
import { startWorkerOpsServer, type WorkerOpsServer } from "./ops-server";

const pollIntervalMs = Number(process.env.WORKER_POLL_INTERVAL_MS ?? 1000);
const opsPort = Number(process.env.WORKER_METRICS_PORT ?? "9464");
const once = process.argv.includes("--once");
let ops: WorkerOpsServer | undefined;

let running = true;
const stop = () => {
  running = false;
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function main(): Promise<void> {
  assertEnvironment();
  await startTracing({ serviceName: "agentic-invoice-worker" });
  const context = createServiceContext();
  if (!once && Number.isInteger(opsPort) && opsPort > 0) {
    ops = startWorkerOpsServer({ port: opsPort, context, pollIntervalMs });
    await ops.listening;
  }
  logger.info("worker.started", { pollIntervalMs, once, opsPort: ops ? opsPort : null });

  do {
    ops?.markLoop();
    metrics.gauge("worker_last_loop_timestamp_seconds", Math.floor(Date.now() / 1000));
    try {
      const result = await processNextJob(context);
      if (result.processed) {
        metrics.increment("worker_jobs_processed_total", { status: result.status ?? "unknown" });
        const counts = context.repos.jobs.countByStatus();
        metrics.gauge("worker_queue_pending", counts.pending ?? 0);
        logger.info("job.processed", {
          jobId: result.jobId,
          documentId: result.documentId,
          caseId: result.caseId,
          status: result.status,
          error: result.error,
          queuePending: counts.pending ?? 0,
          queueDeadLetter: counts.dead_letter ?? 0,
        });
      } else {
        metrics.increment("worker_polls_empty_total");
      }
    } catch (error) {
      logger.error("worker.loop_failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  } while (running && !once);

  logger.info("worker.stopped");
  ops?.server.close();
  await stopTracing();
}

main().catch((error: unknown) => {
  logger.error("worker.fatal", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
