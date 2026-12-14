-- CreateTable
CREATE TABLE "public"."SupplierShare" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "sharedBy" TEXT NOT NULL,
    "sharedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierShare_tenantId_sharedAt_idx" ON "public"."SupplierShare"("tenantId", "sharedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierShare_tenantId_supplierId_key" ON "public"."SupplierShare"("tenantId", "supplierId");

