import { assertEnvironment, createBackup, logger } from "@invoice/infra";
import { createServiceContext, retentionPolicyFromEnv, runRetentionSweep } from "@invoice/services";

assertEnvironment();
const correlationId = `maintenance-${Date.now()}`;
const databasePath = process.env.INVOICE_DB_PATH ?? "data/agentic-invoice.db";
const objectStorePath = process.env.INVOICE_OBJECT_STORE_PATH ?? "data/objects";

const retention = runRetentionSweep(createServiceContext(), retentionPolicyFromEnv(), {
  correlationId,
});
const backup = createBackup({
  databasePath,
  backupDir: process.env.BACKUP_DIR ?? "backups",
  objectStorePath,
  retention: Number(process.env.BACKUP_RETENTION ?? "7"),
});
logger.info("maintenance.completed", {
  correlationId,
  retention: {
    idempotencyDeleted: retention.idempotency.deleted,
    rejectedEmailIntakesDeleted: retention.rejectedEmailIntakes.deleted,
  },
  backup: {
    directory: backup.directory,
    databaseBytes: backup.databaseBytes,
    objectFiles: backup.objectFiles,
  },
});
