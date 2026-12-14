import { createHash } from "node:crypto";
import type { Principal, Role, UUID } from "@invoice/domain";
import { asUUID, forbiddenError, hasRole, isUUID } from "@invoice/domain";

export const DEV_TENANT_ID = "10000000-0000-4000-8000-000000000001";
export const DEV_USER_ID = "20000000-0000-4000-8000-000000000001";

export function uuidFromExternalId(prefix: string, externalId: string): UUID {
  const digest = createHash("sha256").update(`${prefix}:${externalId}`).digest();
  const bytes = digest.subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return asUUID(
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
  );
}

export function principalFromHeaders(headers: Headers): Principal {
  const tenantHeader = headers.get("x-tenant-id");
  const userHeader = headers.get("x-user-id");
  const rolesHeader = headers.get("x-user-roles");

  const tenantId =
    tenantHeader && isUUID(tenantHeader) ? asUUID(tenantHeader) : asUUID(DEV_TENANT_ID);
  const userId = userHeader && isUUID(userHeader) ? asUUID(userHeader) : asUUID(DEV_USER_ID);
  const roles: Role[] = rolesHeader
    ? (rolesHeader
        .split(",")
        .map((role) => role.trim())
        .filter((role): role is Role => ["viewer", "reviewer", "admin"].includes(role)) as Role[])
    : ["viewer", "reviewer", "admin"];

  return { tenantId, userId, roles: roles.length > 0 ? roles : ["viewer"] };
}

export function requireRole(principal: Principal, role: Role): void {
  if (!hasRole(principal, role)) {
    throw forbiddenError("error.missingRole", { role }, { requiredRole: role });
  }
}
