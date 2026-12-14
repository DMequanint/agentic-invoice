import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Database } from "./database";
import { sha256 } from "./security";

export interface BackupOptions {
  databasePath: string;
  backupDir: string;
  objectStorePath?: string;
  retention?: number;
  now?: () => Date;
}

export interface BackupManifest {
  createdAt: string;
  schemaVersion: number;
  databaseFile: string;
  databaseSha256: string;
  databaseBytes: number;
  objectsIncluded: boolean;
  objectFiles: number;
  objectBytes: number;
}

export interface BackupResult extends BackupManifest {
  directory: string;
}

export interface RestoreOptions {
  backupDirectory: string;
  databasePath: string;
  objectStorePath?: string;
  force?: boolean;
  now?: () => Date;
}

export interface RestoreResult {
  restoredFrom: string;
  previousMovedTo: string | null;
  objectsRestored: boolean;
}

function timestamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

function walk(root: string, visit: (file: string) => void): void {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else if (entry.isFile()) visit(full);
  }
}

function directoryStats(root: string): { files: number; bytes: number } {
  if (!existsSync(root)) return { files: 0, bytes: 0 };
  let files = 0;
  let bytes = 0;
  walk(root, (file) => {
    files += 1;
    bytes += statSync(file).size;
  });
  return { files, bytes };
}

function pruneBackups(backupDir: string, retention: number): void {
  if (retention <= 0) return;
  const entries = readdirSync(backupDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("backup-"))
    .map((entry) => entry.name)
    .sort();
  for (const name of entries.slice(0, Math.max(0, entries.length - retention))) {
    rmSync(join(backupDir, name), { recursive: true, force: true });
  }
}

export function createBackup(options: BackupOptions): BackupResult {
  const createdAt = (options.now?.() ?? new Date()).toISOString();
  const directory = join(options.backupDir, `backup-${timestamp(new Date(createdAt))}`);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const databaseFile = join(directory, "agentic-invoice.db");

  const database = new Database(options.databasePath);
  let schemaVersion: number;
  try {
    schemaVersion = database.schemaVersion;
    database.prepare("VACUUM INTO ?").run(databaseFile);
  } finally {
    database.close();
  }

  let objectFiles = 0;
  let objectBytes = 0;
  const objectsIncluded = Boolean(options.objectStorePath && existsSync(options.objectStorePath));
  if (objectsIncluded) {
    const target = join(directory, "objects");
    cpSync(options.objectStorePath as string, target, { recursive: true });
    ({ files: objectFiles, bytes: objectBytes } = directoryStats(target));
  }

  const manifest: BackupManifest = {
    createdAt,
    schemaVersion,
    databaseFile: "agentic-invoice.db",
    databaseSha256: sha256(readFileSync(databaseFile)),
    databaseBytes: statSync(databaseFile).size,
    objectsIncluded,
    objectFiles,
    objectBytes,
  };
  writeFileSync(join(directory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, {
    mode: 0o600,
  });
  pruneBackups(options.backupDir, options.retention ?? 7);
  return { directory, ...manifest };
}

export function restoreBackup(options: RestoreOptions): RestoreResult {
  const manifestPath = join(options.backupDirectory, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error("backup manifest not found");
  const sourceDatabase = join(options.backupDirectory, "agentic-invoice.db");
  if (!existsSync(sourceDatabase)) throw new Error("backup database not found");

  let previousMovedTo: string | null = null;
  if (existsSync(options.databasePath)) {
    if (!options.force) throw new Error("target database exists; pass force to overwrite");
    previousMovedTo = `${options.databasePath}.pre-restore-${timestamp(options.now?.() ?? new Date())}`;
    renameSync(options.databasePath, previousMovedTo);
    for (const suffix of ["-wal", "-shm"]) {
      rmSync(`${options.databasePath}${suffix}`, { force: true });
    }
  }

  mkdirSync(dirname(options.databasePath), { recursive: true });
  copyFileSync(sourceDatabase, options.databasePath);

  const check = new DatabaseSync(options.databasePath);
  try {
    const row = check.prepare("PRAGMA integrity_check").get() as { integrity_check?: string };
    if (row.integrity_check !== "ok") {
      throw new Error("restored database failed the integrity check");
    }
  } finally {
    check.close();
  }

  const objectsSource = join(options.backupDirectory, "objects");
  const objectsRestored = Boolean(options.objectStorePath && existsSync(objectsSource));
  if (objectsRestored) {
    cpSync(objectsSource, options.objectStorePath as string, { recursive: true });
  }

  return { restoredFrom: options.backupDirectory, previousMovedTo, objectsRestored };
}
