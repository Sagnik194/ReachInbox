
import { Router } from "express";

import {
  googleLogin,
  googleCallback,
  getCurrentUser,
  logout,
  connectGoogleMail,
  googleMailCallback,
} from "../controllers/auth.controller.js";

import { requireAuth } from "../middlewares/auth.middleware.js";

const router = Router();

router.get("/google", googleLogin);
router.get("/google/callback", googleCallback);
router.get("/google/gmail/connect", requireAuth, connectGoogleMail);
router.get("/google/gmail/callback", requireAuth, googleMailCallback);

router.get("/me", requireAuth, getCurrentUser);
router.post("/logout", requireAuth, logout);

export default router;
