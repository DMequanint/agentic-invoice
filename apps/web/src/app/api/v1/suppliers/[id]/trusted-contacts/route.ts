import type { RegisterTrustedContactInput } from "@invoice/domain";
import { listTrustedContacts, registerTrustedSupplierContact } from "@invoice/services";
import { idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const GET = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  return listTrustedContacts(context.services, context.principal, pathId(id));
});

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<Omit<RegisterTrustedContactInput, "supplierId">>(request);
  return registerTrustedSupplierContact(context.services, {
    principal: context.principal,
    data: { supplierId: id, ...body } as RegisterTrustedContactInput,
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
  });
}, 201);
