import { z } from "zod";
import type { UUID } from "./ids";
import type { Principal } from "./config";
import {
  ROLES,
  VERIFICATION_OUTCOMES,
  type ActorType,
  type Role,
  type VerificationOutcome,
} from "./enums";

export const SUPPLIER_CHANGE_STATUSES = [
  "new",
  "verification_required",
  "awaiting_approval",
  "approved",
  "rejected",
  "applying",
  "applied",
  "uncertain",
  "cancelled",
] as const;
export type SupplierChangeStatus = (typeof SUPPLIER_CHANGE_STATUSES)[number];

export const SUPPLIER_CHANGE_REQUEST_SOURCES = [
  "manual",
  "invoice",
  "email_connector",
  "erp_connector",
] as const;
export type SupplierChangeRequestSource = (typeof SUPPLIER_CHANGE_REQUEST_SOURCES)[number];

export const VERIFICATION_CHANNELS = ["phone", "secure_portal", "other_approved"] as const;
export type VerificationChannel = (typeof VERIFICATION_CHANNELS)[number];

export const SUPPLIER_CHANGE_DECISIONS = ["approved", "rejected", "needs_more_evidence"] as const;
export type SupplierChangeDecision = (typeof SUPPLIER_CHANGE_DECISIONS)[number];

export const SUPPLIER_FIELDS = [
  "legalName",
  "contactEmail",
  "contactPhone",
  "addressLine",
  "bankAccountIban",
  "bankAccountBic",
] as const;
export type SupplierFieldName = (typeof SUPPLIER_FIELDS)[number];

export const SENSITIVE_SUPPLIER_FIELDS: readonly SupplierFieldName[] = [
  "bankAccountIban",
  "bankAccountBic",
];

export const SUPPLIER_CHANGE_RISK_FLAGS = [
  "new_supplier",
  "payment_destination_change",
  "legal_identity_change",
  "contact_change",
  "address_change",
] as const;
export type SupplierChangeRiskFlag = (typeof SUPPLIER_CHANGE_RISK_FLAGS)[number];

export const SUPPLIER_CHANGE_POLICY_VERSION = "supplier-change-v1";

export function supplierChangePolicyVersion(sequence: number): string {
  return `supplier-change-v${sequence}`;
}

export const SUPPLIER_CHANGE_AUDIT_EVENT_TYPES = {
  CASE_CREATED: "supplier_change.case_created",
  FIELDS_CHANGED: "supplier_change.fields_changed",
  VERIFICATION_RECORDED: "supplier_change.verification_recorded",
  APPROVAL_PROPOSED: "supplier_change.approval_proposed",
  APPROVAL_DECIDED: "supplier_change.approval_decided",
  APPLY_REQUESTED: "supplier_change.apply_requested",
  APPLY_CONFIRMED: "supplier_change.apply_confirmed",
  APPLY_UNCERTAIN: "supplier_change.apply_uncertain",
  RECONCILED: "supplier_change.reconciled",
  CASE_CANCELLED: "supplier_change.case_cancelled",
  CASE_REOPENED: "supplier_change.case_reopened",
  CASE_ESCALATED: "supplier_change.case_escalated",
} as const;

export interface SupplierRecord {
  id: UUID;
  tenantId: UUID;
  subsidiaryId: UUID | null;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  addressLine: string | null;
  bankAccountIban: string | null;
  bankAccountBic: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TrustedSupplierContact {
  id: UUID;
  tenantId: UUID;
  supplierId: UUID;
  name: string;
  channel: VerificationChannel;
  value: string;
  active: boolean;
  establishedAt: string;
  establishedBy: UUID;
}

export interface SupplierChangeFieldRecord {
  id: UUID;
  tenantId: UUID;
  caseId: UUID;
  fieldName: SupplierFieldName;
  currentValue: string | null;
  proposedValue: string;
  sourceDocumentRef: string | null;
  verifiedValue: string | null;
  sensitive: boolean;
  createdAt: string;
}

export interface SupplierChangeCaseRecord {
  id: UUID;
  tenantId: UUID;
  supplierId: UUID | null;
  supplierVersion: number | null;
  status: SupplierChangeStatus;
  requestSource: SupplierChangeRequestSource;
  requesterId: UUID;
  reason: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  changeSetHash: string;
  riskFlags: SupplierChangeRiskFlag[];
  applyStatus: "none" | "applied" | "uncertain";
  externalRef: string | null;
  appliedAt: string | null;
  escalated: boolean;
}

export interface SupplierVerificationRecord {
  id: UUID;
  tenantId: UUID;
  caseId: UUID;
  verifierId: UUID;
  trustedContactRef: UUID;
  channel: VerificationChannel;
  changeSetHash: string;
  attemptedAt: string;
  outcome: VerificationOutcome;
  evidenceRef: string | null;
  notesRedacted: string | null;
  createdAt: string;
}

export interface SupplierChangeApprovalRecord {
  id: UUID;
  tenantId: UUID;
  caseId: UUID;
  approverId: UUID | null;
  changeSetHash: string;
  status: "pending" | "decided" | "expired";
  decision: SupplierChangeDecision | null;
  reason: string | null;
  overrideVerification: boolean;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
}

export interface SupplierChangeAuditEvent {
  id: UUID;
  tenantId: UUID;
  caseId: UUID;
  actorType: ActorType;
  actorId: string;
  eventType: string;
  timestamp: string;
  correlationId: string;
  sourceRef: string | null;
  payload: Record<string, unknown>;
}

export interface SupplierChangeAuditEventInput {
  tenantId: UUID;
  caseId: UUID;
  actorType: ActorType;
  actorId: string;
  eventType: string;
  correlationId: string;
  sourceRef?: string | null;
  timestamp?: string;
  payload?: Record<string, unknown>;
}

export interface SupplierChangePolicy {
  approverRole: Role;
  requireSeparateVerifier: boolean;
  requireSeparateApprover: boolean;
  requireConfirmedVerification: boolean;
  allowApprovalOverride: boolean;
  approvalExpiresAfterMinutes: number;
}

export function defaultSupplierChangePolicy(): SupplierChangePolicy {
  return {
    approverRole: "admin",
    requireSeparateVerifier: true,
    requireSeparateApprover: true,
    requireConfirmedVerification: true,
    allowApprovalOverride: true,
    approvalExpiresAfterMinutes: 15,
  };
}

export interface SupplierChangePolicyRecord extends SupplierChangePolicy {
  tenantId: UUID;
  subsidiaryId: UUID | null;
  policyVersion: string;
  updatedAt: string;
  updatedBy: UUID | null;
}

export const supplierChangePolicyInputSchema = z
  .object({
    approverRole: z.enum(ROLES),
    requireSeparateVerifier: z.boolean(),
    requireSeparateApprover: z.boolean(),
    requireConfirmedVerification: z.boolean(),
    allowApprovalOverride: z.boolean(),
    approvalExpiresAfterMinutes: z.number().int().min(1).max(1440),
  })
  .strict();

export type SupplierChangePolicyInput = z.infer<typeof supplierChangePolicyInputSchema>;

export function isSupplierFieldName(value: string): value is SupplierFieldName {
  return (SUPPLIER_FIELDS as readonly string[]).includes(value);
}

export function isSensitiveSupplierField(fieldName: string): boolean {
  return (SENSITIVE_SUPPLIER_FIELDS as readonly string[]).includes(fieldName);
}

export function normalizeSupplierFieldValue(
  fieldName: string,
  value: string | null,
): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  switch (fieldName) {
    case "bankAccountIban":
      return trimmed.replace(/[\s-]+/g, "").toUpperCase();
    case "bankAccountBic":
      return trimmed.toUpperCase();
    case "contactEmail":
      return trimmed.toLowerCase();
    case "contactPhone":
      return trimmed.replace(/[^\d+]/g, "");
    default:
      return trimmed;
  }
}

export function maskSupplierFieldValue(fieldName: string, value: string | null): string | null {
  if (value === null) return null;
  if (fieldName === "bankAccountIban") {
    const normalized = value.replace(/[\s-]+/g, "").toUpperCase();
    if (normalized.length <= 8) return "••••";
    return `${normalized.slice(0, 4)} •••• •••• ${normalized.slice(-4)}`;
  }
  if (fieldName === "bankAccountBic") {
    const normalized = value.trim().toUpperCase();
    return normalized.length <= 4 ? "••••" : `${normalized.slice(0, 4)}•••`;
  }
  if (fieldName === "contactEmail") {
    const [local, ...rest] = value.split("@");
    const domain = rest.join("@");
    if (!domain) return "•••";
    return `${local.slice(0, 1)}•••@${domain}`;
  }
  if (fieldName === "contactPhone") {
    const digits = value.replace(/\D/g, "");
    return digits.length <= 4 ? "•••" : `••• ${digits.slice(-4)}`;
  }
  return value;
}

export function canViewSensitiveSupplierFields(principal: Principal): boolean {
  return principal.roles.includes("admin");
}

export function maskSupplierRecord(record: SupplierRecord, mask: boolean): SupplierRecord {
  if (!mask) return record;
  return {
    ...record,
    contactEmail: maskSupplierFieldValue("contactEmail", record.contactEmail),
    contactPhone: maskSupplierFieldValue("contactPhone", record.contactPhone),
    bankAccountIban: maskSupplierFieldValue("bankAccountIban", record.bankAccountIban),
    bankAccountBic: maskSupplierFieldValue("bankAccountBic", record.bankAccountBic),
  };
}

export function deriveSupplierChangeRiskFlags(input: {
  supplierId: UUID | null;
  fieldNames: string[];
}): SupplierChangeRiskFlag[] {
  const flags = new Set<SupplierChangeRiskFlag>();
  if (!input.supplierId) flags.add("new_supplier");
  if (input.fieldNames.some((name) => name === "bankAccountIban" || name === "bankAccountBic")) {
    flags.add("payment_destination_change");
  }
  if (input.fieldNames.includes("legalName")) flags.add("legal_identity_change");
  if (input.fieldNames.some((name) => name === "contactEmail" || name === "contactPhone")) {
    flags.add("contact_change");
  }
  if (input.fieldNames.includes("addressLine")) flags.add("address_change");
  return [...flags];
}

export interface SupplierChangeSetEntry {
  fieldName: string;
  currentValue: string | null;
  proposedValue: string;
}

export function canonicalChangeSet(input: {
  supplierId: UUID | null;
  supplierVersion: number | null;
  entries: SupplierChangeSetEntry[];
}): string {
  const entries = [...input.entries]
    .sort((left, right) => left.fieldName.localeCompare(right.fieldName))
    .map((entry) => ({
      fieldName: entry.fieldName,
      current: normalizeSupplierFieldValue(entry.fieldName, entry.currentValue),
      proposed: normalizeSupplierFieldValue(entry.fieldName, entry.proposedValue),
    }));
  return JSON.stringify({
    supplierId: input.supplierId,
    supplierVersion: input.supplierVersion,
    entries,
  });
}

export function redactVerificationNotes(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const redacted = notes
    .replace(
      /\b[A-Z]{2}\d{2}[A-Z0-9 ]{10,30}\b/gi,
      (match) => maskSupplierFieldValue("bankAccountIban", match) ?? "••••",
    )
    .replace(
      /\b\d[\d\s-]{8,}\d\b/g,
      (match) => maskSupplierFieldValue("contactPhone", match) ?? "•••",
    );
  return redacted.slice(0, 500);
}

export const supplierChangeFieldInputSchema = z
  .object({
    fieldName: z.enum(SUPPLIER_FIELDS),
    proposedValue: z.string().min(1).max(200),
    sourceDocumentRef: z.string().min(1).max(200).optional(),
  })
  .strict();

export const createSupplierChangeCaseInputSchema = z
  .object({
    supplierId: z.string().uuid().optional(),
    requestSource: z.enum(SUPPLIER_CHANGE_REQUEST_SOURCES).default("manual"),
    reason: z.string().min(3).max(1000),
    fields: z.array(supplierChangeFieldInputSchema).min(1).max(12),
  })
  .strict();

export type CreateSupplierChangeCaseInput = z.input<typeof createSupplierChangeCaseInputSchema>;

export const recordSupplierVerificationInputSchema = z
  .object({
    trustedContactRef: z.string().uuid(),
    channel: z.enum(VERIFICATION_CHANNELS),
    outcome: z.enum(VERIFICATION_OUTCOMES),
    evidenceRef: z.string().min(1).max(200).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict();

export type RecordSupplierVerificationInput = z.infer<typeof recordSupplierVerificationInputSchema>;

export const proposeSupplierChangeApprovalInputSchema = z
  .object({
    reason: z.string().min(3).max(1000),
    overrideVerification: z.boolean().optional(),
  })
  .strict();

export const decideSupplierChangeApprovalInputSchema = z
  .object({
    decision: z.enum(SUPPLIER_CHANGE_DECISIONS),
    reason: z.string().min(3).max(1000),
  })
  .strict();

export const registerSupplierInputSchema = z
  .object({
    subsidiaryId: z.string().uuid().optional(),
    name: z.string().min(1).max(200),
    contactEmail: z.string().email().max(200).nullable().optional(),
    contactPhone: z.string().min(3).max(50).nullable().optional(),
    addressLine: z.string().min(1).max(300).nullable().optional(),
    bankAccountIban: z.string().min(8).max(34).nullable().optional(),
    bankAccountBic: z.string().min(8).max(11).nullable().optional(),
  })
  .strict();

export type RegisterSupplierInput = z.infer<typeof registerSupplierInputSchema>;

export const registerTrustedContactInputSchema = z
  .object({
    supplierId: z.string().uuid(),
    name: z.string().min(1).max(200),
    channel: z.enum(VERIFICATION_CHANNELS),
    value: z.string().min(3).max(200),
  })
  .strict();

export type RegisterTrustedContactInput = z.infer<typeof registerTrustedContactInputSchema>;
