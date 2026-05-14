-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "WeeklyHangoutPromptStatus" AS ENUM ('OPEN', 'CLOSED_YES', 'CLOSED_NO');

-- CreateEnum
CREATE TYPE "HangoutVoteChoice" AS ENUM ('YES', 'NO');

-- CreateEnum
CREATE TYPE "TieBreakPreference" AS ENUM ('YES', 'NO');

-- CreateTable
CREATE TABLE "HangoutGuildConfig" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "hour" INTEGER NOT NULL,
    "minute" INTEGER NOT NULL,
    "voterRoleId" TEXT,
    "voteWindowHours" INTEGER NOT NULL DEFAULT 72,
    "noVotesReminderAfterHours" INTEGER NOT NULL DEFAULT 24,
    "secondNoVotesReminderAfterHours" INTEGER,
    "tieBreaksAs" "TieBreakPreference" NOT NULL DEFAULT 'NO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HangoutGuildConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyHangoutPrompt" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "weekKey" TEXT NOT NULL,
    "status" "WeeklyHangoutPromptStatus" NOT NULL DEFAULT 'OPEN',
    "voteClosesAt" TIMESTAMP(3) NOT NULL,
    "noVotesReminderSentAt" TIMESTAMP(3),
    "noVotesSecondReminderSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeeklyHangoutPrompt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyHangoutVote" (
    "id" TEXT NOT NULL,
    "promptId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choice" "HangoutVoteChoice" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeeklyHangoutVote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HangoutGuildState" (
    "guildId" TEXT NOT NULL,
    "lastInPersonHangoutAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HangoutGuildState_pkey" PRIMARY KEY ("guildId")
);

-- CreateIndex
CREATE UNIQUE INDEX "HangoutGuildConfig_guildId_key" ON "HangoutGuildConfig"("guildId");

-- CreateIndex
CREATE INDEX "WeeklyHangoutPrompt_guildId_status_idx" ON "WeeklyHangoutPrompt"("guildId", "status");

-- CreateIndex
CREATE INDEX "WeeklyHangoutPrompt_status_voteClosesAt_idx" ON "WeeklyHangoutPrompt"("status", "voteClosesAt");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyHangoutPrompt_guildId_weekKey_key" ON "WeeklyHangoutPrompt"("guildId", "weekKey");

-- CreateIndex
CREATE INDEX "WeeklyHangoutVote_promptId_idx" ON "WeeklyHangoutVote"("promptId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyHangoutVote_promptId_userId_key" ON "WeeklyHangoutVote"("promptId", "userId");

-- AddForeignKey
ALTER TABLE "WeeklyHangoutPrompt" ADD CONSTRAINT "WeeklyHangoutPrompt_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "HangoutGuildConfig"("guildId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyHangoutVote" ADD CONSTRAINT "WeeklyHangoutVote_promptId_fkey" FOREIGN KEY ("promptId") REFERENCES "WeeklyHangoutPrompt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
