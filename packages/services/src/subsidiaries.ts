import {
  AUDIT_EVENT_TYPES,
  asUUID,
  forbiddenError,
  newUUID,
  notFoundError,
  subsidiaryInputSchema,
  subsidiaryMembershipInputSchema,
  type Principal,
  type Subsidiary,
  type SupplierShare,
  type SubsidiaryMembership,
  type UUID,
} from "@invoice/domain";
import { requireRole } from "@invoice/infra";
import { runIdempotent, type ServiceContext } from "./context";

export const ROOT_SUBSIDIARY_NAME = "Root";

function parseInput<T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T } },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success || result.data === undefined) {
    throw forbiddenError("error.supplierChange.invalidInput");
  }
  return result.data;
}

export function ensureRootSubsidiary(context: ServiceContext, tenantId: UUID): Subsidiary {
  const existing = context.repos.subsidiaries.findRoot(tenantId);
  if (existing) return existing;
  const root: Subsidiary = {
    id: newUUID(),
    tenantId,
    parentSubsidiaryId: null,
    name: ROOT_SUBSIDIARY_NAME,
    country: "DE",
    baseCurrency: "EUR",
    status: "active",
    createdAt: new Date().toISOString(),
  };
  context.db.transaction(() => {
    context.repos.subsidiaries.insert(root);
    context.repos.suppliers.assignMissingSubsidiary(tenantId, root.id);
  });
  return root;
}

export function listSubsidiaries(context: ServiceContext, principal: Principal): Subsidiary[] {
  const root = ensureRootSubsidiary(context, principal.tenantId);
  const all = context.repos.subsidiaries.list(principal.tenantId);
  if (principal.roles.includes("admin")) return all;
  const memberships = context.repos.subsidiaryMemberships.findByUser(
    principal.tenantId,
    principal.userId,
  );
  if (memberships.length === 0) return all.filter((subsidiary) => subsidiary.id === root.id);
  const allowed = new Set(memberships.map((membership) => membership.subsidiaryId));
  return all.filter((subsidiary) => allowed.has(subsidiary.id));
}

export function resolveSubsidiary(
  context: ServiceContext,
  principal: Principal,
  subsidiaryId?: UUID | null,
): Subsidiary {
  const authorized = listSubsidiaries(context, principal);
  const targetId = subsidiaryId ?? authorized[0]?.id;
  const found = authorized.find((subsidiary) => subsidiary.id === targetId);
  if (!found) {
    throw forbiddenError("error.subsidiary.notAuthorized", {}, { subsidiaryId: targetId });
  }
  return found;
}

export function createSubsidiary(
  context: ServiceContext,
  input: {
    principal: Principal;
    request: unknown;
    correlationId: string;
    idempotencyKey: string;
  },
): Subsidiary {
  requireRole(input.principal, "admin");
  const parsed = parseInput(subsidiaryInputSchema, input.request);
  const tenantId = input.principal.tenantId;

  return runIdempotent(context, tenantId, "subsidiary.create", input.idempotencyKey, () => {
    const root = ensureRootSubsidiary(context, tenantId);
    const parent = parsed.parentSubsidiaryId
      ? resolveSubsidiary(context, input.principal, asUUID(parsed.parentSubsidiaryId))
      : root;
    const subsidiary: Subsidiary = {
      id: newUUID(),
      tenantId,
      parentSubsidiaryId: parent.id,
      name: parsed.name.trim(),
      country: (parsed.country ?? "DE").toUpperCase(),
      baseCurrency: (parsed.baseCurrency ?? "EUR").toUpperCase(),
      status: "active",
      createdAt: new Date().toISOString(),
    };
    context.db.transaction(() => {
      context.repos.subsidiaries.insert(subsidiary);
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.SUBSIDIARY_CREATED,
        correlationId: input.correlationId,
        payload: {
          subsidiaryId: subsidiary.id,
          parentSubsidiaryId: parent.id,
          country: subsidiary.country,
        },
      });
    });
    return subsidiary;
  });
}

export function addSubsidiaryMembership(
  context: ServiceContext,
  input: {
    principal: Principal;
    subsidiaryId: UUID;
    request: unknown;
    correlationId: string;
  },
): SubsidiaryMembership {
  requireRole(input.principal, "admin");
  const parsed = parseInput(subsidiaryMembershipInputSchema, input.request);
  const subsidiary = resolveSubsidiary(context, input.principal, input.subsidiaryId);
  const existing = context.repos.subsidiaryMemberships.findOne(
    input.principal.tenantId,
    subsidiary.id,
    asUUID(parsed.userId),
  );
  if (existing) return existing;
  const membership: SubsidiaryMembership = {
    id: newUUID(),
    tenantId: input.principal.tenantId,
    subsidiaryId: subsidiary.id,
    userId: asUUID(parsed.userId),
    roles: parsed.roles,
    createdAt: new Date().toISOString(),
  };
  context.db.transaction(() => {
    context.repos.subsidiaryMemberships.insert(membership);
    context.repos.audit.insert({
      tenantId: input.principal.tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.SUBSIDIARY_MEMBERSHIP_ADDED,
      correlationId: input.correlationId,
      payload: {
        subsidiaryId: subsidiary.id,
        membershipId: membership.id,
        roles: membership.roles,
      },
    });
  });
  return membership;
}

export function listSubsidiaryMemberships(
  context: ServiceContext,
  principal: Principal,
  subsidiaryId: UUID,
): SubsidiaryMembership[] {
  const subsidiary = resolveSubsidiary(context, principal, subsidiaryId);
  return context.repos.subsidiaryMemberships.findBySubsidiary(principal.tenantId, subsidiary.id);
}

export function shareSupplierWithGroup(
  context: ServiceContext,
  input: {
    principal: Principal;
    subsidiaryId: UUID;
    supplierId: UUID;
    correlationId: string;
    idempotencyKey: string;
  },
): SupplierShare {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;
  return runIdempotent(context, tenantId, "subsidiary.supplier.share", input.idempotencyKey, () => {
    const subsidiary = resolveSubsidiary(context, input.principal, input.subsidiaryId);
    const supplier = context.repos.suppliers.findById(tenantId, input.supplierId);
    if (!supplier) {
      throw notFoundError("error.supplier.notFound", {}, { supplierId: input.supplierId });
    }
    if (supplier.subsidiaryId !== subsidiary.id) {
      throw forbiddenError("error.subsidiary.notAuthorized", {}, { subsidiaryId: subsidiary.id });
    }
    const existing = context.repos.supplierShares.findBySupplier(tenantId, input.supplierId);
    if (existing) return existing;
    const share: SupplierShare = {
      id: newUUID(),
      tenantId,
      supplierId: input.supplierId,
      sharedBy: input.principal.userId,
      sharedAt: new Date().toISOString(),
    };
    context.db.transaction(() => {
      context.repos.supplierShares.insert(share);
      context.repos.audit.insert({
        tenantId,
        actorType: "user",
        actorId: input.principal.userId,
        eventType: AUDIT_EVENT_TYPES.SUPPLIER_SHARED,
        correlationId: input.correlationId,
        payload: { supplierId: share.supplierId, subsidiaryId: subsidiary.id },
      });
    });
    return share;
  });
}

export interface SubsidiaryReportRow {
  subsidiaryId: UUID;
  name: string;
  documents: number;
  suppliers: number;
  sharedSuppliers: number;
  cases: Record<string, number>;
  paymentProposals: number;
}

export function subsidiaryGroupReport(
  context: ServiceContext,
  principal: Principal,
): { generatedAt: string; rows: SubsidiaryReportRow[] } {
  const count = (sql: string, ...params: string[]): number =>
    Number((context.db.prepare(sql).get(...params) as { count: number }).count);

  const rows = listSubsidiaries(context, principal).map((subsidiary) => {
    const caseRows = context.db
      .prepare(
        "SELECT status, COUNT(*) AS count FROM cases WHERE tenant_id = ? AND subsidiary_id = ? GROUP BY status",
      )
      .all(subsidiary.tenantId, subsidiary.id) as Array<{ status: string; count: number }>;
    return {
      subsidiaryId: subsidiary.id,
      name: subsidiary.name,
      documents: count(
        "SELECT COUNT(*) AS count FROM documents WHERE tenant_id = ? AND subsidiary_id = ?",
        subsidiary.tenantId,
        subsidiary.id,
      ),
      suppliers: count(
        "SELECT COUNT(*) AS count FROM suppliers WHERE tenant_id = ? AND subsidiary_id = ?",
        subsidiary.tenantId,
        subsidiary.id,
      ),
      sharedSuppliers: count(
        `SELECT COUNT(*) AS count FROM supplier_shares s
         JOIN suppliers sup ON sup.id = s.supplier_id
         WHERE s.tenant_id = ? AND sup.subsidiary_id = ?`,
        subsidiary.tenantId,
        subsidiary.id,
      ),
      cases: Object.fromEntries(caseRows.map((row) => [row.status, Number(row.count)])),
      paymentProposals: count(
        "SELECT COUNT(*) AS count FROM payment_proposals WHERE tenant_id = ? AND subsidiary_id = ?",
        subsidiary.tenantId,
        subsidiary.id,
      ),
    };
  });
  return { generatedAt: new Date().toISOString(), rows };
}
