-- AlterTable
ALTER TABLE "public"."Document" ADD COLUMN     "subsidiaryId" TEXT;

-- AlterTable
ALTER TABLE "public"."Case" ADD COLUMN     "subsidiaryId" TEXT;

-- CreateTable
CREATE TABLE "public"."PaymentProposal" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subsidiaryId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PaymentLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "supplierId" TEXT,
    "beneficiaryRef" TEXT NOT NULL,
    "amountMinorUnits" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "remittanceInformation" TEXT NOT NULL,
    "dueDate" TEXT,
    "status" TEXT NOT NULL,

    CONSTRAINT "PaymentLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PaymentApproval" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "approverId" TEXT,
    "contentHash" TEXT NOT NULL,
    "decision" TEXT,
    "reason" TEXT,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PaymentExport" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "exportedBy" TEXT NOT NULL,
    "exportedAt" TIMESTAMP(3) NOT NULL,
    "externalRef" TEXT NOT NULL,

    CONSTRAINT "PaymentExport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PaymentReconciliation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "matchedLines" INTEGER NOT NULL,
    "unmatchedLines" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SubsidiarySupplierChangePolicy" (
    "tenantId" TEXT NOT NULL,
    "subsidiaryId" TEXT NOT NULL,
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

    CONSTRAINT "SubsidiarySupplierChangePolicy_pkey" PRIMARY KEY ("tenantId","subsidiaryId")
);

-- CreateIndex
CREATE INDEX "PaymentProposal_tenantId_createdAt_idx" ON "public"."PaymentProposal"("tenantId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PaymentLine_tenantId_proposalId_idx" ON "public"."PaymentLine"("tenantId", "proposalId");

-- CreateIndex
CREATE INDEX "PaymentApproval_tenantId_proposalId_idx" ON "public"."PaymentApproval"("tenantId", "proposalId");

-- CreateIndex
CREATE INDEX "PaymentExport_tenantId_proposalId_idx" ON "public"."PaymentExport"("tenantId", "proposalId");

-- CreateIndex
CREATE INDEX "PaymentReconciliation_tenantId_proposalId_idx" ON "public"."PaymentReconciliation"("tenantId", "proposalId");

