import { assertEnvironment, logger } from "@invoice/infra";
import { createServiceContext, retentionPolicyFromEnv, runRetentionSweep } from "@invoice/services";

assertEnvironment();
const dryRun = process.argv.includes("--dry-run");
const context = createServiceContext();
const result = runRetentionSweep(context, retentionPolicyFromEnv(), {
  dryRun,
  correlationId: `retention-${Date.now()}`,
});
logger.info("retention.completed", { ...result });
