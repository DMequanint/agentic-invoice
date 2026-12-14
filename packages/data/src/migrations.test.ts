import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const migrationsDir = join(process.cwd(), "packages", "data", "prisma", "migrations");

const EXPECTED_TABLES = [
  "Tenant",
  "Document",
  "Invoice",
  "Finding",
  "Case",
  "AuditEvent",
  "Job",
  "Supplier",
  "SupplierChangeCase",
  "PaymentProposal",
  "PaymentLine",
  "PaymentApproval",
  "PaymentExport",
  "PaymentReconciliation",
  "SubsidiarySupplierChangePolicy",
  "Subsidiary",
  "SupplierShare",
  "User",
  "Session",
  "Organization",
];

describe("Postgres migrations", () => {
  const database = new PGlite();

  beforeAll(async () => {
    const migrations = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const migration of migrations) {
      const sql = readFileSync(join(migrationsDir, migration, "migration.sql"), "utf8");
      await database.exec(sql);
    }
  });

  afterAll(async () => {
    await database.close();
  });

  it("applies the Prisma migration to a real Postgres engine", async () => {
    const result = await database.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const tables = result.rows.map((row) => row.table_name);
    for (const table of EXPECTED_TABLES) {
      expect(tables).toContain(table);
    }
  });

  it("keeps subsidiary scoping columns in parity with the runtime schema", async () => {
    const result = await database.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'subsidiaryId'
       ORDER BY table_name`,
    );
    expect(result.rows.map((row) => row.table_name)).toEqual([
      "Case",
      "Document",
      "PaymentProposal",
      "SubsidiaryMembership",
      "SubsidiarySupplierChangePolicy",
      "Supplier",
    ]);
  });

  it("enforces the schema constraints", async () => {
    await expect(
      database.query(`INSERT INTO "Document" ("id") VALUES ('broken')`),
    ).rejects.toThrow();
    await database.query(
      `INSERT INTO "Tenant" ("id", "name") VALUES ('t1', 'Tenant One')`,
    );
    const tenants = await database.query<{ id: string }>(`SELECT "id" FROM "Tenant"`);
    expect(tenants.rows).toEqual([{ id: "t1" }]);
  });
});
