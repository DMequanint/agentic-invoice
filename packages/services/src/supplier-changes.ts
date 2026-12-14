import {
  AUDIT_EVENT_TYPES,
  SUPPLIER_CHANGE_AUDIT_EVENT_TYPES,
  SUPPLIER_CHANGE_POLICY_VERSION,
  asUUID,
  badRequestError,
  canViewSensitiveSupplierFields,
  canonicalChangeSet,
  createSupplierChangeCaseInputSchema,
  decideSupplierChangeApprovalInputSchema,
  defaultSupplierChangePolicy,
  deriveSupplierChangeRiskFlags,
  forbiddenError,
  isSensitiveSupplierField,
  maskSupplierFieldValue,
  newUUID,
  normalizeSupplierFieldValue,
  notFoundError,
  proposeSupplierChangeApprovalInputSchema,
  recordSupplierVerificationInputSchema,
  redactVerificationNotes,
  registerSupplierInputSchema,
  registerTrustedContactInputSchema,
  supplierChangePolicyInputSchema,
  supplierChangePolicyVersion,
  versionConflictError,
  type CreateSupplierChangeCaseInput,
  type Principal,
  type RegisterSupplierInput,
  type RegisterTrustedContactInput,
  type SupplierChangeApprovalRecord,
  type SupplierChangeAuditEvent,
  type SupplierChangeCaseRecord,
  type SupplierChangeDecision,
  type SupplierChangeFieldRecord,
  type SupplierChangePolicyRecord,
  type SupplierChangeStatus,
  type SupplierFieldName,
  type SupplierRecord,
  type SupplierVerificationRecord,
  type TrustedSupplierContact,
  type UUID,
} from "@invoice/domain";
import { actionFingerprint, requireRole } from "@invoice/infra";
import type { ServiceContext } from "./context";
import type { SupplierDirectoryWriteResult } from "./supplier-directory";
import { listSubsidiaries, resolveSubsidiary } from "./subsidiaries";

const VERIFIABLE_STATUSES: readonly SupplierChangeStatus[] = ["verification_required"];
const PROPOSABLE_STATUSES: readonly SupplierChangeStatus[] = [
  "verification_required",
  "awaiting_approval",
];
const AMENDABLE_STATUSES: readonly SupplierChangeStatus[] = [
  "verification_required",
  "awaiting_approval",
  "approved",
  "uncertain",
];
const CANCELLABLE_STATUSES: readonly SupplierChangeStatus[] = [
  "new",
  "verification_required",
  "awaiting_approval",
  "approved",
  "rejected",
  "uncertain",
];
const REOPENABLE_STATUSES: readonly SupplierChangeStatus[] = ["rejected", "cancelled", "uncertain"];

type SupplierPatch = Partial<
  Pick<
    SupplierRecord,
    "name" | "contactEmail" | "contactPhone" | "addressLine" | "bankAccountIban" | "bankAccountBic"
  >
>;

export interface SupplierChangeMutationBase {
  principal: Principal;
  correlationId: string;
  idempotencyKey: string;
}

export interface SupplierChangeCaseDetail {
  case: SupplierChangeCaseRecord;
  supplier: SupplierRecord | null;
  fields: SupplierChangeFieldRecord[];
  verifications: SupplierVerificationRecord[];
  approvals: SupplierChangeApprovalRecord[];
  auditEvents: SupplierChangeAuditEvent[];
  trustedContacts: TrustedSupplierContact[];
  latestVerification: SupplierVerificationRecord | null;
  canViewSensitiveValues: boolean;
}

function parseInput<T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T } },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success || result.data === undefined) {
    throw badRequestError("error.supplierChange.invalidInput");
  }
  return result.data;
}

function idempotent<T>(
  context: ServiceContext,
  tenantId: UUID,
  scope: string,
  key: string,
  work: () => T,
): T {
  const cached = context.repos.idempotency.get(tenantId, scope, key);
  if (cached !== null) return cached as T;
  const result = work();
  context.repos.idempotency.put(tenantId, scope, key, result);
  return result;
}

export function getSupplierChangePolicy(
  context: ServiceContext,
  tenantId: UUID,
  subsidiaryId?: UUID | null,
): SupplierChangePolicyRecord {
  if (subsidiaryId) {
    const override = context.repos.subsidiaryPolicies.findBySubsidiary(tenantId, subsidiaryId);
    if (override) return override;
  }
  const stored = context.repos.supplierChangePolicies.findByTenant(tenantId);
  if (stored) return stored;
  return {
    tenantId,
    subsidiaryId: null,
    ...defaultSupplierChangePolicy(),
    policyVersion: SUPPLIER_CHANGE_POLICY_VERSION,
    updatedAt: new Date(0).toISOString(),
    updatedBy: null,
  };
}

export function updateSupplierChangePolicy(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { policy: unknown; subsidiaryId?: UUID | null },
): SupplierChangePolicyRecord {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "supplier.change.policy", input.idempotencyKey, () => {
    const parsed = parseInput(supplierChangePolicyInputSchema, input.policy);
    const subsidiary = input.subsidiaryId
      ? resolveSubsidiary(context, input.principal, input.subsidiaryId)
      : null;
    const current = getSupplierChangePolicy(context, tenantId, subsidiary?.id ?? null);
    const currentSequence = Number(current.policyVersion.split("-v").at(-1) ?? 1);
    const record: SupplierChangePolicyRecord = {
      tenantId,
      subsidiaryId: subsidiary?.id ?? null,
      ...parsed,
      policyVersion: supplierChangePolicyVersion(currentSequence + 1),
      updatedAt: new Date().toISOString(),
      updatedBy: input.principal.userId,
    };
    context.db.transaction(() => {
      if (subsidiary) {
        context.repos.subsidiaryPolicies.upsert({
          ...record,
          subsidiaryId: subsidiary.id,
        });
      } else {
        context.repos.supplierChangePolicies.upsert(record);
      }
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.SUPPLIER_POLICY_UPDATED,
        correlationId: input.correlationId,
        payload: {
          subsidiaryId: record.subsidiaryId,
          policyVersion: record.policyVersion,
          previousPolicyVersion: current.policyVersion,
          approverRole: record.approverRole,
          requireSeparateVerifier: record.requireSeparateVerifier,
          requireSeparateApprover: record.requireSeparateApprover,
          requireConfirmedVerification: record.requireConfirmedVerification,
          allowApprovalOverride: record.allowApprovalOverride,
          approvalExpiresAfterMinutes: record.approvalExpiresAfterMinutes,
        },
      });
    });
    return record;
  });
}

function supplierFieldValue(supplier: SupplierRecord, fieldName: SupplierFieldName): string | null {
  switch (fieldName) {
    case "legalName":
      return supplier.name;
    case "contactEmail":
      return supplier.contactEmail;
    case "contactPhone":
      return supplier.contactPhone;
    case "addressLine":
      return supplier.addressLine;
    case "bankAccountIban":
      return supplier.bankAccountIban;
    case "bankAccountBic":
      return supplier.bankAccountBic;
  }
}

function supplierPatchFromFields(
  fields: Array<{ fieldName: SupplierFieldName; proposedValue: string }>,
): SupplierPatch {
  const patch: SupplierPatch = {};
  for (const field of fields) {
    const value = normalizeSupplierFieldValue(field.fieldName, field.proposedValue);
    switch (field.fieldName) {
      case "legalName":
        patch.name = value ?? "";
        break;
      case "contactEmail":
        patch.contactEmail = value;
        break;
      case "contactPhone":
        patch.contactPhone = value;
        break;
      case "addressLine":
        patch.addressLine = value;
        break;
      case "bankAccountIban":
        patch.bankAccountIban = value;
        break;
      case "bankAccountBic":
        patch.bankAccountBic = value;
        break;
    }
  }
  return patch;
}

function changeSetHash(
  supplierId: UUID | null,
  supplierVersion: number | null,
  fields: Array<{ fieldName: string; currentValue: string | null; proposedValue: string }>,
): string {
  return actionFingerprint(canonicalChangeSet({ supplierId, supplierVersion, entries: fields }));
}

function maskContactValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) return "•••";
  return `••••${trimmed.slice(-4)}`;
}

function supplierView(principal: Principal, supplier: SupplierRecord): SupplierRecord {
  const maskBank = !canViewSensitiveSupplierFields(principal);
  const maskContacts = !principal.roles.includes("reviewer");
  if (!maskBank && !maskContacts) return supplier;
  return {
    ...supplier,
    contactEmail: maskContacts
      ? maskSupplierFieldValue("contactEmail", supplier.contactEmail)
      : supplier.contactEmail,
    contactPhone: maskContacts
      ? maskSupplierFieldValue("contactPhone", supplier.contactPhone)
      : supplier.contactPhone,
    bankAccountIban: maskBank
      ? maskSupplierFieldValue("bankAccountIban", supplier.bankAccountIban)
      : supplier.bankAccountIban,
    bankAccountBic: maskBank
      ? maskSupplierFieldValue("bankAccountBic", supplier.bankAccountBic)
      : supplier.bankAccountBic,
  };
}

function fieldView(
  principal: Principal,
  field: SupplierChangeFieldRecord,
): SupplierChangeFieldRecord {
  if (canViewSensitiveSupplierFields(principal) || !field.sensitive) return field;
  return {
    ...field,
    currentValue: maskSupplierFieldValue(field.fieldName, field.currentValue),
    proposedValue:
      maskSupplierFieldValue(field.fieldName, field.proposedValue) ?? field.proposedValue,
    verifiedValue: field.verifiedValue ? "•••" : null,
  };
}

function loadCase(context: ServiceContext, tenantId: UUID, caseId: UUID): SupplierChangeCaseRecord {
  const record = context.repos.supplierChangeCases.findById(tenantId, caseId);
  if (!record) throw notFoundError("error.supplierChange.notFound", {}, { caseId });
  return record;
}

function policyForCase(
  context: ServiceContext,
  tenantId: UUID,
  record: SupplierChangeCaseRecord,
): SupplierChangePolicyRecord {
  const supplier = record.supplierId
    ? context.repos.suppliers.findById(tenantId, record.supplierId)
    : null;
  return getSupplierChangePolicy(context, tenantId, supplier?.subsidiaryId ?? null);
}

function assertStatus(
  record: SupplierChangeCaseRecord,
  allowed: readonly SupplierChangeStatus[],
): void {
  if (!allowed.includes(record.status)) {
    throw badRequestError("error.supplierChange.invalidStatus", { status: record.status });
  }
}

function supplierMatchesFields(
  supplier: SupplierRecord,
  fields: SupplierChangeFieldRecord[],
): boolean {
  return fields.every(
    (field) =>
      normalizeSupplierFieldValue(
        field.fieldName,
        supplierFieldValue(supplier, field.fieldName),
      ) === normalizeSupplierFieldValue(field.fieldName, field.proposedValue),
  );
}

export function registerSupplier(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { data: RegisterSupplierInput },
): SupplierRecord {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;
  const data = parseInput(registerSupplierInputSchema, input.data);
  if (!data.name.trim()) throw badRequestError("error.supplier.nameRequired");

  return idempotent(context, tenantId, "supplier.register", input.idempotencyKey, () => {
    const subsidiary = resolveSubsidiary(
      context,
      input.principal,
      data.subsidiaryId ? asUUID(data.subsidiaryId) : null,
    );
    const timestamp = new Date().toISOString();
    const supplier: SupplierRecord = {
      id: newUUID(),
      tenantId,
      subsidiaryId: subsidiary.id,
      name: data.name.trim(),
      contactEmail: data.contactEmail ?? null,
      contactPhone: data.contactPhone ?? null,
      addressLine: data.addressLine ?? null,
      bankAccountIban: data.bankAccountIban
        ? normalizeSupplierFieldValue("bankAccountIban", data.bankAccountIban)
        : null,
      bankAccountBic: data.bankAccountBic
        ? normalizeSupplierFieldValue("bankAccountBic", data.bankAccountBic)
        : null,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    context.db.transaction(() => {
      context.repos.suppliers.insert(supplier);
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.SUPPLIER_REGISTERED,
        correlationId: input.correlationId,
        payload: {
          supplierId: supplier.id,
          subsidiaryId: subsidiary.id,
          hasBankDetails: Boolean(supplier.bankAccountIban),
        },
      });
    });
    return supplierView(input.principal, supplier);
  });
}

export function registerTrustedSupplierContact(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { data: RegisterTrustedContactInput },
): TrustedSupplierContact {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;
  const data = parseInput(registerTrustedContactInputSchema, input.data);

  return idempotent(
    context,
    tenantId,
    "supplier.trusted_contact.register",
    input.idempotencyKey,
    () => {
      const supplier = context.repos.suppliers.findById(tenantId, asUUID(data.supplierId));
      if (!supplier)
        throw notFoundError("error.supplier.notFound", {}, { supplierId: data.supplierId });
      const contact: TrustedSupplierContact = {
        id: newUUID(),
        tenantId,
        supplierId: supplier.id,
        name: data.name.trim(),
        channel: data.channel,
        value: data.value.trim(),
        active: true,
        establishedAt: new Date().toISOString(),
        establishedBy: input.principal.userId,
      };
      context.db.transaction(() => {
        context.repos.trustedContacts.insert(contact);
        context.repos.audit.insert({
          tenantId,
          actorType: "user",
          actorId: input.principal.userId,
          eventType: AUDIT_EVENT_TYPES.SUPPLIER_TRUSTED_CONTACT_REGISTERED,
          correlationId: input.correlationId,
          payload: {
            supplierId: supplier.id,
            trustedContactId: contact.id,
            channel: contact.channel,
          },
        });
      });
      return contact;
    },
  );
}

export function listSuppliers(context: ServiceContext, principal: Principal): SupplierRecord[] {
  const allowed = new Set(listSubsidiaries(context, principal).map((subsidiary) => subsidiary.id));
  return context.repos.suppliers
    .list(principal.tenantId)
    .filter((supplier) => supplier.subsidiaryId !== null && allowed.has(supplier.subsidiaryId))
    .map((supplier) => supplierView(principal, supplier));
}

export function getSupplier(
  context: ServiceContext,
  principal: Principal,
  supplierId: UUID,
): SupplierRecord | null {
  const supplier = context.repos.suppliers.findById(principal.tenantId, supplierId);
  return supplier ? supplierView(principal, supplier) : null;
}

export function listTrustedContacts(
  context: ServiceContext,
  principal: Principal,
  supplierId: UUID,
): TrustedSupplierContact[] {
  const contacts = context.repos.trustedContacts.findBySupplier(principal.tenantId, supplierId);
  const mask = !canViewSensitiveSupplierFields(principal);
  return contacts.map((contact) =>
    mask ? { ...contact, value: maskContactValue(contact.value) } : contact,
  );
}

export function createSupplierChangeCase(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { request: CreateSupplierChangeCaseInput },
): SupplierChangeCaseRecord {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;
  const request = parseInput(createSupplierChangeCaseInputSchema, input.request);

  return idempotent(context, tenantId, "supplier.change.create", input.idempotencyKey, () => {
    const supplier = request.supplierId
      ? context.repos.suppliers.findById(tenantId, asUUID(request.supplierId))
      : null;
    if (request.supplierId && !supplier) {
      throw notFoundError("error.supplier.notFound", {}, { supplierId: request.supplierId });
    }

    const seen = new Set<string>();
    const entries = request.fields.map((field) => {
      if (seen.has(field.fieldName)) {
        throw badRequestError("error.supplierChange.duplicateField");
      }
      seen.add(field.fieldName);
      const currentValue = supplier ? supplierFieldValue(supplier, field.fieldName) : null;
      if (
        normalizeSupplierFieldValue(field.fieldName, currentValue) ===
        normalizeSupplierFieldValue(field.fieldName, field.proposedValue)
      ) {
        throw badRequestError("error.supplierChange.fieldUnchanged", {
          field: field.fieldName,
        });
      }
      return {
        fieldName: field.fieldName,
        currentValue,
        proposedValue: field.proposedValue.trim(),
        sourceDocumentRef: field.sourceDocumentRef ?? null,
      };
    });

    const supplierVersion = supplier?.version ?? null;
    const hash = changeSetHash(supplier?.id ?? null, supplierVersion, entries);
    const riskFlags = deriveSupplierChangeRiskFlags({
      supplierId: supplier?.id ?? null,
      fieldNames: entries.map((entry) => entry.fieldName),
    });
    const timestamp = new Date().toISOString();
    const record: SupplierChangeCaseRecord = {
      id: newUUID(),
      tenantId,
      supplierId: supplier?.id ?? null,
      supplierVersion,
      status: "verification_required",
      requestSource: request.requestSource,
      requesterId: input.principal.userId,
      reason: request.reason.trim(),
      createdAt: timestamp,
      updatedAt: timestamp,
      version: 1,
      changeSetHash: hash,
      riskFlags,
      applyStatus: "none",
      externalRef: null,
      appliedAt: null,
      escalated: false,
    };
    const fields: SupplierChangeFieldRecord[] = entries.map((entry) => ({
      id: newUUID(),
      tenantId,
      caseId: record.id,
      fieldName: entry.fieldName,
      currentValue: entry.currentValue,
      proposedValue: entry.proposedValue,
      sourceDocumentRef: entry.sourceDocumentRef,
      verifiedValue: null,
      sensitive: isSensitiveSupplierField(entry.fieldName),
      createdAt: timestamp,
    }));

    context.db.transaction(() => {
      context.repos.supplierChangeCases.insert(record);
      context.repos.supplierChangeFields.insertMany(fields);
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: record.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.CASE_CREATED,
        correlationId: input.correlationId,
        sourceRef: supplier ? `supplier:${supplier.id}` : "supplier:new",
        payload: {
          supplierId: record.supplierId,
          supplierVersion,
          requestSource: record.requestSource,
          fieldNames: entries.map((entry) => entry.fieldName),
          riskFlags,
          changeSetHash: hash,
        },
      });
    });
    return record;
  });
}

export function listSupplierChangeCases(
  context: ServiceContext,
  principal: Principal,
  filters: {
    status?: SupplierChangeStatus;
    supplierId?: UUID;
    cursor?: string;
    limit?: number;
  } = {},
): { items: SupplierChangeCaseRecord[]; nextCursor: string | null } {
  return context.repos.supplierChangeCases.list(principal.tenantId, filters);
}

export function getSupplierChangeCase(
  context: ServiceContext,
  principal: Principal,
  caseId: UUID,
): SupplierChangeCaseDetail {
  const record = loadCase(context, principal.tenantId, caseId);
  const supplier = record.supplierId
    ? context.repos.suppliers.findById(principal.tenantId, record.supplierId)
    : null;
  const contacts = record.supplierId
    ? context.repos.trustedContacts.findBySupplier(principal.tenantId, record.supplierId)
    : [];
  const maskContacts = !canViewSensitiveSupplierFields(principal);
  return {
    case: record,
    supplier: supplier ? supplierView(principal, supplier) : null,
    fields: context.repos.supplierChangeFields
      .findByCaseId(principal.tenantId, caseId)
      .map((field) => fieldView(principal, field)),
    verifications: context.repos.supplierVerifications.findByCaseId(principal.tenantId, caseId),
    approvals: context.repos.supplierChangeApprovals.findByCaseId(principal.tenantId, caseId),
    auditEvents: context.repos.supplierChangeAudit.findByCaseId(principal.tenantId, caseId),
    trustedContacts: contacts
      .filter((contact) => contact.active)
      .map((contact) =>
        maskContacts ? { ...contact, value: maskContactValue(contact.value) } : contact,
      ),
    latestVerification: context.repos.supplierVerifications.findLatest(principal.tenantId, caseId),
    canViewSensitiveValues: canViewSensitiveSupplierFields(principal),
  };
}

export function amendSupplierChangeFields(
  context: ServiceContext,
  input: SupplierChangeMutationBase & {
    caseId: UUID;
    expectedVersion: number;
    request: CreateSupplierChangeCaseInput;
  },
): SupplierChangeCaseRecord {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;
  const request = parseInput(createSupplierChangeCaseInputSchema, input.request);

  return idempotent(context, tenantId, "supplier.change.amend", input.idempotencyKey, () => {
    const current = loadCase(context, tenantId, input.caseId);
    assertStatus(current, AMENDABLE_STATUSES);
    const supplier = current.supplierId
      ? context.repos.suppliers.findById(tenantId, current.supplierId)
      : null;
    if (current.supplierId && !supplier) {
      throw notFoundError("error.supplier.notFound", {}, { supplierId: current.supplierId });
    }
    const seen = new Set<string>();
    const entries = request.fields.map((field) => {
      if (seen.has(field.fieldName)) throw badRequestError("error.supplierChange.duplicateField");
      seen.add(field.fieldName);
      const currentValue = supplier ? supplierFieldValue(supplier, field.fieldName) : null;
      if (
        normalizeSupplierFieldValue(field.fieldName, currentValue) ===
        normalizeSupplierFieldValue(field.fieldName, field.proposedValue)
      ) {
        throw badRequestError("error.supplierChange.fieldUnchanged", { field: field.fieldName });
      }
      return {
        fieldName: field.fieldName,
        currentValue,
        proposedValue: field.proposedValue.trim(),
        sourceDocumentRef: field.sourceDocumentRef ?? null,
      };
    });
    const supplierVersion = supplier?.version ?? null;
    const hash = changeSetHash(current.supplierId, supplierVersion, entries);
    const riskFlags = deriveSupplierChangeRiskFlags({
      supplierId: current.supplierId,
      fieldNames: entries.map((entry) => entry.fieldName),
    });
    const timestamp = new Date().toISOString();
    const fields: SupplierChangeFieldRecord[] = entries.map((entry) => ({
      id: newUUID(),
      tenantId,
      caseId: current.id,
      fieldName: entry.fieldName,
      currentValue: entry.currentValue,
      proposedValue: entry.proposedValue,
      sourceDocumentRef: entry.sourceDocumentRef,
      verifiedValue: null,
      sensitive: isSensitiveSupplierField(entry.fieldName),
      createdAt: timestamp,
    }));

    return context.db.transaction(() => {
      context.repos.supplierChangeFields.deleteByCaseId(tenantId, current.id);
      context.repos.supplierChangeFields.insertMany(fields);
      const expired = context.repos.supplierChangeApprovals.expirePendingForCaseWithinTransaction(
        tenantId,
        current.id,
      );
      const updated = context.repos.supplierChangeCases.updateWithinTransaction(
        tenantId,
        current.id,
        {
          status: "verification_required",
          changeSetHash: hash,
          supplierVersion,
          riskFlags,
          applyStatus: "none",
          externalRef: null,
          appliedAt: null,
        },
        input.expectedVersion,
      );
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.FIELDS_CHANGED,
        correlationId: input.correlationId,
        sourceRef: `case:v${current.version}`,
        payload: {
          previousChangeSetHash: current.changeSetHash,
          changeSetHash: hash,
          supplierVersion,
          fieldNames: entries.map((entry) => entry.fieldName),
          expiredApprovals: expired,
        },
      });
      return updated;
    });
  });
}

export function recordSupplierVerification(
  context: ServiceContext,
  input: SupplierChangeMutationBase & {
    caseId: UUID;
    expectedVersion: number;
    request: unknown;
  },
): { verification: SupplierVerificationRecord; case: SupplierChangeCaseRecord } {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;
  const request = parseInput(recordSupplierVerificationInputSchema, input.request);

  return idempotent(context, tenantId, "supplier.change.verify", input.idempotencyKey, () => {
    const current = loadCase(context, tenantId, input.caseId);
    assertStatus(current, VERIFIABLE_STATUSES);
    const policy = policyForCase(context, tenantId, current);
    if (!current.supplierId) {
      throw badRequestError("error.supplier.trustedContactNotFound");
    }
    const contact = context.repos.trustedContacts.findById(
      tenantId,
      asUUID(request.trustedContactRef),
    );
    if (!contact || contact.supplierId !== current.supplierId) {
      throw badRequestError("error.supplier.trustedContactNotFound");
    }
    if (!contact.active) throw badRequestError("error.supplier.trustedContactInactive");
    if (Date.parse(contact.establishedAt) > Date.parse(current.createdAt)) {
      throw badRequestError("error.supplier.trustedContactNotPreExisting");
    }
    if (contact.channel !== request.channel) {
      throw badRequestError("error.supplier.trustedContactChannelMismatch");
    }
    if (policy.requireSeparateVerifier && input.principal.userId === current.requesterId) {
      throw forbiddenError("error.supplierChange.selfVerification");
    }
    const fields = context.repos.supplierChangeFields.findByCaseId(tenantId, current.id);
    const contactValue = normalizeSupplierFieldValue(
      contact.channel === "phone" ? "contactPhone" : "contactEmail",
      contact.value,
    );
    const suppliedByRequest = fields.some((field) => {
      if (field.fieldName !== "contactPhone" && field.fieldName !== "contactEmail") return false;
      return normalizeSupplierFieldValue(field.fieldName, field.proposedValue) === contactValue;
    });
    if (suppliedByRequest) {
      throw badRequestError("error.supplier.trustedContactFromRequest");
    }

    const timestamp = new Date().toISOString();
    const verification: SupplierVerificationRecord = {
      id: newUUID(),
      tenantId,
      caseId: current.id,
      verifierId: input.principal.userId,
      trustedContactRef: contact.id,
      channel: contact.channel,
      changeSetHash: current.changeSetHash,
      attemptedAt: timestamp,
      outcome: request.outcome,
      evidenceRef: request.evidenceRef ?? null,
      notesRedacted: redactVerificationNotes(request.notes),
      createdAt: timestamp,
    };
    context.db.transaction(() => {
      context.repos.supplierVerifications.insert(verification);
      if (request.outcome === "confirmed") {
        context.repos.supplierChangeFields.setVerifiedValue(tenantId, current.id, verification.id);
      }
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.VERIFICATION_RECORDED,
        correlationId: input.correlationId,
        sourceRef: `trusted-contact:${contact.id}`,
        payload: {
          verificationId: verification.id,
          outcome: verification.outcome,
          channel: verification.channel,
          evidenceRef: verification.evidenceRef,
          changeSetHash: verification.changeSetHash,
          policyVersion: policy.policyVersion,
        },
      });
    });
    return { verification, case: current };
  });
}

export function proposeSupplierChangeApproval(
  context: ServiceContext,
  input: SupplierChangeMutationBase & {
    caseId: UUID;
    expectedVersion: number;
    reason: string;
    overrideVerification?: boolean;
  },
): { approval: SupplierChangeApprovalRecord; case: SupplierChangeCaseRecord } {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;
  const parsed = parseInput(proposeSupplierChangeApprovalInputSchema, {
    reason: input.reason,
    overrideVerification: input.overrideVerification,
  });

  return idempotent(context, tenantId, "supplier.change.propose", input.idempotencyKey, () => {
    const current = loadCase(context, tenantId, input.caseId);
    assertStatus(current, PROPOSABLE_STATUSES);
    const policy = policyForCase(context, tenantId, current);
    const latestVerification = context.repos.supplierVerifications.findLatest(tenantId, current.id);
    const verificationMatchesChangeSet =
      latestVerification?.changeSetHash === current.changeSetHash;
    const confirmed =
      latestVerification?.outcome === "confirmed" && verificationMatchesChangeSet
        ? latestVerification
        : null;
    const overrideRequested = parsed.overrideVerification === true;
    if (!confirmed && policy.requireConfirmedVerification) {
      if (!overrideRequested) {
        throw badRequestError(
          latestVerification && verificationMatchesChangeSet
            ? "error.supplierChange.verificationNotConfirmed"
            : "error.supplierChange.verificationRequired",
        );
      }
      if (!policy.allowApprovalOverride || !input.principal.roles.includes("admin")) {
        throw forbiddenError("error.supplierChange.overrideNotAllowed");
      }
    }

    const createdAt = new Date();
    const approval: SupplierChangeApprovalRecord = {
      id: newUUID(),
      tenantId,
      caseId: current.id,
      approverId: null,
      changeSetHash: current.changeSetHash,
      status: "pending",
      decision: null,
      reason: parsed.reason.trim(),
      overrideVerification: overrideRequested && !confirmed,
      createdAt: createdAt.toISOString(),
      expiresAt: new Date(
        createdAt.getTime() + policy.approvalExpiresAfterMinutes * 60 * 1000,
      ).toISOString(),
      decidedAt: null,
    };

    return context.db.transaction(() => {
      context.repos.supplierChangeApprovals.expirePendingForCaseWithinTransaction(
        tenantId,
        current.id,
      );
      context.repos.supplierChangeApprovals.insert(approval);
      const updated = context.repos.supplierChangeCases.updateWithinTransaction(
        tenantId,
        current.id,
        { status: "awaiting_approval" },
        input.expectedVersion,
      );
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.APPROVAL_PROPOSED,
        correlationId: input.correlationId,
        sourceRef: `approval:${approval.id}`,
        payload: {
          approvalId: approval.id,
          changeSetHash: approval.changeSetHash,
          overrideVerification: approval.overrideVerification,
          verificationId: confirmed?.id ?? null,
          policyVersion: policy.policyVersion,
          reason: parsed.reason.trim(),
        },
      });
      return { approval, case: updated };
    });
  });
}

export function decideSupplierChangeApproval(
  context: ServiceContext,
  input: SupplierChangeMutationBase & {
    approvalId: UUID;
    decision: SupplierChangeDecision;
    reason: string;
  },
): { approval: SupplierChangeApprovalRecord; case: SupplierChangeCaseRecord } {
  const tenantId = input.principal.tenantId;
  const parsed = parseInput(decideSupplierChangeApprovalInputSchema, {
    decision: input.decision,
    reason: input.reason,
  });

  return idempotent(context, tenantId, "supplier.change.decide", input.idempotencyKey, () => {
    const approval = context.repos.supplierChangeApprovals.findById(tenantId, input.approvalId);
    if (!approval) {
      throw notFoundError(
        "error.supplierChange.approvalNotFound",
        {},
        { approvalId: input.approvalId },
      );
    }
    const current = loadCase(context, tenantId, approval.caseId);
    assertStatus(current, ["awaiting_approval"]);
    const policy = policyForCase(context, tenantId, current);
    requireRole(input.principal, policy.approverRole);
    if (approval.status !== "pending") {
      throw badRequestError("error.supplierChange.approvalAlreadyDecided");
    }
    if (approval.changeSetHash !== current.changeSetHash) {
      throw badRequestError("error.supplierChange.approvalStale");
    }
    if (
      parsed.decision === "approved" &&
      policy.requireConfirmedVerification &&
      !approval.overrideVerification
    ) {
      const latest = context.repos.supplierVerifications.findLatest(tenantId, current.id);
      if (latest?.outcome !== "confirmed" || latest.changeSetHash !== current.changeSetHash) {
        throw badRequestError("error.supplierChange.verificationNotConfirmed");
      }
    }
    if (policy.requireSeparateApprover && input.principal.userId === current.requesterId) {
      throw forbiddenError("error.supplierChange.selfApproval");
    }
    const verifications = context.repos.supplierVerifications.findByCaseId(tenantId, current.id);
    const lastVerifierId = verifications.at(-1)?.verifierId ?? null;
    if (
      policy.requireSeparateApprover &&
      lastVerifierId !== null &&
      input.principal.userId === lastVerifierId
    ) {
      throw forbiddenError("error.supplierChange.verifierCannotApprove");
    }

    return context.db.transaction(() => {
      const decided = context.repos.supplierChangeApprovals.updateDecisionWithinTransaction(
        tenantId,
        approval.id,
        parsed.decision,
        input.principal.userId,
        parsed.reason.trim(),
      );
      const status: SupplierChangeStatus =
        parsed.decision === "approved"
          ? "approved"
          : parsed.decision === "rejected"
            ? "rejected"
            : "verification_required";
      const updated = context.repos.supplierChangeCases.updateWithinTransaction(
        tenantId,
        current.id,
        { status },
        current.version,
      );
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.APPROVAL_DECIDED,
        correlationId: input.correlationId,
        sourceRef: `approval:${approval.id}`,
        payload: {
          approvalId: approval.id,
          decision: parsed.decision,
          changeSetHash: current.changeSetHash,
          overrideVerification: approval.overrideVerification,
          reason: parsed.reason.trim(),
        },
      });
      return { approval: decided, case: updated };
    });
  });
}

export interface SupplierChangeApplyResult {
  case: SupplierChangeCaseRecord;
  supplier: SupplierRecord;
  replayed: boolean;
}

export async function applySupplierChange(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { caseId: UUID },
): Promise<SupplierChangeApplyResult> {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;

  const current = loadCase(context, tenantId, input.caseId);
  const applyKey = `${current.id}:${current.changeSetHash}`;
  const cached = context.repos.idempotency.get(tenantId, "supplier.change.apply", applyKey);
  if (cached !== null) {
    return { ...(cached as SupplierChangeApplyResult), replayed: true };
  }
  assertStatus(current, ["approved"]);
  if (!current.supplierId) throw notFoundError("error.supplier.notFound");
  const approval = context.repos.supplierChangeApprovals.findLatestDecided(tenantId, current.id);
  if (!approval || approval.changeSetHash !== current.changeSetHash) {
    throw badRequestError("error.supplierChange.applyHashMismatch");
  }
  const fields = context.repos.supplierChangeFields.findByCaseId(tenantId, current.id);
  const supplier = await context.supplierDirectory.read(tenantId, current.supplierId);
  if (!supplier) {
    throw notFoundError("error.supplier.notFound", {}, { supplierId: current.supplierId });
  }

  if (supplier.version !== current.supplierVersion) {
    context.db.transaction(() => {
      context.repos.supplierChangeCases.updateWithinTransaction(
        tenantId,
        current.id,
        { status: "uncertain", applyStatus: "uncertain" },
        current.version,
      );
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "service",
        actorId: context.supplierDirectory.name,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.APPLY_UNCERTAIN,
        correlationId: input.correlationId,
        sourceRef: `supplier:${supplier.id}`,
        payload: {
          reason: "supplier_version_changed",
          expectedSupplierVersion: current.supplierVersion,
          actualSupplierVersion: supplier.version,
          caseStatus: "uncertain",
        },
      });
    });
    throw versionConflictError(
      "error.supplierChange.applyConflict",
      {},
      {
        caseId: current.id,
      },
    );
  }

  const patch = supplierPatchFromFields(
    fields.map((field) => ({ fieldName: field.fieldName, proposedValue: field.proposedValue })),
  );

  context.db.transaction(() => {
    context.repos.supplierChangeCases.updateWithinTransaction(
      tenantId,
      current.id,
      { status: "applying" },
      current.version,
    );
    context.repos.supplierChangeAudit.insert({
      tenantId,
      caseId: current.id,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.APPLY_REQUESTED,
      correlationId: input.correlationId,
      sourceRef: `supplier:${supplier.id}`,
      payload: {
        approvalId: approval.id,
        changeSetHash: current.changeSetHash,
        adapter: context.supplierDirectory.name,
        expectedSupplierVersion: supplier.version,
      },
    });
  });

  let write: SupplierDirectoryWriteResult;
  try {
    write = await context.supplierDirectory.write({
      tenantId,
      supplierId: supplier.id,
      expectedVersion: supplier.version,
      patch,
      changeSetHash: current.changeSetHash,
      correlationId: input.correlationId,
      idempotencyKey: applyKey,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    context.db.transaction(() => {
      const latest = loadCase(context, tenantId, current.id);
      if (latest.status === "applying") {
        context.repos.supplierChangeCases.updateWithinTransaction(
          tenantId,
          current.id,
          { status: "uncertain", applyStatus: "uncertain" },
          latest.version,
        );
      }
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "service",
        actorId: context.supplierDirectory.name,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.APPLY_UNCERTAIN,
        correlationId: input.correlationId,
        sourceRef: `supplier:${supplier.id}`,
        payload: {
          reason: "connector_error",
          error: message.slice(0, 200),
          caseStatus: "uncertain",
        },
      });
    });
    throw badRequestError("error.supplierChange.connectorFailed", {
      supplierId: supplier.id,
    });
  }

  let authoritative: SupplierRecord | null = null;
  let readError: string | null = null;
  try {
    authoritative = await context.supplierDirectory.read(tenantId, supplier.id);
  } catch (error) {
    readError = error instanceof Error ? error.message : String(error);
  }
  const verified = authoritative !== null && supplierMatchesFields(authoritative, fields);

  const outcome = context.db.transaction((): SupplierChangeApplyResult => {
    const latest = loadCase(context, tenantId, current.id);
    if (latest.status !== "applying") {
      return { case: latest, supplier: authoritative ?? write.supplier, replayed: false };
    }
    const applied = context.repos.supplierChangeCases.updateWithinTransaction(
      tenantId,
      current.id,
      {
        status: verified ? "applied" : "uncertain",
        applyStatus: verified ? "applied" : "uncertain",
        externalRef: verified ? write.externalRef : null,
        appliedAt: verified ? new Date().toISOString() : null,
      },
      latest.version,
    );
    context.repos.supplierChangeAudit.insert({
      tenantId,
      caseId: current.id,
      actorType: "service",
      actorId: context.supplierDirectory.name,
      eventType: verified
        ? SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.APPLY_CONFIRMED
        : SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.APPLY_UNCERTAIN,
      correlationId: input.correlationId,
      sourceRef: `supplier:${supplier.id}`,
      payload: {
        postWriteVerified: verified,
        readError,
        supplierVersion: authoritative?.version ?? null,
        caseStatus: applied.status,
      },
    });
    return { case: applied, supplier: authoritative ?? write.supplier, replayed: false };
  });

  if (outcome.case.status === "applied") {
    context.repos.idempotency.put(tenantId, "supplier.change.apply", applyKey, outcome);
  }
  return outcome;
}

export async function reconcileSupplierChange(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { caseId: UUID; expectedVersion: number },
): Promise<SupplierChangeCaseRecord> {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;

  const cached = context.repos.idempotency.get(
    tenantId,
    "supplier.change.reconcile",
    input.idempotencyKey,
  );
  if (cached !== null) return cached as SupplierChangeCaseRecord;

  const current = loadCase(context, tenantId, input.caseId);
  if (current.status !== "uncertain" && current.status !== "applying") {
    throw badRequestError("error.supplierChange.reconcileNotNeeded");
  }
  if (!current.supplierId) throw notFoundError("error.supplier.notFound");
  const supplier = await context.supplierDirectory.read(tenantId, current.supplierId);
  if (!supplier) {
    throw notFoundError("error.supplier.notFound", {}, { supplierId: current.supplierId });
  }
  const fields = context.repos.supplierChangeFields.findByCaseId(tenantId, current.id);
  if (!supplierMatchesFields(supplier, fields)) {
    throw badRequestError("error.supplierChange.reconcileMismatch", {
      supplierVersion: supplier.version,
    });
  }

  const updated = context.db.transaction(() => {
    const latest = loadCase(context, tenantId, current.id);
    if (latest.status !== "uncertain" && latest.status !== "applying") {
      throw badRequestError("error.supplierChange.reconcileNotNeeded");
    }
    const next = context.repos.supplierChangeCases.updateWithinTransaction(
      tenantId,
      current.id,
      {
        status: "applied",
        applyStatus: "applied",
        externalRef: `${context.supplierDirectory.name}:supplier:${supplier.id}:v${supplier.version}`,
        appliedAt: new Date().toISOString(),
      },
      input.expectedVersion,
    );
    context.repos.supplierChangeAudit.insert({
      tenantId,
      caseId: current.id,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.RECONCILED,
      correlationId: input.correlationId,
      sourceRef: `supplier:${supplier.id}`,
      payload: {
        outcome: "matched_authoritative_record",
        supplierVersion: supplier.version,
        adapter: context.supplierDirectory.name,
      },
    });
    return next;
  });
  context.repos.idempotency.put(
    tenantId,
    "supplier.change.reconcile",
    input.idempotencyKey,
    updated,
  );
  return updated;
}

export function cancelSupplierChangeCase(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { caseId: UUID; expectedVersion: number },
): SupplierChangeCaseRecord {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "supplier.change.cancel", input.idempotencyKey, () => {
    const current = loadCase(context, tenantId, input.caseId);
    assertStatus(current, CANCELLABLE_STATUSES);
    return context.db.transaction(() => {
      context.repos.supplierChangeApprovals.expirePendingForCaseWithinTransaction(
        tenantId,
        current.id,
      );
      const updated = context.repos.supplierChangeCases.updateWithinTransaction(
        tenantId,
        current.id,
        { status: "cancelled" },
        input.expectedVersion,
      );
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.CASE_CANCELLED,
        correlationId: input.correlationId,
        payload: { previousStatus: current.status },
      });
      return updated;
    });
  });
}

export function reopenSupplierChangeCase(
  context: ServiceContext,
  input: SupplierChangeMutationBase & { caseId: UUID; expectedVersion: number },
): SupplierChangeCaseRecord {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "supplier.change.reopen", input.idempotencyKey, () => {
    const current = loadCase(context, tenantId, input.caseId);
    assertStatus(current, REOPENABLE_STATUSES);
    return context.db.transaction(() => {
      const updated = context.repos.supplierChangeCases.updateWithinTransaction(
        tenantId,
        current.id,
        {
          status: "verification_required",
          applyStatus: "none",
          externalRef: null,
          appliedAt: null,
        },
        input.expectedVersion,
      );
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.CASE_REOPENED,
        correlationId: input.correlationId,
        payload: { previousStatus: current.status, changeSetHash: current.changeSetHash },
      });
      return updated;
    });
  });
}

export function escalateSupplierChangeCase(
  context: ServiceContext,
  input: SupplierChangeMutationBase & {
    caseId: UUID;
    expectedVersion: number;
    reason?: string;
  },
): SupplierChangeCaseRecord {
  requireRole(input.principal, "reviewer");
  const tenantId = input.principal.tenantId;

  return idempotent(context, tenantId, "supplier.change.escalate", input.idempotencyKey, () => {
    const current = loadCase(context, tenantId, input.caseId);
    if (current.status === "applied" || current.status === "cancelled") {
      throw badRequestError("error.supplierChange.invalidStatus", { status: current.status });
    }
    return context.db.transaction(() => {
      const updated = context.repos.supplierChangeCases.updateWithinTransaction(
        tenantId,
        current.id,
        { escalated: true },
        input.expectedVersion,
      );
      context.repos.supplierChangeAudit.insert({
        tenantId,
        caseId: current.id,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: SUPPLIER_CHANGE_AUDIT_EVENT_TYPES.CASE_ESCALATED,
        correlationId: input.correlationId,
        payload: {
          previousStatus: current.status,
          reason: input.reason?.trim().slice(0, 200) ?? null,
        },
      });
      return updated;
    });
  });
}

export function getSupplierChangeAuditEvents(
  context: ServiceContext,
  principal: Principal,
  caseId: UUID,
): SupplierChangeAuditEvent[] {
  loadCase(context, principal.tenantId, caseId);
  return context.repos.supplierChangeAudit.findByCaseId(principal.tenantId, caseId);
}

export function supplierChangeApprovalExists(
  context: ServiceContext,
  principal: Principal,
  approvalId: UUID,
): boolean {
  return context.repos.supplierChangeApprovals.findById(principal.tenantId, approvalId) !== null;
}
