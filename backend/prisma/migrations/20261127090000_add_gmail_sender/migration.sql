ALTER TABLE `sender`
  ADD COLUMN `deliveryProvider` ENUM('SMTP', 'RESEND', 'GMAIL') NULL,
  ADD COLUMN `googleAccountId` VARCHAR(191) NULL,
  ADD COLUMN `encryptedGoogleRefreshToken` TEXT NULL,
  ADD UNIQUE INDEX `sender_userId_googleAccountId_key` (`userId`, `googleAccountId`);

UPDATE `sender`
SET `deliveryProvider` = CASE
  WHEN `smtpHost` = 'resend.invalid' THEN 'RESEND'
  ELSE 'SMTP'
END;
