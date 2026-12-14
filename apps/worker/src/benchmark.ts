import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asUUID, type Principal } from "@invoice/domain";
import { Database, LocalObjectStore } from "@invoice/infra";
import { createServiceContext, processNextJob, submitDocument } from "@invoice/services";

const count = Number(process.env.BENCH_COUNT ?? "100");
const repoRoot = process.env.INIT_CWD ?? process.cwd();
const data = readFileSync(join(repoRoot, "fixtures", "invoices", "valid-ubl.xml"));
const root = mkdtempSync(join(tmpdir(), "agentic-invoice-bench-"));
const database = new Database(join(root, "bench.db"), { synchronous: "NORMAL" });
const context = createServiceContext({
  db: database,
  store: new LocalObjectStore(join(root, "objects")),
});
const principal: Principal = {
  tenantId: asUUID("10000000-0000-4000-8000-000000000001"),
  userId: asUUID("20000000-0000-4000-8000-000000000001"),
  roles: ["viewer", "reviewer", "admin"],
};

const round = (value: number): number => Math.round(value * 100) / 100;

function stats(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  const at = (fraction: number) =>
    round(sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)] ?? 0);
  return {
    min: round(sorted[0] ?? 0),
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
    max: round(sorted.at(-1) ?? 0),
    mean: round(values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1)),
  };
}

async function main(): Promise<void> {
  const uploads: number[] = [];
  const processings: number[] = [];
  const started = performance.now();
  for (let index = 1; index <= count; index += 1) {
    let step = performance.now();
    await submitDocument(context, {
      principal,
      filename: `invoice-${index}.xml`,
      mimeType: "application/xml",
      data,
      correlationId: `bench-${index}`,
      idempotencyKey: `bench-${index}`,
    });
    uploads.push(performance.now() - step);
    step = performance.now();
    await processNextJob(context);
    processings.push(performance.now() - step);
  }
  const totalMs = performance.now() - started;

  database.close();
  rmSync(root, { recursive: true, force: true });

  console.log(
    JSON.stringify(
      {
        count,
        totalMs: round(totalMs),
        throughputPerSecond: round(count / (totalMs / 1000)),
        uploadMs: stats(uploads),
        processingMs: stats(processings),
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  database.close();
  rmSync(root, { recursive: true, force: true });
  console.error(error);
  process.exitCode = 1;
});
