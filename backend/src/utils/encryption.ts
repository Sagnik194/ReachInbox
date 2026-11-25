
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

import { env } from "../config/env.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

const ENCRYPTION_KEY = Buffer.from(
  env.SMTP_ENCRYPTION_KEY,
  "hex",
);

if (ENCRYPTION_KEY.length !== KEY_LENGTH) {
  throw new Error("Invalid SMTP encryption key length");
}

export function encryptSecret(plaintext: string): string {
  if (typeof plaintext !== "string" || plaintext.length === 0) {
    throw new Error("Cannot encrypt an empty secret");
  }

  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(
    ALGORITHM,
    ENCRYPTION_KEY,
    iv,
    { authTagLength: AUTH_TAG_LENGTH },
  );

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("hex"),
    authTag.toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
}

export function decryptSecret(encryptedValue: string): string {
  if (typeof encryptedValue !== "string") {
    throw new Error("Invalid encrypted secret");
  }

  const parts = encryptedValue.split(":");

  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Unsupported encrypted secret format");
  }

  const ivHex = parts[1];
  const authTagHex = parts[2];
  const ciphertextHex = parts[3];

  if (
    ivHex === undefined ||
    authTagHex === undefined ||
    ciphertextHex === undefined
  ) {
    throw new Error("Invalid encrypted secret format");
  }

  if (
    !/^[a-fA-F0-9]{24}$/.test(ivHex) ||
    !/^[a-fA-F0-9]{32}$/.test(authTagHex) ||
    !/^(?:[a-fA-F0-9]{2})+$/.test(ciphertextHex)
  ) {
    throw new Error("Invalid encrypted secret encoding");
  }

  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const ciphertext = Buffer.from(ciphertextHex, "hex");

  const decipher = createDecipheriv(
    ALGORITHM,
    ENCRYPTION_KEY,
    iv,
    { authTagLength: AUTH_TAG_LENGTH },
  );

  decipher.setAuthTag(authTag);

  try {
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return decrypted.toString("utf8");
  } catch {
    throw new Error(
      "Secret decryption failed: authentication check failed",
    );
  }
}
