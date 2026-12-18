-- AlterTable: new documents are private to staff by default
ALTER TABLE "Document" ADD COLUMN "sharedWithClient" BOOLEAN NOT NULL DEFAULT false;

-- Preserve current behaviour for existing rows: clients could already see
-- every document on their cases, so keep those visible.
UPDATE "Document" SET "sharedWithClient" = true;

-- CreateIndex
CREATE INDEX "Document_sharedWithClient_idx" ON "Document"("sharedWithClient");
