import { subsidiaryGroupReport } from "@invoice/services";
import { route } from "@/lib/api";

export const GET = route(async (context) =>
  subsidiaryGroupReport(context.services, context.principal),
);
