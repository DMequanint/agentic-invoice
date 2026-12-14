import {
  badRequestError,
  notFoundError,
  SUPPLIER_CHANGE_DECISIONS,
  type SupplierChangeDecision,
} from "@invoice/domain";
import { decideApproval, decideSupplierChangeApproval } from "@invoice/services";
import { idempotencyKey, jsonBody, pathId, route } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export const POST = route(async (context, request, { params }: Params) => {
  const { id } = await params;
  const approvalId = pathId(id);
  const body = await jsonBody<{ decision?: string; reason?: string }>(request);
  const tenantId = context.principal.tenantId;

  if (context.services.repos.approvals.findById(tenantId, approvalId)) {
    if (body.decision !== "approved" && body.decision !== "rejected") {
      throw badRequestError("error.approval.decisionRequired", {}, {}, context.locale);
    }
    return decideApproval(context.services, {
      principal: context.principal,
      approvalId,
      decision: body.decision,
      reason: body.reason ?? "",
      correlationId: context.correlationId,
      idempotencyKey: idempotencyKey(request),
    });
  }

  if (context.services.repos.supplierChangeApprovals.findById(tenantId, approvalId)) {
    if (!(SUPPLIER_CHANGE_DECISIONS as readonly string[]).includes(body.decision ?? "")) {
      throw badRequestError("error.approval.decisionRequired", {}, {}, context.locale);
    }
    return decideSupplierChangeApproval(context.services, {
      principal: context.principal,
      approvalId,
      decision: body.decision as SupplierChangeDecision,
      reason: body.reason ?? "",
      correlationId: context.correlationId,
      idempotencyKey: idempotencyKey(request),
    });
  }

  throw notFoundError("error.approval.notFound", {}, {}, context.locale);
});
