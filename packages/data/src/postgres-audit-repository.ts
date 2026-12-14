import type { AuditEvent as AuditEventRow, PrismaClient } from "@prisma/client";
import type { AuditEvent, ActorType, UUID } from "@invoice/domain";

function map(row: AuditEventRow): AuditEvent {
  return {
    id: row.id as UUID,
    tenantId: row.tenantId as UUID,
    actorType: row.actorType as ActorType,
    actorId: row.actorId,
    eventType: row.eventType,
    caseId: row.caseId as UUID | null,
    timestamp: row.timestamp.toISOString(),
    correlationId: row.correlationId,
    beforeRef: row.beforeRef,
    afterRef: row.afterRef,
    approvalRef: row.approvalRef as UUID | null,
    payload: (row.payload ?? {}) as Record<string, unknown>,
  };
}

export class PostgresAuditRepository {
  constructor(private readonly client: PrismaClient) {}

  async insert(event: AuditEvent): Promise<void> {
    await this.client.auditEvent.create({
      data: {
        id: event.id,
        tenantId: event.tenantId,
        actorType: event.actorType,
        actorId: event.actorId,
        eventType: event.eventType,
        caseId: event.caseId,
        timestamp: new Date(event.timestamp),
        correlationId: event.correlationId,
        beforeRef: event.beforeRef,
        afterRef: event.afterRef,
        approvalRef: event.approvalRef,
        payload: event.payload as object,
      },
    });
  }

  async findByTenant(tenantId: UUID, limit = 100): Promise<AuditEvent[]> {
    const rows = await this.client.auditEvent.findMany({
      where: { tenantId },
      orderBy: { timestamp: "desc" },
      take: limit,
    });
    return rows.map(map);
  }

  async countByTenant(tenantId: UUID): Promise<number> {
    return this.client.auditEvent.count({ where: { tenantId } });
  }
}
