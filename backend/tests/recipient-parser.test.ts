
import { describe, expect, it } from "vitest";
import { parseRecipients } from "../src/services/recipient-parser.service.js";

describe("Recipient Parser", () => {
  it("should extract valid email addresses from CSV", () => {
    const csv = [
      "name,email",
      "Rahul,rahul@example.com",
      "Priya,priya@example.com",
    ].join("\n");

    const result = parseRecipients(csv, "leads.csv");

    expect(result.recipients).toEqual([
      "rahul@example.com",
      "priya@example.com",
    ]);
    expect(result.validCount).toBe(2);
  });

  it("should remove duplicate email addresses", () => {
    const csv = [
      "name,email",
      "Rahul,rahul@example.com",
      "Another Rahul,rahul@example.com",
    ].join("\n");

    const result = parseRecipients(csv, "leads.csv");

    expect(result.validCount).toBe(1);
    expect(result.duplicateCount).toBe(1);
  });

  it("should reject invalid email addresses", () => {
    const csv = [
      "name,email",
      "Invalid,not-an-email",
      "Valid,valid@example.com",
    ].join("\n");

    const result = parseRecipients(csv, "leads.csv");

    expect(result.invalidCount).toBe(1);
    expect(result.validCount).toBe(1);
  });

  it("should extract email addresses from TXT files", () => {
    const content = [
      "rahul@example.com",
      "priya@example.com",
      "john@example.com",
    ].join("\n");

    const result = parseRecipients(content, "leads.txt");

    expect(result.validCount).toBe(3);
  });

  it("should normalize email key/value rows from TXT files", () => {
    const result = parseRecipients(
      "email=sensuvankar92@gmail.com",
      "leads.txt",
    );

    expect(result.recipients).toEqual(["sensuvankar92@gmail.com"]);
    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(0);
  });

  it("should normalize email addresses to lowercase", () => {
    const content = "RAHUL@EXAMPLE.COM";

    const result = parseRecipients(content, "leads.txt");

    expect(result.recipients).toEqual([
      "rahul@example.com",
    ]);
  });

  it("should reject empty files", () => {
    expect(() => parseRecipients("", "leads.csv"))
      .toThrow("Uploaded file is empty");
  });

  it("should reject unsupported file formats", () => {
    expect(() => parseRecipients("test", "leads.pdf"))
      .toThrow("Only CSV and TXT files are supported");
  });

  it("should reject more than 10,000 recipient entries", () => {
    const content = Array.from(
      { length: 10_001 },
      (_, index) => `user${index}@example.com`,
    ).join("\n");

    expect(() => parseRecipients(content, "leads.txt"))
      .toThrow("Maximum 10000 recipient entries are allowed");
  });
});
