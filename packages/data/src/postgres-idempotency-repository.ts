import { Prisma, type PrismaClient } from "@prisma/client";
import type { UUID } from "@invoice/domain";

export class PostgresIdempotencyRepository {
  constructor(private readonly client: PrismaClient) {}

  async get(tenantId: UUID, scope: string, key: string): Promise<unknown | null> {
    const row = await this.client.idempotency.findUnique({
      where: { tenantId_scope_key: { tenantId, scope, key } },
    });
    return row ? row.response : null;
  }

  async put(tenantId: UUID, scope: string, key: string, response: unknown): Promise<void> {
    await this.client.idempotency.create({
      data: {
        tenantId,
        scope,
        key,
        response:
          response === null || response === undefined
            ? Prisma.JsonNull
            : (response as Prisma.InputJsonValue),
        createdAt: new Date(),
      },
    });
  }

  async countOlderThan(cutoff: string): Promise<number> {
    return this.client.idempotency.count({ where: { createdAt: { lt: new Date(cutoff) } } });
  }

  async deleteOlderThan(cutoff: string): Promise<UUID[]> {
    const rows = await this.client.idempotency.findMany({
      where: { createdAt: { lt: new Date(cutoff) } },
      select: { tenantId: true },
    });
    await this.client.idempotency.deleteMany({ where: { createdAt: { lt: new Date(cutoff) } } });
    return rows.map((row) => row.tenantId as UUID);
  }
}
