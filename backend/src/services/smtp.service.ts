
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

export interface SmtpConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  useTls: boolean;
}

export interface SmtpVerificationResult {
  success: boolean;
  message: string;
}

export interface SmtpEmailMessage {
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  text: string;
}

export interface SmtpSendResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
  previewUrl: string | null;
}

export type SmtpDeliveryOutcome =
  | "RETRYABLE"
  | "PERMANENT"
  | "UNKNOWN";

export type DeliveryOutcome = SmtpDeliveryOutcome;

interface NodemailerErrorDetails {
  code?: string;
  command?: string;
  response?: string;
  responseCode?: number;
}

export class EmailDeliveryError extends Error {
  public readonly outcome: SmtpDeliveryOutcome;
  public readonly smtpCode?: string;
  public readonly command?: string;
  public readonly responseCode?: number;

  constructor(
    message: string,
    outcome: SmtpDeliveryOutcome,
    details: NodemailerErrorDetails = {},
  ) {
    super(message);

    this.name = "EmailDeliveryError";
    this.outcome = outcome;
    this.smtpCode = details.code;
    this.command = details.command;
    this.responseCode = details.responseCode;

    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class SmtpDeliveryError extends EmailDeliveryError {
  constructor(
    message: string,
    outcome: SmtpDeliveryOutcome,
    details: NodemailerErrorDetails = {},
  ) {
    super(message, outcome, details);
    this.name = "SmtpDeliveryError";
  }
}

const SMTP_CONNECTION_TIMEOUT = 10_000;
const SMTP_GREETING_TIMEOUT = 10_000;
const SMTP_SOCKET_TIMEOUT = 15_000;

const PRE_DATA_COMMANDS = new Set([
  "CONN",
  "CONNECT",
  "EHLO",
  "HELO",
  "AUTH",
  "STARTTLS",
  "MAIL",
  "MAIL FROM",
  "RCPT",
  "RCPT TO",
]);

function getErrorDetails(error: unknown): NodemailerErrorDetails {
  if (typeof error !== "object" || error === null) {
    return {};
  }

  const candidate = error as Record<string, unknown>;

  return {
    code:
      typeof candidate.code === "string"
        ? candidate.code
        : undefined,
    command:
      typeof candidate.command === "string"
        ? candidate.command.toUpperCase()
        : undefined,
    response:
      typeof candidate.response === "string"
        ? candidate.response
        : undefined,
    responseCode:
      typeof candidate.responseCode === "number"
        ? candidate.responseCode
        : undefined,
  };
}

export function classifySmtpError(
  details: NodemailerErrorDetails,
): SmtpDeliveryOutcome {
  const responseCode = details.responseCode;

  if (responseCode !== undefined) {
    if (responseCode >= 400 && responseCode < 500) {
      return "RETRYABLE";
    }

    if (responseCode >= 500 && responseCode < 600) {
      return "PERMANENT";
    }

    return "UNKNOWN";
  }

  const command = details.command;

  if (command && PRE_DATA_COMMANDS.has(command)) {
    return "RETRYABLE";
  }

  return "UNKNOWN";
}

function createSmtpTransport(
  config: SmtpConfig,
): Transporter {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,

    secure: config.useTls && config.port === 465,
    requireTLS: config.useTls && config.port !== 465,

    auth: {
      user: config.username,
      pass: config.password,
    },

    connectionTimeout: SMTP_CONNECTION_TIMEOUT,
    greetingTimeout: SMTP_GREETING_TIMEOUT,
    socketTimeout: SMTP_SOCKET_TIMEOUT,

    pool: false,
  });
}

export async function verifySmtpConnection(
  config: SmtpConfig,
): Promise<SmtpVerificationResult> {
  let transporter: Transporter | undefined;

  try {
    transporter = createSmtpTransport(config);

    await transporter.verify();

    return {
      success: true,
      message: "SMTP connection verified successfully",
    };
  } catch {
    return {
      success: false,
      message:
        "SMTP verification failed. Check your server and credentials.",
    };
  } finally {
    transporter?.close();
  }
}

export async function sendSmtpEmail(
  config: SmtpConfig,
  message: SmtpEmailMessage,
): Promise<SmtpSendResult> {
  const transporter = createSmtpTransport(config);

  try {
    const result = await transporter.sendMail({
      from: {
        name: message.fromName,
        address: message.fromEmail,
      },
      to: message.to,
      subject: message.subject,
      text: message.text,
    });

    return {
      messageId: result.messageId,
      accepted: (result.accepted ?? []).map(String),
      rejected: (result.rejected ?? []).map(String),
      previewUrl: nodemailer.getTestMessageUrl(result) || null,
    };
  } catch (error: unknown) {
    const details = getErrorDetails(error);
    const outcome = classifySmtpError(details);

    const messageText =
      error instanceof Error
        ? error.message
        : "Unknown SMTP delivery error";

    throw new SmtpDeliveryError(
      messageText,
      outcome,
      details,
    );
  } finally {
    transporter.close();
  }
}
