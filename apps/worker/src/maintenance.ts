import { assertEnvironment, createBackup, logger } from "@invoice/infra";
import { createServiceContext, retentionPolicyFromEnv, runRetentionSweep } from "@invoice/services";

async function main(): Promise<void> {
  assertEnvironment();
  const correlationId = `maintenance-${Date.now()}`;
  const databasePath = process.env.INVOICE_DB_PATH ?? "data/agentic-invoice.db";
  const objectStorePath = process.env.INVOICE_OBJECT_STORE_PATH ?? "data/objects";

  const retention = await runRetentionSweep(createServiceContext(), retentionPolicyFromEnv(), {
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
      documentsDeleted: retention.documents.deleted,
      objectsDeleted: retention.documents.objectsDeleted,
      auditEventsDeleted: retention.auditEvents.deleted,
    },
    backup: {
      directory: backup.directory,
      databaseBytes: backup.databaseBytes,
      objectFiles: backup.objectFiles,
    },
  });
}

main().catch((error: unknown) => {
  logger.error("maintenance.failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
