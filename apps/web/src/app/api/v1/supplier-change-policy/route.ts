import { getSupplierChangePolicy, updateSupplierChangePolicy } from "@invoice/services";
import { idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

export const GET = route(async (context, request) => {
  const subsidiaryId = new URL(request.url).searchParams.get("subsidiary_id");
  return getSupplierChangePolicy(
    context.services,
    context.principal.tenantId,
    subsidiaryId ? pathId(subsidiaryId) : null,
  );
});

export const PUT = route(async (context, request) => {
  const subsidiaryId = new URL(request.url).searchParams.get("subsidiary_id");
  const body = await jsonBody<Record<string, unknown>>(request);
  return updateSupplierChangePolicy(context.services, {
    principal: context.principal,
    policy: body,
    subsidiaryId: subsidiaryId ? pathId(subsidiaryId) : null,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
});
