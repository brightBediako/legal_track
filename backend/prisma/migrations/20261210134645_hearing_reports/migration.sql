-- CreateTable
CREATE TABLE "HearingReport" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "hearingDate" TIMESTAMP(3) NOT NULL,
    "outcome" TEXT NOT NULL,
    "nextSteps" TEXT,
    "nextHearingDate" TIMESTAMP(3),
    "internalNotes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HearingReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HearingReport_caseId_hearingDate_idx" ON "HearingReport"("caseId", "hearingDate");

-- CreateIndex
CREATE INDEX "HearingReport_status_idx" ON "HearingReport"("status");

-- AddForeignKey
ALTER TABLE "HearingReport" ADD CONSTRAINT "HearingReport_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HearingReport" ADD CONSTRAINT "HearingReport_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
