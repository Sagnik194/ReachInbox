
import { OAuth2Client } from "google-auth-library";
import { env } from "./env.js";

export const googleOAuthClient = new OAuth2Client({
  clientId: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,
  redirectUri: env.GOOGLE_CALLBACK_URL,
});

export const googleMailOAuthClient = new OAuth2Client({
  clientId: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,
  redirectUri: env.GOOGLE_CALLBACK_URL.replace(
    /\/callback$/,
    "/gmail/callback",
  ),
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

export function generateGoogleMailAuthUrl(state: string): string {
  return googleMailOAuthClient.generateAuthUrl({
    access_type: "offline",
    scope: [
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/gmail.send",
    ],
    state,
    prompt: "consent select_account",
    include_granted_scopes: true,
  });
}
