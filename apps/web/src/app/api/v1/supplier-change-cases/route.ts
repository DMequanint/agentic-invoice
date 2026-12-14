import type { CreateSupplierChangeCaseInput, SupplierChangeStatus } from "@invoice/domain";
import { createSupplierChangeCase, listSupplierChangeCases } from "@invoice/services";
import { idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

export const GET = route(async (context, request) => {
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const supplierId = url.searchParams.get("supplier_id");
  const cursor = url.searchParams.get("cursor") ?? undefined;
  const limit = url.searchParams.get("limit");
  return listSupplierChangeCases(context.services, context.principal, {
    status: status ? (status as SupplierChangeStatus) : undefined,
    supplierId: supplierId ? pathId(supplierId) : undefined,
    cursor,
    limit: limit ? Number(limit) : undefined,
  });
});

export const POST = route(async (context, request) => {
  const body = await jsonBody<CreateSupplierChangeCaseInput>(request);
  return createSupplierChangeCase(context.services, {
    principal: context.principal,
    request: body,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
