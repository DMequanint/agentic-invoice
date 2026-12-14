import { requireRole } from "@invoice/infra";
import { getPilotMetrics } from "@invoice/services";
import { route } from "@/lib/api";

export const GET = route(async (context) => {
  requireRole(context.principal, "admin");
  return getPilotMetrics(context.services, context.principal.tenantId, context.correlationId);
});
