import {
  assertEnvironment,
  encryptPlaintextSupplierFields,
  getDatabase,
  isFieldEncryptionEnabled,
  logger,
} from "@invoice/infra";

assertEnvironment();
if (!isFieldEncryptionEnabled()) {
  logger.error("fields.encryption_key_missing");
  process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");
const result = encryptPlaintextSupplierFields(getDatabase(), { dryRun });
logger.info("fields.encrypted", { ...result });
