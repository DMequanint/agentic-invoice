import { z } from "zod";

export const actionRequestSchema = z
  .object({
    requestId: z.string().uuid(),
    principal: z
      .object({
        userId: z.string().uuid(),
        agentId: z.string().min(1).max(100),
        sessionId: z.string().min(1).max(200),
      })
      .strict(),
    action: z
      .object({
        name: z.string().min(1).max(120),
        resourceId: z.string().min(1).max(200),
        arguments: z.record(z.string(), z.unknown()),
      })
      .strict(),
    context: z.object({ correlationId: z.string().min(1).max(200) }).strict(),
  })
  .strict();

export type ActionRequest = z.infer<typeof actionRequestSchema>;
