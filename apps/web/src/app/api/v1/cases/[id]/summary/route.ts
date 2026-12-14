import { newCorrelationId } from "@invoice/infra";
import { pathId, route } from "@/lib/api";
import { generateSummary } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  return generateSummary(
    context.services,
    context.principal.tenantId,
    pathId(id),
    context.correlationId ?? newCorrelationId(),
    context.locale,
  );
});
