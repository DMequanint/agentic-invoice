import { addSubsidiaryMembership, listSubsidiaryMemberships } from "@invoice/services";
import { jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const GET = route(async (context, _request, { params }: Params) => {
  const { id } = await params;
  return listSubsidiaryMemberships(context.services, context.principal, pathId(id));
});

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<Record<string, unknown>>(request);
  return addSubsidiaryMembership(context.services, {
    principal: context.principal,
    subsidiaryId: pathId(id),
    request: body,
    correlationId: context.correlationId,
  });
}, 201);
