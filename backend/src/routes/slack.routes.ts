
import { Router } from "express";

import {
  connectSlack,
  slackCallback,
  getSlackStatus,
  disconnectSlack,
  getSlackChannels,
  updateSlackChannel,
  sendSlackTest,
} from "../controllers/slack.controller.js";

import { requireAuth } from "../middlewares/auth.middleware.js";

const router = Router();

// OAuth
router.get("/connect", requireAuth, connectSlack);
router.get("/callback", slackCallback);

// Connection management
router.get("/status", requireAuth, getSlackStatus);
router.delete("/disconnect", requireAuth, disconnectSlack);

// Notification channel management
router.get("/channels", requireAuth, getSlackChannels);
router.patch("/channel", requireAuth, updateSlackChannel);

// Test notification
router.post("/test", requireAuth, sendSlackTest);

export default router;
