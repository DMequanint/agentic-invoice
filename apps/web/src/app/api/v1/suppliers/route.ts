import type { RegisterSupplierInput } from "@invoice/domain";
import { listSuppliers, registerSupplier } from "@invoice/services";
import { idempotencyKey, jsonBody, route } from "@/lib/api";

export const GET = route(async (context) => listSuppliers(context.services, context.principal));

export const POST = route(async (context, request) => {
  const body = await jsonBody<RegisterSupplierInput>(request);
  return registerSupplier(context.services, {
    principal: context.principal,
    data: body,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
