
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  emailVerified: boolean;
}

export interface AuthResponse {
  success: boolean;
  data: {
    user: AuthUser;
  };
}
