import { NextResponse } from "next/server";
import { bearerTokenMatches, metrics } from "@invoice/infra";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function recordProcessGauges(): void {
  const memory = process.memoryUsage();
  metrics.gauge("process_uptime_seconds", Math.round(process.uptime()));
  metrics.gauge("process_rss_bytes", memory.rss);
  metrics.gauge("process_heap_used_bytes", memory.heapUsed);
  metrics.gauge("inngest_enabled", process.env.INNGEST_ENABLED === "true" ? 1 : 0);
}

export async function GET(request: Request): Promise<NextResponse> {
  const token = process.env.METRICS_TOKEN;
  if (!token) {
    return NextResponse.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  }
  if (!bearerTokenMatches(request.headers.get("authorization"), token)) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  }
  recordProcessGauges();
  if (new URL(request.url).searchParams.get("format") === "prometheus") {
    return new NextResponse(metrics.renderPrometheus(), {
      headers: {
        "content-type": "text/plain; version=0.0.4; charset=utf-8",
        "cache-control": "no-store",
      },
    });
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
