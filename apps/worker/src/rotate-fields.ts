import {
  assertEnvironment,
  getDatabase,
  isFieldEncryptionEnabled,
  logger,
  rotateSupplierFieldKeys,
} from "@invoice/infra";

assertEnvironment();
if (!isFieldEncryptionEnabled()) {
  logger.error("fields.encryption_key_missing");
  process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");
const result = rotateSupplierFieldKeys(getDatabase(), { dryRun });
logger.info("fields.rotated", { ...result });
