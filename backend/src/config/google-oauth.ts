
import { OAuth2Client } from "google-auth-library";
import { env } from "./env.js";

export const googleOAuthClient = new OAuth2Client({
  clientId: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,
  redirectUri: env.GOOGLE_CALLBACK_URL,
});

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
] as const;

export function generateGoogleAuthUrl(state: string): string {
  return googleOAuthClient.generateAuthUrl({
    access_type: "online",
    scope: [...GOOGLE_SCOPES],
    state,
    prompt: "select_account",
    include_granted_scopes: true,
  });
}
