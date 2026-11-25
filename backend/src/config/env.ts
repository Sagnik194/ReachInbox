
import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  // Application
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(5000),

  API_PREFIX: z
    .string()
    .regex(/^\/[a-zA-Z0-9/_-]*$/)
    .default("/api/v1"),

  FRONTEND_URL: z
    .string()
    .url()
    .default("http://localhost:5173"),

  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("debug"),

  // Email delivery can use per-sender SMTP locally or a hosted HTTPS API.
  EMAIL_DELIVERY_PROVIDER: z
    .enum(["smtp", "resend"])
    .default("smtp"),

  RESEND_API_KEY: z.string().optional(),

  // MySQL Database
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  // Google OAuth
  GOOGLE_CLIENT_ID: z.string().min(1, "GOOGLE_CLIENT_ID is required"),
  GOOGLE_CLIENT_SECRET: z.string().min(1, "GOOGLE_CLIENT_SECRET is required"),
  GOOGLE_CALLBACK_URL: z.string().url(),

  // Slack OAuth
  SLACK_CLIENT_ID: z.string().min(1, "SLACK_CLIENT_ID is required"),
  SLACK_CLIENT_SECRET: z.string().min(1, "SLACK_CLIENT_SECRET is required"),
  SLACK_REDIRECT_URI: z.string().url(),

  // Elasticsearch
  ELASTICSEARCH_NODE: z
    .string()
    .url()
    .refine(
      (value) => value.startsWith("https://"),
      "ELASTICSEARCH_NODE must use HTTPS",
    ),

  ELASTICSEARCH_API_KEY: z
    .string()
    .min(1, "ELASTICSEARCH_API_KEY is required"),

  // Session / JWT configuration
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters"),

  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/)
    .default("1d"),

  // SMTP credential encryption
  SMTP_ENCRYPTION_KEY: z
    .string()
    .regex(
      /^[a-fA-F0-9]{64}$/,
      "SMTP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters",
    ),

  // Redis Cloud
  REDIS_HOST: z.string().min(1, "REDIS_HOST is required"),

  REDIS_PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535),

  REDIS_USERNAME: z.string().min(1, "REDIS_USERNAME is required"),

  REDIS_PASSWORD: z.string().min(1, "REDIS_PASSWORD is required"),

  REDIS_TLS: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),

  WORKER_CONCURRENCY: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(5),
}).superRefine((config, context) => {
  if (
    config.EMAIL_DELIVERY_PROVIDER === "resend" &&
    !config.RESEND_API_KEY?.trim()
  ) {
    context.addIssue({
      code: "custom",
      path: ["RESEND_API_KEY"],
      message: "RESEND_API_KEY is required when EMAIL_DELIVERY_PROVIDER=resend",
    });
  }
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration:");

  for (const issue of result.error.issues) {
    console.error(
      `${issue.path.join(".")}: ${issue.message}`,
    );
  }

  process.exit(1);
}

export const env = Object.freeze(result.data);
