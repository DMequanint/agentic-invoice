import { type UUID } from "./ids";
import { type Role } from "./enums";

export interface Principal {
  tenantId: UUID;
  userId: UUID;
  roles: Role[];
}

export interface TenantConfig {
  tenantId: UUID;
  supportedCurrencies: string[];
  requiredFields: string[];
  lineAmountToleranceMinorUnits: bigint;
  totalAmountToleranceMinorUnits: bigint;
  matchingFields: string[];
  maxFileBytes: number;
}

export function defaultTenantConfig(tenantId: UUID): TenantConfig {
  return {
    tenantId,
    supportedCurrencies: ["EUR", "USD", "GBP", "CHF"],
    requiredFields: ["invoiceNumber", "issueDate", "supplier.name", "currency"],
    lineAmountToleranceMinorUnits: 1n,
    totalAmountToleranceMinorUnits: 2n,
    matchingFields: ["supplier.name", "invoiceNumber", "issueDate", "grossTotal", "currency"],
    maxFileBytes: 5 * 1024 * 1024,
  };
}

export function hasRole(principal: Principal, role: Role): boolean {
  return principal.roles.includes(role);
}
