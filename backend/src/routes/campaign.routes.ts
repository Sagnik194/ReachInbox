
import { Router } from "express";

import { requireAuth } from "../middlewares/auth.middleware.js";
import { uploadRecipientFile } from "../middlewares/upload.middleware.js";

import {
  createCampaignController,
  previewRecipientsController,
} from "../controllers/campaign.controller.js";

const router = Router();

// All campaign endpoints require authentication.
router.use(requireAuth);

// Upload and preview recipient CSV/TXT files.
router.post(
  "/preview-recipients",
  uploadRecipientFile,
  previewRecipientsController,
);

// Create and schedule a campaign.
router.post(
  "/",
  createCampaignController,
);

export default router;
