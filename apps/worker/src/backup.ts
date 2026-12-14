import { assertEnvironment, createBackup, logger, restoreBackup } from "@invoice/infra";

assertEnvironment();
const args = process.argv.slice(2);
const databasePath = process.env.INVOICE_DB_PATH ?? "data/agentic-invoice.db";
const objectStorePath = process.env.INVOICE_OBJECT_STORE_PATH ?? "data/objects";
const backupDir = process.env.BACKUP_DIR ?? "backups";

const restoreIndex = args.indexOf("--restore");
if (restoreIndex >= 0) {
  const backupDirectory = args[restoreIndex + 1];
  if (!backupDirectory) {
    logger.error("backup.restore_directory_missing");
    process.exit(1);
  }
  const result = restoreBackup({
    backupDirectory,
    databasePath,
    objectStorePath,
    force: args.includes("--force"),
  });
  logger.info("backup.restored", { ...result });
} else {
  const result = createBackup({
    databasePath,
    backupDir,
    objectStorePath,
    retention: Number(process.env.BACKUP_RETENTION ?? "7"),
  });
  logger.info("backup.created", { ...result });
}
