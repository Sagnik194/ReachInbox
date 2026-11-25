import { Router } from "express";

import { requireAuth } from "../middlewares/auth.middleware.js";
import { searchEmailsController } from "../controllers/email-search.controller.js";
import {
  getScheduledEmailsController,
  getSentEmailsController,
} from "../controllers/email-list.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/scheduled", getScheduledEmailsController);
router.get("/sent", getSentEmailsController);
router.get("/search", searchEmailsController);

export default router;