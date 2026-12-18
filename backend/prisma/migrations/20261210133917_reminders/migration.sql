-- AlterTable
ALTER TABLE "SystemSettings" ADD COLUMN     "appointmentReminderHours" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "clientUpdateFrequency" TEXT NOT NULL DEFAULT 'weekly',
ADD COLUMN     "courtDateReminderDays" INTEGER[] DEFAULT ARRAY[7, 1]::INTEGER[],
ADD COLUMN     "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "staleCaseDays" INTEGER NOT NULL DEFAULT 14;

-- CreateTable
CREATE TABLE "ReminderLog" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReminderLog_key_key" ON "ReminderLog" ("key");

-- CreateIndex
CREATE INDEX "ReminderLog_kind_createdAt_idx" ON "ReminderLog" ("kind", "createdAt");