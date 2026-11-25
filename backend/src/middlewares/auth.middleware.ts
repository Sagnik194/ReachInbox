
import type { Request, Response, NextFunction } from "express";

import { getAuthenticatedUser } from "../services/auth.service.js";
import { AppError } from "../utils/app-error.js";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    emailVerified: boolean;
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = req.cookies?.reachinbox_session;

    if (typeof token !== "string" || !token) {
      throw new AppError("Authentication required", 401);
    }

    const user = await getAuthenticatedUser(token);

    if (!user) {
      throw new AppError("Session expired or invalid", 401);
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}
