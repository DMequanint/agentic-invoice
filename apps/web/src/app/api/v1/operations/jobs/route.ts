import type { Job } from "@invoice/infra";
import { listOperationsJobs } from "@invoice/services";
import { route } from "@/lib/api";

const JOB_STATUSES: Job["status"][] = [
  "pending",
  "processing",
  "completed",
  "failed",
  "dead_letter",
];

export const GET = route(async (context, request) => {
  const url = new URL(request.url);
  const requested = url.searchParams.get("status");
  const status = JOB_STATUSES.find((value) => value === requested);
  const limit = Number(url.searchParams.get("limit") ?? "50");
  return listOperationsJobs(context.services, context.principal, {
    status,
    limit: Number.isInteger(limit) ? limit : 50,
  });
});
