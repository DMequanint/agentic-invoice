import { NextResponse } from "next/server";
import { openApiDocument } from "@/lib/openapi";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(openApiDocument(), {
    headers: { "cache-control": "public, max-age=300" },
  });
}
