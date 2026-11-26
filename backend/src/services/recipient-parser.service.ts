
import { parse } from "csv-parse/sync";

export interface RecipientParseResult {
  recipients: string[];
  totalFound: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
}

const MAX_RECIPIENTS = 10_000;
const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

function isValidEmail(value: string): boolean {
  return (
    value.length <= 254 &&
    EMAIL_REGEX.test(value)
  );
}

function extractEmailCandidates(
  content: string,
  filename: string,
): string[] {
  const extension = filename.toLowerCase().split(".").pop();

  if (extension === "txt") {
    return content
      .split(/[\s,;]+/)
      .map((value) => value.trim())
      .filter(Boolean);
  }

  if (extension !== "csv") {
    throw new Error("Only CSV and TXT files are supported");
  }

  const records = parse(content, {
    bom: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  }) as string[][];

  if (records.length === 0) {
    return [];
  }

  const headers = records[0]?.map((header) =>
    header.trim().toLowerCase(),
  );

  const emailColumnIndex = headers?.findIndex((header) =>
    ["email", "email address", "e-mail", "recipient"].includes(header),
  ) ?? -1;

  if (emailColumnIndex >= 0) {
    return records
      .slice(1)
      .map((record) => record[emailColumnIndex]?.trim() ?? "")
      .filter(Boolean);
  }

  return records.flatMap((record) => record);
}

export function parseRecipients(
  content: string,
  filename: string,
): RecipientParseResult {
  if (!content.trim()) {
    throw new Error("Uploaded file is empty");
  }

  const candidates = extractEmailCandidates(content, filename);

  if (candidates.length > MAX_RECIPIENTS) {
    throw new Error(
      `Maximum ${MAX_RECIPIENTS} recipient entries are allowed`,
    );
  }

  const uniqueRecipients = new Set<string>();
  let invalidCount = 0;
  let duplicateCount = 0;

  for (const candidate of candidates) {
    // Accept common plain-text key/value exports such as `email=user@example.com`.
    const email = candidate
      .trim()
      .replace(/^email\s*[:=]\s*/i, "")
      .toLowerCase();

    if (!isValidEmail(email)) {
      invalidCount++;
      continue;
    }

    if (uniqueRecipients.has(email)) {
      duplicateCount++;
      continue;
    }

    uniqueRecipients.add(email);
  }

  const recipients = [...uniqueRecipients];

  return {
    recipients,
    totalFound: candidates.length,
    validCount: recipients.length,
    duplicateCount,
    invalidCount,
  };
}
