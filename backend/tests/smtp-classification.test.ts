
import { describe, expect, it } from "vitest";

import { classifySmtpError } from "../src/services/smtp.service.js";

describe("SMTP error classification", () => {
  it("classifies connection failures before SMTP DATA as retryable", () => {
    expect(
      classifySmtpError({
        code: "ETIMEDOUT",
        command: "CONN",
      }),
    ).toBe("RETRYABLE");
  });

  it("classifies authentication-stage connection failures as retryable", () => {
    expect(
      classifySmtpError({
        code: "ECONNECTION",
        command: "AUTH",
      }),
    ).toBe("RETRYABLE");
  });

  it("classifies explicit SMTP 4xx responses as retryable", () => {
    expect(
      classifySmtpError({
        responseCode: 451,
        response: "451 Temporary server error",
        command: "DATA",
      }),
    ).toBe("RETRYABLE");
  });

  it("classifies explicit SMTP 5xx responses as permanent", () => {
    expect(
      classifySmtpError({
        responseCode: 550,
        response: "550 Mailbox unavailable",
        command: "RCPT TO",
      }),
    ).toBe("PERMANENT");
  });

  it("classifies ambiguous DATA-stage connection failures as unknown", () => {
    expect(
      classifySmtpError({
        code: "ECONNECTION",
        command: "DATA",
      }),
    ).toBe("UNKNOWN");
  });

  it("classifies connection failures without a known command as unknown", () => {
    expect(
      classifySmtpError({
        code: "ETIMEDOUT",
      }),
    ).toBe("UNKNOWN");
  });

  it("classifies unexpected SMTP response codes conservatively", () => {
    expect(
      classifySmtpError({
        responseCode: 250,
        command: "DATA",
      }),
    ).toBe("UNKNOWN");
  });
});
