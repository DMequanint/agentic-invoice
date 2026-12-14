#!/usr/bin/env node
import { execFileSync } from "node:child_process";

const TRIAGED = new Map([
  [
    "GHSA-5GMW-XHRV-C9V3",
    "tinypool bundled in better-auth test tooling; never executed at runtime",
  ],
  [
    "GHSA-85C8-PPGW-CCPR",
    "tinypool bundled in better-auth test tooling; never executed at runtime",
  ],
  ["GHSA-GHV9-86VM-4V8M", "cross-spawn in Prisma CLI dev tooling; not in the runtime path"],
  ["GHSA-M6QR-M48X-3XHH", "cross-spawn in Prisma CLI dev tooling; not in the runtime path"],
  ["GHSA-W3GC-668G-RF8F", "cross-spawn in Prisma CLI dev tooling; not in the runtime path"],
  ["GHSA-38F7-945M-QR2G", "effect in the Prisma CLI config loader; not used at runtime"],
  ["GHSA-7589-6FVF-X4PW", "effect in the Prisma CLI config loader; not used at runtime"],
  ["GHSA-GGR8-5VV4-36MX", "deepmerge-ts in the Prisma CLI config loader; not used at runtime"],
  ["GHSA-6G55-P6WH-862Q", "postcss is build-time only in next; no untrusted CSS input"],
  ["GHSA-R28C-9Q8G-F849", "postcss is build-time only in next; no untrusted CSS input"],
  [
    "GHSA-MRHX-C7XC-M3W5",
    "zod array schemas are bounded and request sizes are capped; zod 4 upgrade tracked",
  ],
]);

function auditReport() {
  try {
    return execFileSync("pnpm", ["audit", "--prod", "--json"], { encoding: "utf8" });
  } catch (error) {
    const output = error.stdout?.toString() ?? "";
    if (output.trim().startsWith("{")) return output;
    throw new Error(`pnpm audit failed: ${error.message}`);
  }
}

function ghsaOf(advisory) {
  const match = /GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}/i.exec(advisory.references ?? "");
  return match?.[0]?.toUpperCase() ?? advisory.github_advisory_id ?? `ID-${advisory.id}`;
}

let report;
try {
  report = JSON.parse(auditReport() || "{}");
} catch (error) {
  console.error(`audit-check: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const advisories = Object.values(report.advisories ?? {});
const blocking = advisories.filter(
  (advisory) => ["high", "critical"].includes(advisory.severity) && !TRIAGED.has(ghsaOf(advisory)),
);
const triaged = advisories.filter(
  (advisory) => ["high", "critical"].includes(advisory.severity) && TRIAGED.has(ghsaOf(advisory)),
);

for (const advisory of triaged) {
  console.log(
    `triaged ${ghsaOf(advisory)} (${advisory.module_name}): ${TRIAGED.get(ghsaOf(advisory))}`,
  );
}

if (blocking.length > 0) {
  console.error(`\n${blocking.length} untriaged high/critical advisories:`);
  for (const advisory of blocking) {
    const path = advisory.findings?.[0]?.paths?.[0] ?? "unknown path";
    console.error(
      `- ${ghsaOf(advisory)} ${advisory.severity} ${advisory.module_name} ${advisory.vulnerable_versions} (${path})`,
    );
  }
  console.error("\nFix the dependency or add a justified entry to scripts/audit-check.mjs.");
  process.exit(1);
}

console.log(`audit-check: no untriaged high/critical advisories (${triaged.length} triaged)`);
