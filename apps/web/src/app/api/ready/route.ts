import { NextResponse } from "next/server";
import { accessSync, constants } from "node:fs";
import { defaultObjectStoreRoot, getObjectStore, logger } from "@invoice/infra";
import { getServiceContext } from "@invoice/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REQUIRED_TABLES = ["documents", "invoices", "cases", "jobs", "suppliers", "audit_events"];

interface CheckResult {
  name: string;
  status: "ok" | "failed";
  durationMs: number;
}

async function check(name: string, run: () => void | Promise<void>): Promise<CheckResult> {
  const started = performance.now();
  try {
    await run();
    return { name, status: "ok", durationMs: Math.round(performance.now() - started) };
  } catch (error) {
    logger.error("ready.check_failed", {
      check: name,
      error: error instanceof Error ? error.message : String(error),
    });
    return { name, status: "failed", durationMs: Math.round(performance.now() - started) };
  }
}

function queueSummary(): { pending: number; processing: number; deadLetter: number } | null {
  try {
    const counts = getServiceContext().repos.jobs.countByStatus();
    return {
      pending: counts.pending ?? 0,
      processing: counts.processing ?? 0,
      deadLetter: counts.dead_letter ?? 0,
    };
  } catch {
    return null;
  }
}

export async function GET(): Promise<NextResponse> {
  const checks: CheckResult[] = [];

  checks.push(
    await check("database", () => {
      getServiceContext().db.prepare("SELECT 1").get();
    }),
  );

  checks.push(
    await check("schema", () => {
      const db = getServiceContext().db;
      for (const table of REQUIRED_TABLES) {
        const columns = db.prepare(`PRAGMA table_info(${table})`).all();
        if (columns.length === 0) throw new Error(`missing table ${table}`);
      }
    }),
  );

  checks.push(
    await check("object_store", () => {
      if (process.env.S3_BUCKET) return;
      getObjectStore();
      accessSync(defaultObjectStoreRoot(), constants.W_OK);
    }),
  );

  let schemaVersion: number | null = null;
  try {
    schemaVersion = getServiceContext().db.schemaVersion;
  } catch {
    schemaVersion = null;
  }

  const ready = checks.every((entry) => entry.status === "ok");
  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      checks,
      schemaVersion,
      inngestEnabled: process.env.INNGEST_ENABLED === "true",
      queue: queueSummary(),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    { status: ready ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
