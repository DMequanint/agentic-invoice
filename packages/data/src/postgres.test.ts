import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUUID, newUUID, type AuditEvent } from "@invoice/domain";
import { PostgresAuditRepository } from "./postgres-audit-repository";

const tenantId = asUUID("10000000-0000-4000-8000-000000000001");

let database: PGlite;
let server: PGLiteSocketServer;
let client: PrismaClient;
let audit: PostgresAuditRepository;

beforeAll(async () => {
  database = await PGlite.create();
  const migrationsDir = join(process.cwd(), "packages", "data", "prisma", "migrations");
  const migrations = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const migration of migrations) {
    await database.exec(readFileSync(join(migrationsDir, migration, "migration.sql"), "utf8"));
  }
  server = new PGLiteSocketServer({ db: database, port: 0, host: "127.0.0.1" });
  await server.start();
  const url = `postgresql://postgres:postgres@${server.getServerConn()}/postgres?sslmode=disable`;
  client = new PrismaClient({ datasourceUrl: url });
  audit = new PostgresAuditRepository(client);
}, 60_000);

afterAll(async () => {
  await client?.$disconnect();
  await server?.stop();
  await database?.close();
});

function event(overrides: Partial<AuditEvent> = {}): AuditEvent {
  return {
    id: newUUID(),
    tenantId,
    actorType: "service",
    actorId: "processing-worker",
    eventType: "document.received",
    caseId: null,
    timestamp: "2026-12-14T10:00:00.000Z",
    correlationId: "corr-1",
    beforeRef: null,
    afterRef: null,
    approvalRef: null,
    payload: { documentId: "d1" },
    ...overrides,
  };
}

describe("Postgres via Prisma over the PGlite wire protocol", () => {
  it("round-trips the audit repository against the migrated schema", async () => {
    const first = event();
    const second = event({
      timestamp: "2026-12-14T11:00:00.000Z",
      payload: { note: "ümlaut" },
    });
    await audit.insert(first);
    await audit.insert(second);

    const events = await audit.findByTenant(tenantId);
    expect(events).toHaveLength(2);
    expect(events[0]!.id).toBe(second.id);
    expect(events[0]!.payload).toEqual({ note: "ümlaut" });
    expect(events[1]!.payload).toEqual({ documentId: "d1" });
    expect(events[1]!.timestamp).toBe("2026-12-14T10:00:00.000Z");

    expect(await audit.countByTenant(tenantId)).toBe(2);
    expect(await audit.countByTenant(newUUID())).toBe(0);
  });

  it("enforces schema constraints through the Postgres client", async () => {
    await expect(client.document.create({ data: { id: "broken" } as never })).rejects.toThrow();
  });
});
