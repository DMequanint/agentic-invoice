import { listRegisteredActions } from "@invoice/domain";
import { requireRole } from "@invoice/infra";
import { route } from "@/lib/api";

export const GET = route(async (context) => {
  requireRole(context.principal, "admin");
  return { items: listRegisteredActions() };
});
