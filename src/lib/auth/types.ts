export type AuthProviderName = "supabase" | "local";

export type AuthUser = {
  id: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
  phone: string | null;
  locale: string;
  timezone: string;
};

export type AuthFailure = {
  ok: false;
  code?: string;
  message: string;
  fieldErrors?: Record<string, string>;
};

export type AuthSuccess<T extends object = object> = {
  ok: true;
  message: string;
} & T;

export type AuthResult<T extends object = object> = AuthSuccess<T> | AuthFailure;

export type SessionInfo = {
  id: string;
  userAgent: string | null;
  ip: string | null;
  lastUsedAt: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
};

export interface AuthAdapter {
  readonly provider: AuthProviderName;

  signUp(input: { fullName: string; email: string; password: string }): Promise<AuthResult<{ email: string }>>;
  signIn(input: { email: string; password: string }): Promise<AuthResult<{ user: AuthUser }>>;
  signOut(): Promise<void>;
  getCurrentUser(): Promise<AuthUser | null>;

  requestPasswordReset(email: string): Promise<AuthResult>;
  resetPassword(input: { password: string; token?: string }): Promise<AuthResult>;
  isPasswordResetTokenValid(token: string): Promise<boolean>;

  verifyEmail(token: string): Promise<AuthResult<{ email: string }>>;
  resendVerification(email: string): Promise<AuthResult>;

  changePassword(input: { currentPassword?: string; newPassword: string }): Promise<AuthResult>;
  listSessions(): Promise<SessionInfo[]>;
  revokeOtherSessions(): Promise<AuthResult>;
}
