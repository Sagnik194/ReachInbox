
import { describe, it, expect } from "vitest";
import {
  encryptSecret,
  decryptSecret,
} from "../src/utils/encryption.js";

describe("AES-256-GCM encryption utility", () => {
  it("should encrypt and decrypt a secret correctly", () => {
    const original = "test-smtp-password-123";

    const encrypted = encryptSecret(original);
    const decrypted = decryptSecret(encrypted);

    expect(encrypted).not.toBe(original);
    expect(decrypted).toBe(original);
  });

  it("should generate unique ciphertext for the same secret", () => {
    const original = "same-password";

    const encryptedOne = encryptSecret(original);
    const encryptedTwo = encryptSecret(original);

    expect(encryptedOne).not.toBe(encryptedTwo);
    expect(decryptSecret(encryptedOne)).toBe(original);
    expect(decryptSecret(encryptedTwo)).toBe(original);
  });

  it("should reject modified ciphertext", () => {
    const encrypted = encryptSecret("secure-password");
    const parts = encrypted.split(":");

    const ciphertext = parts[3];

    if (!ciphertext) {
      throw new Error("Missing ciphertext");
    }

    const modifiedCiphertext =
      ciphertext[0] === "0"
        ? "1" + ciphertext.slice(1)
        : "0" + ciphertext.slice(1);

    parts[3] = modifiedCiphertext;

    expect(() => decryptSecret(parts.join(":"))).toThrow(
      "Secret decryption failed",
    );
  });

  it("should reject invalid encrypted formats", () => {
    expect(() => decryptSecret("invalid-data")).toThrow();
    expect(() => decryptSecret("v2:invalid")).toThrow();
  });

  it("should reject an empty plaintext", () => {
    expect(() => encryptSecret("")).toThrow(
      "Cannot encrypt an empty secret",
    );
  });
});
