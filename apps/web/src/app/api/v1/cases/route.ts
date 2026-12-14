import { type CaseStatus, type UUID } from "@invoice/domain";
import { route } from "@/lib/api";
import { listCases } from "@invoice/services";

export const GET = route(async (context, request) => {
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const assignee = url.searchParams.get("assignee");
  const supplier = url.searchParams.get("supplier");
  const subsidiaryId = url.searchParams.get("subsidiary_id");
  const cursor = url.searchParams.get("cursor") ?? undefined;
  const limit = Number(url.searchParams.get("limit") ?? 25);

  return listCases(context.services, context.principal.tenantId, {
    status: status ? (status as CaseStatus) : undefined,
    assignee: assignee ? (assignee as UUID) : undefined,
    supplier: supplier ?? undefined,
    subsidiaryId: subsidiaryId ? (subsidiaryId as UUID) : undefined,
    cursor,
    limit: Number.isFinite(limit) ? limit : 25,
  });
});
