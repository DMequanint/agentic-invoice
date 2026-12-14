import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUUID, newUUID, type AuditEvent } from "@invoice/domain";
import { Database, IdempotencyRepository } from "@invoice/infra";
import { PostgresAuditRepository } from "./postgres-audit-repository";
import { PostgresIdempotencyRepository } from "./postgres-idempotency-repository";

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

describe("idempotency repository parity", () => {
  it("matches SQLite semantics on Postgres", async () => {
    const root = mkdtempSync(join(tmpdir(), "agentic-invoice-parity-"));
    const sqliteDatabase = new Database(join(root, "test.db"), { synchronous: "OFF" });
    try {
      const sqlite = new IdempotencyRepository(sqliteDatabase);
      const postgres = new PostgresIdempotencyRepository(client);
      const tenant = newUUID();
      const response = { ok: true, nested: { value: 2 } };

      sqlite.put(tenant, "documents", "k1", response);
      await postgres.put(tenant, "documents", "k1", response);
      expect(sqlite.get(tenant, "documents", "k1")).toEqual(response);
      expect(await postgres.get(tenant, "documents", "k1")).toEqual(response);
      expect(sqlite.get(tenant, "documents", "missing")).toBeNull();
      expect(await postgres.get(tenant, "documents", "missing")).toBeNull();

      expect(() => sqlite.put(tenant, "documents", "k1", { ok: false })).toThrow();
      await expect(postgres.put(tenant, "documents", "k1", { ok: false })).rejects.toThrow();

      const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const old = new Date(Date.now() - 90 * 86_400_000);
      sqliteDatabase
        .prepare("UPDATE idempotency SET created_at = ? WHERE key = 'k1'")
        .run(old.toISOString());
      await client.idempotency.update({
        where: { tenantId_scope_key: { tenantId: tenant, scope: "documents", key: "k1" } },
        data: { createdAt: old },
      });

      expect(sqlite.countOlderThan(cutoff)).toBe(1);
      expect(await postgres.countOlderThan(cutoff)).toBe(1);
      expect(sqlite.deleteOlderThan(cutoff)).toEqual([tenant]);
      expect(await postgres.deleteOlderThan(cutoff)).toEqual([tenant]);
      expect(sqlite.get(tenant, "documents", "k1")).toBeNull();
      expect(await postgres.get(tenant, "documents", "k1")).toBeNull();
    } finally {
      sqliteDatabase.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
