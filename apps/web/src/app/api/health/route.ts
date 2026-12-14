import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function appVersion(): string {
  return process.env.APP_VERSION ?? process.env.npm_package_version ?? "0.1.0";
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: "ok",
      version: appVersion(),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
