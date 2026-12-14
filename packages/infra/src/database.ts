import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subsidiary_id TEXT,
  original_object_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  source_type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  detected_format TEXT,
  parser_version TEXT,
  processing_status TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploader_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_documents_tenant ON documents(tenant_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_hash ON documents(tenant_id, content_hash);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invoices_document ON invoices(tenant_id, document_id);

CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  message_key TEXT NOT NULL,
  message_params TEXT NOT NULL,
  evidence_refs TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_findings_invoice ON findings(tenant_id, invoice_id);

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subsidiary_id TEXT,
  invoice_id TEXT NOT NULL,
  status TEXT NOT NULL,
  assignee_id TEXT,
  priority TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL,
  resolution_code TEXT,
  resolution_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_cases_tenant ON cases(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_invoice ON cases(tenant_id, invoice_id);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_case ON comments(tenant_id, case_id, created_at);

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_proposals_case ON proposals(tenant_id, case_id);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  action_fingerprint TEXT NOT NULL,
  status TEXT NOT NULL,
  decided_by TEXT,
  decision TEXT,
  reason TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_approvals_case ON approvals(tenant_id, case_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  case_id TEXT,
  timestamp TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  before_ref TEXT,
  after_ref TEXT,
  approval_ref TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_case ON audit_events(tenant_id, case_id, timestamp);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_error TEXT,
  correlation_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_idempotency ON jobs(tenant_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_jobs_pending ON jobs(status, created_at);

CREATE TABLE IF NOT EXISTS idempotency (
  key TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  response TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, scope, key)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  po_number TEXT NOT NULL,
  payload TEXT NOT NULL,
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_po_lookup ON purchase_orders(tenant_id, supplier_name, po_number);

CREATE TABLE IF NOT EXISTS summaries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  input_refs TEXT NOT NULL,
  output TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_summaries_case ON summaries(tenant_id, case_id, created_at DESC);

CREATE TABLE IF NOT EXISTS outbox_entries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  approval_id TEXT NOT NULL,
  action_name TEXT NOT NULL,
  action_fingerprint TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  approver_id TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_outbox_fingerprint ON outbox_entries(tenant_id, action_fingerprint);
CREATE INDEX IF NOT EXISTS idx_outbox_case ON outbox_entries(tenant_id, case_id, created_at DESC);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subsidiary_id TEXT,
  name TEXT NOT NULL,
  contact_email TEXT,
  contact_phone TEXT,
  address_line TEXT,
  bank_account_iban TEXT,
  bank_account_bic TEXT,
  version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_suppliers_tenant ON suppliers(tenant_id, name);

CREATE TABLE IF NOT EXISTS supplier_trusted_contacts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  name TEXT NOT NULL,
  channel TEXT NOT NULL,
  value TEXT NOT NULL,
  active INTEGER NOT NULL,
  established_at TEXT NOT NULL,
  established_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trusted_contacts_supplier
  ON supplier_trusted_contacts(tenant_id, supplier_id, active);

CREATE TABLE IF NOT EXISTS supplier_change_cases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  supplier_id TEXT,
  supplier_version INTEGER,
  status TEXT NOT NULL,
  request_source TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL,
  change_set_hash TEXT NOT NULL,
  risk_flags TEXT NOT NULL,
  apply_status TEXT NOT NULL,
  external_ref TEXT,
  applied_at TEXT,
  escalated INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_supplier_change_cases_tenant
  ON supplier_change_cases(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supplier_change_cases_supplier
  ON supplier_change_cases(tenant_id, supplier_id);

CREATE TABLE IF NOT EXISTS supplier_change_fields (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  current_value TEXT,
  proposed_value TEXT NOT NULL,
  source_document_ref TEXT,
  verified_value TEXT,
  sensitive INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_change_fields_case
  ON supplier_change_fields(tenant_id, case_id);

CREATE TABLE IF NOT EXISTS supplier_verification_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  verifier_id TEXT NOT NULL,
  trusted_contact_ref TEXT NOT NULL,
  channel TEXT NOT NULL,
  change_set_hash TEXT NOT NULL,
  attempted_at TEXT NOT NULL,
  outcome TEXT NOT NULL,
  evidence_ref TEXT,
  notes_redacted TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_verifications_case
  ON supplier_verification_records(tenant_id, case_id, created_at);

CREATE TABLE IF NOT EXISTS supplier_change_approvals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  approver_id TEXT,
  change_set_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  decision TEXT,
  reason TEXT,
  override_verification INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_supplier_change_approvals_case
  ON supplier_change_approvals(tenant_id, case_id, created_at DESC);

CREATE TABLE IF NOT EXISTS supplier_change_audit_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  source_ref TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supplier_change_audit_case
  ON supplier_change_audit_events(tenant_id, case_id, timestamp);

CREATE TABLE IF NOT EXISTS supplier_change_policies (
  tenant_id TEXT PRIMARY KEY,
  policy_version TEXT NOT NULL,
  policy_sequence INTEGER NOT NULL,
  approver_role TEXT NOT NULL,
  require_separate_verifier INTEGER NOT NULL,
  require_separate_approver INTEGER NOT NULL,
  require_confirmed_verification INTEGER NOT NULL,
  allow_approval_override INTEGER NOT NULL,
  approval_expires_after_minutes INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS email_sender_allowlist (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  pattern TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_senders_tenant
  ON email_sender_allowlist(tenant_id, pattern);

CREATE TABLE IF NOT EXISTS tenant_intake_tokens (
  tenant_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  rotated_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_intake_token_hash ON tenant_intake_tokens(token_hash);

CREATE TABLE IF NOT EXISTS email_intakes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  sender TEXT NOT NULL,
  subject TEXT,
  received_at TEXT NOT NULL,
  attachment_filename TEXT NOT NULL,
  attachment_hash TEXT NOT NULL,
  document_id TEXT,
  status TEXT NOT NULL,
  rejection_code TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_intakes_message
  ON email_intakes(tenant_id, message_id) WHERE status = 'accepted';
CREATE INDEX IF NOT EXISTS idx_email_intakes_tenant
  ON email_intakes(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS subsidiaries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  parent_subsidiary_id TEXT,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  base_currency TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subsidiaries_tenant_name ON subsidiaries(tenant_id, name);

CREATE TABLE IF NOT EXISTS subsidiary_memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subsidiary_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  roles TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subsidiary_membership
  ON subsidiary_memberships(tenant_id, subsidiary_id, user_id);

CREATE TABLE IF NOT EXISTS payment_proposals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subsidiary_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  approved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payment_proposals_tenant
  ON payment_proposals(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_lines (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  supplier_id TEXT,
  beneficiary_ref TEXT NOT NULL,
  amount_minor_units TEXT NOT NULL,
  currency TEXT NOT NULL,
  remittance_information TEXT NOT NULL,
  due_date TEXT,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_lines_proposal ON payment_lines(tenant_id, proposal_id);

CREATE TABLE IF NOT EXISTS payment_approvals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  approver_id TEXT,
  content_hash TEXT NOT NULL,
  decision TEXT,
  reason TEXT,
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payment_approvals_proposal
  ON payment_approvals(tenant_id, proposal_id);

CREATE TABLE IF NOT EXISTS payment_exports (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  format TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  exported_by TEXT NOT NULL,
  exported_at TEXT NOT NULL,
  external_ref TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_exports_proposal ON payment_exports(tenant_id, proposal_id);

CREATE TABLE IF NOT EXISTS payment_reconciliations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  source TEXT NOT NULL,
  matched_lines INTEGER NOT NULL,
  unmatched_lines INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  imported_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_reconciliations_proposal
  ON payment_reconciliations(tenant_id, proposal_id);

CREATE TABLE IF NOT EXISTS subsidiary_supplier_change_policies (
  tenant_id TEXT NOT NULL,
  subsidiary_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  policy_sequence INTEGER NOT NULL,
  approver_role TEXT NOT NULL,
  require_separate_verifier INTEGER NOT NULL,
  require_separate_approver INTEGER NOT NULL,
  require_confirmed_verification INTEGER NOT NULL,
  allow_approval_override INTEGER NOT NULL,
  approval_expires_after_minutes INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (tenant_id, subsidiary_id)
);
`;

export interface DatabaseOptions {
  /**
   * SQLite synchronous mode. Defaults to SQLite's own default (FULL).
   * Tests may set "OFF" to avoid fsync costs; production should keep FULL/NORMAL.
   */
  synchronous?: "FULL" | "NORMAL" | "OFF";
}

export const SCHEMA_VERSION = 2;

interface SchemaMigration {
  version: number;
  description: string;
  up: (handle: DatabaseSync) => void;
}

function hasColumn(handle: DatabaseSync, table: string, column: string): boolean {
  const columns = handle.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return columns.some((entry) => entry.name === column);
}

function ensureColumn(
  handle: DatabaseSync,
  table: string,
  column: string,
  migration: string,
): void {
  const columns = handle.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (columns.length > 0 && !columns.some((entry) => entry.name === column)) {
    handle.exec(migration);
  }
}

const MIGRATIONS: SchemaMigration[] = [
  {
    version: 1,
    description: "baseline schema",
    up: (handle) => {
      handle.exec(SCHEMA);
      if (!hasColumn(handle, "proposals", "created_by")) {
        handle.exec("ALTER TABLE proposals ADD COLUMN created_by TEXT");
      }
      ensureColumn(
        handle,
        "supplier_change_cases",
        "escalated",
        "ALTER TABLE supplier_change_cases ADD COLUMN escalated INTEGER NOT NULL DEFAULT 0",
      );
      ensureColumn(
        handle,
        "supplier_verification_records",
        "change_set_hash",
        "ALTER TABLE supplier_verification_records ADD COLUMN change_set_hash TEXT NOT NULL DEFAULT ''",
      );
      ensureColumn(
        handle,
        "documents",
        "subsidiary_id",
        "ALTER TABLE documents ADD COLUMN subsidiary_id TEXT",
      );
      ensureColumn(
        handle,
        "cases",
        "subsidiary_id",
        "ALTER TABLE cases ADD COLUMN subsidiary_id TEXT",
      );
      ensureColumn(
        handle,
        "suppliers",
        "subsidiary_id",
        "ALTER TABLE suppliers ADD COLUMN subsidiary_id TEXT",
      );
    },
  },
  {
    version: 2,
    description: "supplier shares",
    up: (handle) => {
      handle.exec(`
        CREATE TABLE IF NOT EXISTS supplier_shares (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          supplier_id TEXT NOT NULL,
          shared_by TEXT NOT NULL,
          shared_at TEXT NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_supplier_shares_supplier
          ON supplier_shares(tenant_id, supplier_id);
        CREATE INDEX IF NOT EXISTS idx_supplier_shares_tenant
          ON supplier_shares(tenant_id, shared_at);
      `);
    },
  },
];

export class Database {
  readonly handle: DatabaseSync;

  constructor(filePath: string, options: DatabaseOptions = {}) {
    mkdirSync(dirname(filePath), { recursive: true });
    this.handle = new DatabaseSync(filePath);
    this.handle.exec("PRAGMA journal_mode = WAL");
    this.handle.exec("PRAGMA foreign_keys = ON");
    this.handle.exec("PRAGMA busy_timeout = 5000");
    if (options.synchronous) {
      this.handle.exec(`PRAGMA synchronous = ${options.synchronous}`);
    }
    this.migrate();
  }

  get schemaVersion(): number {
    return this.readSchemaVersion();
  }

  private readSchemaVersion(): number {
    const row = this.handle.prepare("PRAGMA user_version").get() as
      { user_version?: number } | undefined;
    return Number(row?.user_version ?? 0);
  }

  private migrate(): void {
    const current = this.readSchemaVersion();
    if (current > SCHEMA_VERSION) {
      throw new Error(
        `Database schema version ${current} is newer than the supported version ${SCHEMA_VERSION}`,
      );
    }
    for (const migration of MIGRATIONS) {
      if (migration.version <= current) continue;
      this.transaction(() => {
        migration.up(this.handle);
        this.handle.exec(`PRAGMA user_version = ${migration.version}`);
      });
    }
  }

  close(): void {
    this.handle.close();
  }

  transaction<T>(work: () => T): T {
    this.handle.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.handle.exec("COMMIT");
      return result;
    } catch (error) {
      this.handle.exec("ROLLBACK");
      throw error;
    }
  }

  prepare(sql: string) {
    return this.handle.prepare(sql);
  }
}

export function defaultDatabasePath(): string {
  return process.env.INVOICE_DB_PATH ?? "data/agentic-invoice.db";
}

let sharedDatabase: Database | undefined;

export function getDatabase(filePath = defaultDatabasePath()): Database {
  if (!sharedDatabase) {
    sharedDatabase = new Database(filePath);
  }
  return sharedDatabase;
}

export function resetDatabaseForTests(): void {
  sharedDatabase?.close();
  sharedDatabase = undefined;
}
