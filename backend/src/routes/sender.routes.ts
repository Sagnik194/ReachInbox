
import { Router } from "express";

import { requireAuth } from "../middlewares/auth.middleware.js";

import {
  createSenderController,
  listSendersController,
  getSenderController,
  updateSenderController,
  disconnectSenderController,
} from "../controllers/sender.controller.js";

const router = Router();

// All sender endpoints require authentication.
router.use(requireAuth);

router.post("/", createSenderController);
router.get("/", listSendersController);
router.get("/:id", getSenderController);
router.patch("/:id", updateSenderController);
router.delete("/:id", disconnectSenderController);

export default router;
