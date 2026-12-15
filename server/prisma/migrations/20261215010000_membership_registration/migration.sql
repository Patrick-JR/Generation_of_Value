-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "applicationKey" TEXT,
ADD COLUMN     "approvalEmailSentAt" TIMESTAMP(3),
ADD COLUMN     "approvalEmailStartedAt" TIMESTAMP(3),
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "department" TEXT,
ADD COLUMN     "guardianName" TEXT,
ADD COLUMN     "guardianPhone" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "membershipNumber" TEXT,
ADD COLUMN     "referral" TEXT,
ADD COLUMN     "registrationEmailSentAt" TIMESTAMP(3),
ADD COLUMN     "registrationEmailStartedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "memberships_applicationKey_key" ON "memberships"("applicationKey");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_membershipNumber_key" ON "memberships"("membershipNumber");

-- CreateIndex
CREATE INDEX "memberships_status_createdAt_idx" ON "memberships"("status", "createdAt");

