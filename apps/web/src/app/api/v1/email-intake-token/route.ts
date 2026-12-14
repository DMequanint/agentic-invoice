import { getEmailIntakeTokenStatus, issueEmailIntakeToken } from "@invoice/services";
import { route } from "@/lib/api";

export const GET = route(async (context) =>
  getEmailIntakeTokenStatus(context.services, context.principal),
);

export const POST = route(async (context) =>
  issueEmailIntakeToken(context.services, {
    principal: context.principal,
    correlationId: context.correlationId,
  }),
);
