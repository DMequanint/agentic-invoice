import { badRequestError, type ProposalKind } from "@invoice/domain";
import { expectedVersion, idempotencyKey, jsonBody, pathId, route } from "@/lib/api";
import { createProposal } from "@invoice/services";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const body = await jsonBody<{ kind?: string; payload?: Record<string, unknown> }>(request);
  if (!body.kind) throw badRequestError("error.proposal.kindRequired", {}, {}, context.locale);
  return createProposal(context.services, {
    principal: context.principal,
    caseId: pathId(id),
    kind: body.kind as ProposalKind,
    payload: body.payload ?? {},
    expectedVersion: expectedVersion(request),
    correlationId: context.correlationId,
    idempotencyKey: idempotencyKey(request),
    locale: context.locale,
  });
}, 201);
