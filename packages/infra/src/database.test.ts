import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Database, SCHEMA_VERSION } from "./database";

describe("Database migrations", () => {
  let root: string;
  let path: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "agentic-invoice-migrations-"));
    path = join(root, "app.db");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("initializes a fresh database at the current schema version", () => {
    const database = new Database(path, { synchronous: "OFF" });
    expect(database.schemaVersion).toBe(SCHEMA_VERSION);
    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    expect(tables.map((table) => table.name)).toEqual(
      expect.arrayContaining(["documents", "cases", "jobs", "suppliers", "payment_proposals"]),
    );
    database.close();
  });

  it("is a no-op when reopening an up-to-date database", () => {
    new Database(path, { synchronous: "OFF" }).close();
    const reopened = new Database(path, { synchronous: "OFF" });
    expect(reopened.schemaVersion).toBe(SCHEMA_VERSION);
    reopened.close();
  });

  it("upgrades a legacy unversioned database and preserves its data", () => {
    const legacy = new DatabaseSync(path);
    legacy.exec(`
      CREATE TABLE proposals (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        case_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO proposals VALUES ('p1', 't1', 'c1', 'summary', '{}', 'open', '2026-01-01');
      PRAGMA user_version = 0;
    `);
    legacy.close();

    const upgraded = new Database(path, { synchronous: "OFF" });
    expect(upgraded.schemaVersion).toBe(SCHEMA_VERSION);
    const columns = upgraded.prepare("PRAGMA table_info(proposals)").all() as Array<{
      name: string;
    }>;
    expect(columns.map((column) => column.name)).toContain("created_by");
    const row = upgraded.prepare("SELECT id FROM proposals").get() as { id: string };
    expect(row.id).toBe("p1");
    upgraded.close();
  });

  it("refuses to open a database written by a newer schema version", () => {
    const newer = new DatabaseSync(path);
    newer.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    newer.close();
    expect(() => new Database(path, { synchronous: "OFF" })).toThrow(
      /newer than the supported version/,
    );
  });
});
