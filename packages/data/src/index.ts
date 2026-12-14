import { PrismaClient } from "@prisma/client";

export { PrismaClient };
export type {
  Account,
  Approval,
  AuditEvent,
  Case,
  Comment,
  Document,
  Finding,
  Idempotency,
  Invitation,
  Invoice,
  Job,
  Member,
  Organization,
  OutboxEntry,
  Proposal,
  PurchaseOrder,
  Session,
  Summary,
  Tenant,
  User,
  Verification,
} from "@prisma/client";

let sharedClient: PrismaClient | undefined;

export function createPrismaClient(): PrismaClient {
  return new PrismaClient();
}

export function getPrismaClient(): PrismaClient {
  if (!sharedClient) sharedClient = createPrismaClient();
  return sharedClient;
}

export async function connectPrisma(): Promise<void> {
  await getPrismaClient().$connect();
}

export async function disconnectPrisma(): Promise<void> {
  if (!sharedClient) return;
  await sharedClient.$disconnect();
  sharedClient = undefined;
}
