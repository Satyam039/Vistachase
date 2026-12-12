-- Admin → Custom booking links (owner, 2026-12-12): private trips built by staff and paid through a
-- private link. Additive only: two new tables, nothing existing changes.
-- CreateTable
CREATE TABLE "CustomBookingLink" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "tripType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "customerPhone" TEXT,
    "guests" INTEGER NOT NULL,
    "departureDate" DATE NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "packageSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "showItinerary" BOOLEAN NOT NULL DEFAULT true,
    "days" JSONB NOT NULL,
    "regularCents" INTEGER NOT NULL,
    "discountedCents" INTEGER,
    "taxBasisPoints" INTEGER NOT NULL DEFAULT 500,
    "totalCents" INTEGER NOT NULL,
    "allowPartPayment" BOOLEAN NOT NULL DEFAULT false,
    "partPaymentCents" INTEGER,
    "balanceDueDate" DATE,
    "notes" TEXT,
    "policies" JSONB NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CAD',
    "paidCents" INTEGER NOT NULL DEFAULT 0,
    "enquiryId" TEXT,
    "createdById" TEXT,
    "emailedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomBookingLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomBookingPayment" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "transactionId" TEXT NOT NULL,
    "emailedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomBookingPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomBookingLink_reference_key" ON "CustomBookingLink"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "CustomBookingLink_token_key" ON "CustomBookingLink"("token");

-- CreateIndex
CREATE INDEX "CustomBookingLink_status_idx" ON "CustomBookingLink"("status");

-- CreateIndex
CREATE INDEX "CustomBookingLink_createdAt_idx" ON "CustomBookingLink"("createdAt");

-- CreateIndex
CREATE INDEX "CustomBookingLink_customerEmail_idx" ON "CustomBookingLink"("customerEmail");

-- CreateIndex
CREATE UNIQUE INDEX "CustomBookingPayment_transactionId_key" ON "CustomBookingPayment"("transactionId");

-- CreateIndex
CREATE INDEX "CustomBookingPayment_linkId_idx" ON "CustomBookingPayment"("linkId");

-- AddForeignKey
ALTER TABLE "CustomBookingPayment" ADD CONSTRAINT "CustomBookingPayment_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "CustomBookingLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

