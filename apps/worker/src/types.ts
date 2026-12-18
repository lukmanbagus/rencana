import type { WorkspaceRole } from '@rencana/shared';

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS?: Fetcher;
  SESSION_SECRET?: string;
  ENCRYPTION_KEY?: string;
  APP_NAME?: string;
  DEFAULT_LOCALE?: string;
  MAX_UPLOAD_MB?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarKey: string | null;
  locale: string;
  timezone: string;
  isInstanceAdmin: boolean;
  isAgent: boolean;
}

export interface AppVariables {
  user: AuthUser | null;
  authMethod: 'session' | 'api_key' | null;
  apiKeyWorkspaceId: string | null;
  apiKeyAgentId: string | null;
  workspaceRole?: WorkspaceRole;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
