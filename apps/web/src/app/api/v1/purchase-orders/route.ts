import { badRequestError, newUUID } from "@invoice/domain";
import { requireRole } from "@invoice/infra";
import { idempotencyKey, jsonBody, route } from "@/lib/api";
import { getServiceContext } from "@invoice/services";

export const POST = route(async (context, request) => {
  requireRole(context.principal, "admin");
  const body = await jsonBody<{
    supplierName?: string;
    poNumber?: string;
    grossTotal?: { currency?: string; minorUnits?: string };
  }>(request);
  if (
    !body.supplierName ||
    !body.poNumber ||
    !body.grossTotal?.currency ||
    !body.grossTotal?.minorUnits
  ) {
    throw badRequestError("error.document.requiredFields", {}, {}, context.locale);
  }
  const order = {
    id: newUUID(),
    tenantId: context.principal.tenantId,
    supplierName: body.supplierName,
    poNumber: body.poNumber,
    grossTotal: { currency: body.grossTotal.currency, minorUnits: body.grossTotal.minorUnits },
    receivedAt: new Date().toISOString(),
  };
  getServiceContext().repos.purchaseOrders.insert(order);
  return { order, idempotencyKey: idempotencyKey(request) };
}, 201);
