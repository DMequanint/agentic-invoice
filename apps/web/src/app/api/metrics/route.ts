import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { metrics } from "@invoice/infra";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function bearerMatches(header: string | null, expected: string): boolean {
  const prefix = "Bearer ";
  if (!header || !header.startsWith(prefix)) return false;
  const provided = Buffer.from(header.slice(prefix.length));
  const wanted = Buffer.from(expected);
  return provided.length === wanted.length && timingSafeEqual(provided, wanted);
}

export async function GET(request: Request): Promise<NextResponse> {
  const token = process.env.METRICS_TOKEN;
  if (!token) {
    return NextResponse.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  }
  if (!bearerMatches(request.headers.get("authorization"), token)) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  }
  const memory = process.memoryUsage();
  return NextResponse.json(
    {
      ...metrics.snapshot(),
      process: {
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        inngestEnabled: process.env.INNGEST_ENABLED === "true",
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
