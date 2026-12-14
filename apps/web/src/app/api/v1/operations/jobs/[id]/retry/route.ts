import { retryDeadLetterJob } from "@invoice/services";
import { idempotencyKey, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  return retryDeadLetterJob(context.services, {
    principal: context.principal,
    jobId: pathId(id),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
