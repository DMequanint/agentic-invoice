-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "public"."Tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Document" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "originalObjectId" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "detectedFormat" TEXT,
    "parserVersion" TEXT,
    "processingStatus" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploaderId" TEXT NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Invoice" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Finding" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "messageKey" TEXT NOT NULL,
    "messageParams" JSONB NOT NULL,
    "evidenceRefs" JSONB NOT NULL,
    "ruleVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Case" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "assigneeId" TEXT,
    "priority" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "resolutionCode" TEXT,
    "resolutionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Comment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Proposal" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Proposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Approval" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "actionFingerprint" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "decidedBy" TEXT,
    "decision" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "Approval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AuditEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "caseId" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "correlationId" TEXT NOT NULL,
    "beforeRef" TEXT,
    "afterRef" TEXT,
    "approvalRef" TEXT,
    "payload" JSONB NOT NULL,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Job" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,
    "correlationId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Idempotency" (
    "tenantId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Idempotency_pkey" PRIMARY KEY ("tenantId","scope","key")
);

-- CreateTable
CREATE TABLE "public"."PurchaseOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "poNumber" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Summary" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "inputRefs" JSONB NOT NULL,
    "output" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Summary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."OutboxEntry" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "approvalId" TEXT NOT NULL,
    "actionName" TEXT NOT NULL,
    "actionFingerprint" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "correlationId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "approverId" TEXT NOT NULL,

    CONSTRAINT "OutboxEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Supplier" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subsidiaryId" TEXT,
    "name" TEXT NOT NULL,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "addressLine" TEXT,
    "bankAccountIban" TEXT,
    "bankAccountBic" TEXT,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SupplierTrustedContact" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL,
    "establishedAt" TIMESTAMP(3) NOT NULL,
    "establishedBy" TEXT NOT NULL,

    CONSTRAINT "SupplierTrustedContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SupplierChangeCase" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierId" TEXT,
    "supplierVersion" INTEGER,
    "status" TEXT NOT NULL,
    "requestSource" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL,
    "changeSetHash" TEXT NOT NULL,
    "riskFlags" JSONB NOT NULL,
    "applyStatus" TEXT NOT NULL,
    "externalRef" TEXT,
    "appliedAt" TIMESTAMP(3),
    "escalated" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "SupplierChangeCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SupplierChangeField" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "fieldName" TEXT NOT NULL,
    "currentValue" TEXT,
    "proposedValue" TEXT NOT NULL,
    "sourceDocumentRef" TEXT,
    "verifiedValue" TEXT,
    "sensitive" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierChangeField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SupplierVerificationRecord" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "verifierId" TEXT NOT NULL,
    "trustedContactRef" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "changeSetHash" TEXT NOT NULL,
    "attemptedAt" TIMESTAMP(3) NOT NULL,
    "outcome" TEXT NOT NULL,
    "evidenceRef" TEXT,
    "notesRedacted" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierVerificationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SupplierChangeApproval" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "approverId" TEXT,
    "changeSetHash" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "decision" TEXT,
    "reason" TEXT,
    "overrideVerification" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "SupplierChangeApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SupplierChangeAuditEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "correlationId" TEXT NOT NULL,
    "sourceRef" TEXT,
    "payload" JSONB NOT NULL,

    CONSTRAINT "SupplierChangeAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SupplierChangePolicy" (
    "tenantId" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "policySequence" INTEGER NOT NULL,
    "approverRole" TEXT NOT NULL,
    "requireSeparateVerifier" BOOLEAN NOT NULL,
    "requireSeparateApprover" BOOLEAN NOT NULL,
    "requireConfirmedVerification" BOOLEAN NOT NULL,
    "allowApprovalOverride" BOOLEAN NOT NULL,
    "approvalExpiresAfterMinutes" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "SupplierChangePolicy_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "public"."EmailSenderAllowlist" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "EmailSenderAllowlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TenantIntakeToken" (
    "tenantId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT NOT NULL,
    "rotatedAt" TIMESTAMP(3),

    CONSTRAINT "TenantIntakeToken_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "public"."EmailIntake" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "subject" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "attachmentFilename" TEXT NOT NULL,
    "attachmentHash" TEXT NOT NULL,
    "documentId" TEXT,
    "status" TEXT NOT NULL,
    "rejectionCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailIntake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Subsidiary" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "parentSubsidiaryId" TEXT,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "baseCurrency" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subsidiary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SubsidiaryMembership" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subsidiaryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roles" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubsidiaryMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Session" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "activeOrganizationId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3),

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logo" TEXT,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Member" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "teamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Invitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT,
    "inviterId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Document_tenantId_receivedAt_idx" ON "public"."Document"("tenantId", "receivedAt" DESC);

-- CreateIndex
CREATE INDEX "Document_tenantId_contentHash_idx" ON "public"."Document"("tenantId", "contentHash");

-- CreateIndex
CREATE INDEX "Invoice_tenantId_documentId_idx" ON "public"."Invoice"("tenantId", "documentId");

-- CreateIndex
CREATE INDEX "Finding_tenantId_invoiceId_idx" ON "public"."Finding"("tenantId", "invoiceId");

-- CreateIndex
CREATE INDEX "Case_tenantId_createdAt_idx" ON "public"."Case"("tenantId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Case_tenantId_invoiceId_idx" ON "public"."Case"("tenantId", "invoiceId");

-- CreateIndex
CREATE INDEX "Comment_tenantId_caseId_createdAt_idx" ON "public"."Comment"("tenantId", "caseId", "createdAt");

-- CreateIndex
CREATE INDEX "Proposal_tenantId_caseId_idx" ON "public"."Proposal"("tenantId", "caseId");

-- CreateIndex
CREATE INDEX "Approval_tenantId_caseId_idx" ON "public"."Approval"("tenantId", "caseId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_caseId_timestamp_idx" ON "public"."AuditEvent"("tenantId", "caseId", "timestamp");

-- CreateIndex
CREATE INDEX "Job_status_createdAt_idx" ON "public"."Job"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Job_tenantId_idempotencyKey_key" ON "public"."Job"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_supplierName_poNumber_idx" ON "public"."PurchaseOrder"("tenantId", "supplierName", "poNumber");

-- CreateIndex
CREATE INDEX "Summary_tenantId_caseId_createdAt_idx" ON "public"."Summary"("tenantId", "caseId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "OutboxEntry_tenantId_caseId_createdAt_idx" ON "public"."OutboxEntry"("tenantId", "caseId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEntry_tenantId_actionFingerprint_key" ON "public"."OutboxEntry"("tenantId", "actionFingerprint");

-- CreateIndex
CREATE INDEX "Supplier_tenantId_name_idx" ON "public"."Supplier"("tenantId", "name");

-- CreateIndex
CREATE INDEX "SupplierTrustedContact_tenantId_supplierId_active_idx" ON "public"."SupplierTrustedContact"("tenantId", "supplierId", "active");

-- CreateIndex
CREATE INDEX "SupplierChangeCase_tenantId_createdAt_idx" ON "public"."SupplierChangeCase"("tenantId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "SupplierChangeCase_tenantId_supplierId_idx" ON "public"."SupplierChangeCase"("tenantId", "supplierId");

-- CreateIndex
CREATE INDEX "SupplierChangeField_tenantId_caseId_idx" ON "public"."SupplierChangeField"("tenantId", "caseId");

-- CreateIndex
CREATE INDEX "SupplierVerificationRecord_tenantId_caseId_createdAt_idx" ON "public"."SupplierVerificationRecord"("tenantId", "caseId", "createdAt");

-- CreateIndex
CREATE INDEX "SupplierChangeApproval_tenantId_caseId_createdAt_idx" ON "public"."SupplierChangeApproval"("tenantId", "caseId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "SupplierChangeAuditEvent_tenantId_caseId_timestamp_idx" ON "public"."SupplierChangeAuditEvent"("tenantId", "caseId", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "EmailSenderAllowlist_tenantId_pattern_key" ON "public"."EmailSenderAllowlist"("tenantId", "pattern");

-- CreateIndex
CREATE UNIQUE INDEX "TenantIntakeToken_tokenHash_key" ON "public"."TenantIntakeToken"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailIntake_tenantId_createdAt_idx" ON "public"."EmailIntake"("tenantId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Subsidiary_tenantId_name_key" ON "public"."Subsidiary"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "SubsidiaryMembership_tenantId_subsidiaryId_userId_key" ON "public"."SubsidiaryMembership"("tenantId", "subsidiaryId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "public"."User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_token_key" ON "public"."Session"("token");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "public"."Account"("userId");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "public"."Verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "public"."Organization"("slug");

-- CreateIndex
CREATE INDEX "Member_organizationId_userId_idx" ON "public"."Member"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "Invitation_organizationId_email_idx" ON "public"."Invitation"("organizationId", "email");

