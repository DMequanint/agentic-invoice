import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBackup, restoreBackup } from "./backup";
import { Database } from "./database";

let root: string;
let databasePath: string;
let objectStorePath: string;
let backupDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "agentic-invoice-backup-"));
  databasePath = join(root, "live", "app.db");
  objectStorePath = join(root, "objects");
  backupDir = join(root, "backups");
  const database = new Database(databasePath, { synchronous: "OFF" });
  database.prepare("INSERT INTO tenants (id, name) VALUES (?, ?)").run("t1", "Tenant One");
  database.close();
  mkdirSync(join(objectStorePath, "quarantine", "t1"), { recursive: true });
  writeFileSync(join(objectStorePath, "quarantine", "t1", "obj-1"), "invoice-bytes");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("backup and restore", () => {
  it("creates a consistent snapshot with a manifest", () => {
    const result = createBackup({
      databasePath,
      backupDir,
      objectStorePath,
      now: () => new Date("2026-12-14T10:00:00Z"),
    });
    expect(result.directory).toBe(join(backupDir, "backup-2026-12-14T10-00-00-000Z"));
    expect(result.objectFiles).toBe(1);
    expect(result.objectBytes).toBe("invoice-bytes".length);
    expect(result.schemaVersion).toBeGreaterThan(0);

    const manifest = JSON.parse(readFileSync(join(result.directory, "manifest.json"), "utf8")) as {
      databaseSha256: string;
      objectsIncluded: boolean;
    };
    expect(manifest.databaseSha256).toBe(result.databaseSha256);
    expect(manifest.objectsIncluded).toBe(true);

    const snapshot = new Database(join(result.directory, "agentic-invoice.db"), {
      synchronous: "OFF",
    });
    expect(snapshot.prepare("SELECT name FROM tenants WHERE id = 't1'").get()).toEqual({
      name: "Tenant One",
    });
    snapshot.close();
  });

  it("prunes old backups by retention", () => {
    for (const day of ["01", "02", "03"]) {
      createBackup({
        databasePath,
        backupDir,
        now: () => new Date(`2026-12-${day}T00:00:00Z`),
        retention: 2,
      });
    }
    expect(readdirSync(backupDir)).toHaveLength(2);
  });

  it("restores a snapshot and preserves the previous database", () => {
    const backup = createBackup({ databasePath, backupDir, objectStorePath });

    const live = new Database(databasePath, { synchronous: "OFF" });
    live.prepare("UPDATE tenants SET name = ? WHERE id = 't1'").run("Changed");
    live.close();

    expect(() => restoreBackup({ backupDirectory: backup.directory, databasePath })).toThrow(
      /force/,
    );

    const restored = restoreBackup({
      backupDirectory: backup.directory,
      databasePath,
      objectStorePath,
      force: true,
    });
    expect(restored.previousMovedTo).not.toBeNull();
    expect(existsSync(restored.previousMovedTo as string)).toBe(true);
    expect(restored.objectsRestored).toBe(true);

    const check = new Database(databasePath, { synchronous: "OFF" });
    expect(check.prepare("SELECT name FROM tenants WHERE id = 't1'").get()).toEqual({
      name: "Tenant One",
    });
    check.close();
  });

  it("rejects a backup directory without a manifest", () => {
    mkdirSync(join(backupDir, "backup-empty"), { recursive: true });
    expect(() =>
      restoreBackup({ backupDirectory: join(backupDir, "backup-empty"), databasePath }),
    ).toThrow(/manifest/);
  });
});
