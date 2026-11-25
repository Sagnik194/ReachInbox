-- AlterTable
ALTER TABLE `scheduledemail` ADD COLUMN `processingStartedAt` DATETIME(3) NULL,
    ADD COLUMN `processingToken` VARCHAR(64) NULL;
