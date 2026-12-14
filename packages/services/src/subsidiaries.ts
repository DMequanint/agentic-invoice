import {
  AUDIT_EVENT_TYPES,
  asUUID,
  forbiddenError,
  newUUID,
  subsidiaryInputSchema,
  subsidiaryMembershipInputSchema,
  type Principal,
  type Subsidiary,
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
