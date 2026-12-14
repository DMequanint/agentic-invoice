import { NextResponse } from "next/server";
import { unauthorizedError } from "@invoice/domain";
import { newCorrelationId } from "@invoice/infra";
import {
  authenticateEmailIntakeToken,
  getServiceContext,
  processEmailIntake,
} from "@invoice/services";
import { failure, jsonBody, respond } from "@/lib/api";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  const correlationId = request.headers.get("x-correlation-id") ?? newCorrelationId();
  try {
    const token = request.headers.get("x-intake-token");
    if (!token) throw unauthorizedError("error.unauthorized");
    const context = getServiceContext();
    const tenantId = authenticateEmailIntakeToken(context, token);
    if (!tenantId) throw unauthorizedError("error.unauthorized");
    const payload: unknown = await jsonBody(request);
    const result = await processEmailIntake(context, { tenantId, payload, correlationId });
    return respond(correlationId, result, 201);
  } catch (error) {
    return failure(correlationId, error);
  }
}
