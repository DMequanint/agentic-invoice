import { listEmailSenders, registerEmailSender } from "@invoice/services";
import { jsonBody, route } from "@/lib/api";

export const GET = route(async (context) => listEmailSenders(context.services, context.principal));

export const POST = route(async (context, request) => {
  const body = await jsonBody<{ pattern?: string }>(request);
  return registerEmailSender(context.services, {
    principal: context.principal,
    pattern: body.pattern ?? "",
    correlationId: context.correlationId,
  });
}, 201);
