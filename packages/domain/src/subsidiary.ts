import { z } from "zod";
import type { UUID } from "./ids";

export const SUBSIDIARY_STATUSES = ["active", "archived"] as const;
export type SubsidiaryStatus = (typeof SUBSIDIARY_STATUSES)[number];

export const SUBSIDIARY_ROLES = [
  "group_admin",
  "subsidiary_admin",
  "reviewer",
  "preparer",
  "viewer",
  "group_viewer",
] as const;
export type SubsidiaryRole = (typeof SUBSIDIARY_ROLES)[number];

export interface Subsidiary {
  id: UUID;
  tenantId: UUID;
  parentSubsidiaryId: UUID | null;
  name: string;
  country: string;
  baseCurrency: string;
  status: SubsidiaryStatus;
  createdAt: string;
}

export interface SubsidiaryMembership {
  id: UUID;
  tenantId: UUID;
  subsidiaryId: UUID;
  userId: UUID;
  roles: SubsidiaryRole[];
  createdAt: string;
}

export interface SupplierShare {
  id: UUID;
  tenantId: UUID;
  supplierId: UUID;
  sharedBy: UUID;
  sharedAt: string;
}

export const subsidiaryInputSchema = z
  .object({
    name: z.string().min(1).max(200),
    country: z.string().length(2).optional(),
    baseCurrency: z.string().length(3).optional(),
    parentSubsidiaryId: z.string().uuid().optional(),
  })
  .strict();

export type SubsidiaryInput = z.infer<typeof subsidiaryInputSchema>;

export const subsidiaryMembershipInputSchema = z
  .object({
    userId: z.string().uuid(),
    roles: z.array(z.enum(SUBSIDIARY_ROLES)).min(1).max(SUBSIDIARY_ROLES.length),
  })
  .strict();

export type SubsidiaryMembershipInput = z.infer<typeof subsidiaryMembershipInputSchema>;
