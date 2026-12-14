import { randomBytes } from "node:crypto";
import {
  AUDIT_EVENT_TYPES,
  badRequestError,
  emailIntakePayloadSchema,
  emailSenderPatternSchema,
  evaluateSenderAuthentication,
  newUUID,
  normalizeEmailSenderPattern,
  senderDomain,
  senderMatchesAllowlist,
  type EmailIntakeRecord,
  type EmailSenderAllowlistEntry,
  type InvoiceDocument,
  type Principal,
  type UUID,
} from "@invoice/domain";
import { requireRole, sha256, uuidFromExternalId } from "@invoice/infra";
import type { ServiceContext } from "./context";
import { submitDocument } from "./ingestion";

const EMAIL_INTAKE_ACTOR = uuidFromExternalId("service", "email-intake");

export interface EmailIntakeResult {
  intake: EmailIntakeRecord;
  document: InvoiceDocument;
  jobId: UUID;
  replayed: boolean;
}

function parseInput<T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T } },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success || result.data === undefined) {
    throw badRequestError("error.supplierChange.invalidInput");
  }
  return result.data;
}

export function registerEmailSender(
  context: ServiceContext,
  input: { principal: Principal; pattern: string; correlationId: string },
): EmailSenderAllowlistEntry {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;
  const pattern = normalizeEmailSenderPattern(parseInput(emailSenderPatternSchema, input.pattern));
  const existing = context.repos.emailSenders.findByTenantAndPattern(tenantId, pattern);
  if (existing) return existing;
  const entry: EmailSenderAllowlistEntry = {
    id: newUUID(),
    tenantId,
    pattern,
    createdAt: new Date().toISOString(),
    createdBy: input.principal.userId,
  };
  context.db.transaction(() => {
    context.repos.emailSenders.insert(entry);
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.EMAIL_SENDER_REGISTERED,
      correlationId: input.correlationId,
      payload: { senderId: entry.id, pattern: entry.pattern },
    });
  });
  return entry;
}

export function listEmailSenders(
  context: ServiceContext,
  principal: Principal,
): EmailSenderAllowlistEntry[] {
  return context.repos.emailSenders.list(principal.tenantId);
}

export function issueEmailIntakeToken(
  context: ServiceContext,
  input: { principal: Principal; correlationId: string },
): { token: string; tenantId: UUID; createdAt: string; rotated: boolean } {
  requireRole(input.principal, "admin");
  const tenantId = input.principal.tenantId;
  const token = randomBytes(32).toString("base64url");
  const tokenHash = sha256(token);
  const existing = context.repos.intakeTokens.findByTenant(tenantId);
  const createdAt = new Date().toISOString();
  context.db.transaction(() => {
    context.repos.intakeTokens.upsert({
      tenantId,
      tokenHash,
      createdAt: existing?.createdAt ?? createdAt,
      createdBy: input.principal.userId,
      rotatedAt: existing ? createdAt : null,
    });
    context.repos.audit.insert({
      tenantId,
      actorType: "user",
      actorId: input.principal.userId,
      eventType: AUDIT_EVENT_TYPES.EMAIL_INTAKE_TOKEN_ISSUED,
      correlationId: input.correlationId,
      payload: { rotated: Boolean(existing), tokenHashPrefix: tokenHash.slice(0, 12) },
    });
  });
  return { token, tenantId, createdAt, rotated: Boolean(existing) };
}

export function authenticateEmailIntakeToken(
  context: ServiceContext,
  token: string | null | undefined,
): UUID | null {
  if (!token || token.length < 24) return null;
  const record = context.repos.intakeTokens.findByHash(sha256(token));
  return record?.tenantId ?? null;
}

function recordRejected(
  context: ServiceContext,
  tenantId: UUID,
  payload: {
    messageId: string;
    sender: string;
    subject?: string;
    receivedAt?: string;
    attachment: { filename: string; contentBase64: string };
  },
  rejectionCode: string,
  correlationId: string,
): void {
  const createdAt = new Date().toISOString();
  context.db.transaction(() => {
    context.repos.emailIntakes.insert({
      id: newUUID(),
      tenantId,
      messageId: payload.messageId,
      sender: payload.sender,
      subject: payload.subject ?? null,
      receivedAt: payload.receivedAt ?? createdAt,
      attachmentFilename: payload.attachment.filename,
      attachmentHash: sha256(Buffer.from(payload.attachment.contentBase64, "base64")),
      documentId: null,
      status: "rejected",
      rejectionCode,
      createdAt,
    });
    context.repos.audit.insert({
      tenantId,
      actorType: "service",
      actorId: "email-intake",
      eventType: AUDIT_EVENT_TYPES.EMAIL_INTAKE_REJECTED,
      correlationId,
      payload: {
        reason: rejectionCode,
        senderDomain: senderDomain(payload.sender),
        messageIdHash: sha256(payload.messageId).slice(0, 16),
      },
    });
  });
}

export async function processEmailIntake(
  context: ServiceContext,
  input: { tenantId: UUID; payload: unknown; correlationId: string },
): Promise<EmailIntakeResult> {
  const payload = parseInput(emailIntakePayloadSchema, input.payload);
  const tenantId = input.tenantId;

  const existing = context.repos.emailIntakes.findAcceptedByMessageId(tenantId, payload.messageId);
  if (existing?.documentId) {
    const document = context.repos.documents.findById(tenantId, existing.documentId);
    const job = document ? context.repos.jobs.findByDocumentId(tenantId, document.id) : null;
    if (document && job) {
      return { intake: existing, document, jobId: job.id, replayed: true };
    }
  }

  const senderAllowed = context.repos.emailSenders
    .list(tenantId)
    .some((entry) => senderMatchesAllowlist(payload.sender, entry.pattern));
  if (!senderAllowed) {
    recordRejected(context, tenantId, payload, "sender_not_verified", input.correlationId);
    throw badRequestError("error.email.senderNotVerified", {
      senderDomain: senderDomain(payload.sender),
    });
  }

  const authentication = evaluateSenderAuthentication(payload.sender, payload.authentication, {
    required: process.env.EMAIL_REQUIRE_SENDER_AUTH === "true",
  });
  if (!authentication.accepted) {
    recordRejected(context, tenantId, payload, authentication.reason, input.correlationId);
    throw badRequestError("error.email.senderNotAuthenticated", {
      reason: authentication.reason,
    });
  }

  const data = Buffer.from(payload.attachment.contentBase64, "base64");
  if (data.length === 0) {
    recordRejected(context, tenantId, payload, "empty_attachment", input.correlationId);
    throw badRequestError("error.document.empty");
  }

  let submitted;
  try {
    submitted = await submitDocument(context, {
      principal: { tenantId, userId: EMAIL_INTAKE_ACTOR, roles: ["viewer"] },
      filename: payload.attachment.filename,
      mimeType: payload.attachment.mimeType,
      data,
      correlationId: input.correlationId,
      idempotencyKey: `email:${payload.messageId}`,
      sourceType: "email",
      uploaderId: EMAIL_INTAKE_ACTOR,
      actorType: "service",
    });
  } catch (error) {
    recordRejected(context, tenantId, payload, "document_rejected", input.correlationId);
    throw error;
  }

  const createdAt = new Date().toISOString();
  const intake: EmailIntakeRecord = {
    id: newUUID(),
    tenantId,
    messageId: payload.messageId,
    sender: payload.sender,
    subject: payload.subject ?? null,
    receivedAt: payload.receivedAt ?? createdAt,
    attachmentFilename: payload.attachment.filename,
    attachmentHash: submitted.document.contentHash,
    documentId: submitted.document.id,
    status: "accepted",
    rejectionCode: null,
    createdAt,
  };
  context.db.transaction(() => {
    context.repos.emailIntakes.insert(intake);
    context.repos.audit.insert({
      tenantId,
      actorType: "service",
      actorId: "email-intake",
      eventType: AUDIT_EVENT_TYPES.EMAIL_INTAKE_ACCEPTED,
      correlationId: input.correlationId,
      payload: {
        intakeId: intake.id,
        documentId: submitted.document.id,
        senderDomain: senderDomain(payload.sender),
        attachmentHash: intake.attachmentHash,
      },
    });
  });
  return { intake, document: submitted.document, jobId: submitted.jobId, replayed: false };
}

export function listEmailIntakes(
  context: ServiceContext,
  principal: Principal,
  limit = 25,
): EmailIntakeRecord[] {
  requireRole(principal, "admin");
  return context.repos.emailIntakes.list(principal.tenantId, limit);
}

export function getEmailIntakeTokenStatus(
  context: ServiceContext,
  principal: Principal,
): { configured: boolean; rotatedAt: string | null } {
  const record = context.repos.intakeTokens.findByTenant(principal.tenantId);
  return { configured: record !== null, rotatedAt: record?.rotatedAt ?? null };
}
