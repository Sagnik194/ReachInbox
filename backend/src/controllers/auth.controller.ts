
import type { Request, Response, NextFunction } from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";

import { env } from "../config/env.js";
import {
  generateGoogleAuthUrl,
  generateGoogleMailAuthUrl,
} from "../config/google-oauth.js";
import {
  authenticateGoogleCode,
  revokeSession,
} from "../services/auth.service.js";
import { connectGoogleMailAccount } from "../services/google-mail.service.js";
import { AppError } from "../utils/app-error.js";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";

const SESSION_COOKIE = "reachinbox_session";
const OAUTH_STATE_COOKIE = "reachinbox_oauth_state";
const GOOGLE_MAIL_STATE_COOKIE = "reachinbox_gmail_oauth_state";

const isProduction = env.NODE_ENV === "production";

const cookieBaseOptions = {
  httpOnly: true,
  secure: isProduction,
  // The frontend and API use separate Render hostnames, so production API
  // requests are cross-site and require SameSite=None. Secure is enabled in
  // production above; local development can continue using Lax cookies.
  sameSite: isProduction ? ("none" as const) : ("lax" as const),
  path: "/",
};

export function googleLogin(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  try {
    const state = randomBytes(32).toString("base64url");

    res.cookie(OAUTH_STATE_COOKIE, state, {
      ...cookieBaseOptions,
      maxAge: 10 * 60 * 1000,
    });

    res.redirect(generateGoogleAuthUrl(state));
  } catch (error) {
    next(error);
  }
}

export function connectGoogleMail(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  try {
    if (!req.user?.id) {
      throw new AppError("Authentication required", 401);
    }

    const state = randomBytes(32).toString("base64url");
    res.cookie(GOOGLE_MAIL_STATE_COOKIE, state, {
      ...cookieBaseOptions,
      maxAge: 10 * 60 * 1000,
    });
    res.redirect(generateGoogleMailAuthUrl(state));
  } catch (error) {
    next(error);
  }
}

export async function googleMailCallback(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { code, state, error } = req.query;
    const storedState = req.cookies?.[GOOGLE_MAIL_STATE_COOKIE];
    res.clearCookie(GOOGLE_MAIL_STATE_COOKIE, cookieBaseOptions);

    if (error) {
      throw new AppError("Gmail connection was cancelled", 401);
    }

    if (
      !req.user?.id ||
      typeof code !== "string" ||
      typeof state !== "string" ||
      typeof storedState !== "string" ||
      storedState.length !== state.length ||
      !timingSafeEqual(Buffer.from(storedState), Buffer.from(state))
    ) {
      throw new AppError("Invalid Gmail authorization callback", 403);
    }

    await connectGoogleMailAccount(req.user.id, code);
    res.redirect(`${env.FRONTEND_URL}/dashboard/settings?gmail=connected`);
  } catch (callbackError) {
    next(callbackError);
  }
}

export async function googleCallback(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { code, state, error } = req.query;

    if (error) {
      throw new AppError("Google authentication was cancelled", 401);
    }

    if (
      typeof code !== "string" ||
      typeof state !== "string"
    ) {
      throw new AppError("Invalid Google OAuth callback", 400);
    }

    const storedState = req.cookies?.[OAUTH_STATE_COOKIE];

    if (
      typeof storedState !== "string" ||
      storedState.length !== state.length ||
      !timingSafeEqual(
        Buffer.from(storedState),
        Buffer.from(state),
      )
    ) {
      throw new AppError("Invalid OAuth state", 403);
    }

    res.clearCookie(OAUTH_STATE_COOKIE, cookieBaseOptions);

    const { session } = await authenticateGoogleCode(code);

    res.cookie(SESSION_COOKIE, session.rawToken, {
      ...cookieBaseOptions,
      maxAge: session.expiresAt.getTime() - Date.now(),
    });

    res.redirect(`${env.FRONTEND_URL}/dashboard`);
  } catch (error) {
    res.clearCookie(OAUTH_STATE_COOKIE, cookieBaseOptions);
    next(error);
  }
}

export async function logout(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const sessionToken = req.cookies?.[SESSION_COOKIE];

    if (typeof sessionToken === "string") {
      await revokeSession(sessionToken);
    }

    res.clearCookie(SESSION_COOKIE, cookieBaseOptions);

    res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    next(error);
  }
}

export function getCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  try {
    const user = (req as Request & {
      user?: {
        id: string;
        name: string;
        email: string;
        avatarUrl: string | null;
        emailVerified: boolean;
      };
    }).user;

    if (!user) {
      throw new AppError("Authentication required", 401);
    }

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}
