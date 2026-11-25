
import apiClient from "./client";
import type { AuthUser } from "../types/auth";

interface CurrentUserResponse {
  success: boolean;
  data: {
    user: AuthUser;
  };
}

interface LogoutResponse {
  success: boolean;
  message: string;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const response = await apiClient.get<CurrentUserResponse>(
    "/auth/me",
  );

  return response.data.data.user;
}

export async function logoutUser(): Promise<void> {
  await apiClient.post<LogoutResponse>("/auth/logout");
}

export function startGoogleLogin(): void {
  const baseUrl = import.meta.env.VITE_API_BASE_URL;

  window.location.assign(`${baseUrl}/auth/google`);
}
