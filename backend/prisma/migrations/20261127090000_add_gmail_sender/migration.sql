ALTER TABLE `Sender`
  ADD COLUMN `deliveryProvider` ENUM('SMTP', 'RESEND', 'GMAIL') NULL,
  ADD COLUMN `googleAccountId` VARCHAR(191) NULL,
  ADD COLUMN `encryptedGoogleRefreshToken` TEXT NULL;

ALTER TABLE `Sender`
  ADD UNIQUE INDEX `Sender_userId_googleAccountId_key` (`userId`, `googleAccountId`);

UPDATE `Sender`
SET `deliveryProvider` = CASE
  WHEN `smtpHost` = 'resend.invalid' THEN 'RESEND'
  ELSE 'SMTP'
END;
