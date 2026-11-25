
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import { rateLimit } from "express-rate-limit";

import emailSearchRoutes from "./routes/email-search.routes.js";

import { env } from "./config/env.js";
import { logger } from "./utils/logger.js";

import {
  errorHandler,
  notFoundHandler,
} from "./middlewares/error.middleware.js";

import { requireAuth } from "./middlewares/auth.middleware.js";

import { serverAdapter } from "./config/bull-board.js";

import authRoutes from "./routes/auth.routes.js";
import senderRoutes from "./routes/sender.routes.js";
import campaignRoutes from "./routes/campaign.routes.js";
import slackRoutes from "./routes/slack.routes.js";

const app = express();

// Security
app.disable("x-powered-by");
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
    ],
  }),
);

// HTTP request logging
app.use(
  pinoHttp({
    logger,
    autoLogging: {
      ignore: (req: import("node:http").IncomingMessage) =>
        req.url === "/health",
    },
  }),
);

// Request processing
app.use(compression());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.use(cookieParser());

// API rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

app.use(env.API_PREFIX, apiLimiter);

// Health check
app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "ReachInbox API",
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
});

// API welcome endpoint
app.get(env.API_PREFIX, (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to ReachInbox API",
    version: "1.0.0",
  });
});

// Authentication routes
app.use(`${env.API_PREFIX}/auth`, authRoutes);

// Sender management routes
app.use(`${env.API_PREFIX}/senders`, senderRoutes);

// Campaign management routes
app.use(`${env.API_PREFIX}/campaigns`, campaignRoutes);

// Email search routes
app.use(`${env.API_PREFIX}/emails`, emailSearchRoutes);

// Slack OAuth and connection management routes
app.use(`${env.API_PREFIX}/slack`, slackRoutes);

// Bull Board queue monitoring dashboard
// Requires an authenticated Google session.
app.use(
  "/admin/queues",
  requireAuth,
  serverAdapter.getRouter(),
);

// 404 handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export default app;
