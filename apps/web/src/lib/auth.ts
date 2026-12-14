import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppError, ErrorCode, type Principal, type Role, unauthorizedError } from "@invoice/domain";
import { defaultDatabasePath, getDatabase, uuidFromExternalId } from "@invoice/infra";
import { betterAuth } from "better-auth";
import Database from "better-sqlite3";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { ac, roles } from "@/lib/permissions";

const AUTH_SCHEMA = `
CREATE TABLE IF NOT EXISTS user (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  emailVerified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_email ON user(email);

CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY,
  expiresAt TEXT NOT NULL,
  token TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  ipAddress TEXT,
  userAgent TEXT,
  userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  activeOrganizationId TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_session_token ON session(token);
CREATE INDEX IF NOT EXISTS idx_session_user ON session(userId);

CREATE TABLE IF NOT EXISTS account (
  id TEXT PRIMARY KEY,
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  accessToken TEXT,
  refreshToken TEXT,
  idToken TEXT,
  accessTokenExpiresAt TEXT,
  refreshTokenExpiresAt TEXT,
  scope TEXT,
  password TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_user ON account(userId);

CREATE TABLE IF NOT EXISTS verification (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expiresAt TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verification_identifier ON verification(identifier);

CREATE TABLE IF NOT EXISTS organization (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  logo TEXT,
  createdAt TEXT NOT NULL,
  metadata TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_organization_slug ON organization(slug);

CREATE TABLE IF NOT EXISTS member (
  id TEXT PRIMARY KEY,
  organizationId TEXT NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_member_organization ON member(organizationId);
CREATE INDEX IF NOT EXISTS idx_member_user ON member(userId);

CREATE TABLE IF NOT EXISTS invitation (
  id TEXT PRIMARY KEY,
  organizationId TEXT NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  expiresAt TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  inviterId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_invitation_organization ON invitation(organizationId);
CREATE INDEX IF NOT EXISTS idx_invitation_email ON invitation(email);
`;

const isBuildPhase = process.env.NEXT_PHASE?.startsWith("phase-production") ?? false;
const databasePath = isBuildPhase ? ":memory:" : defaultDatabasePath();
if (!isBuildPhase) getDatabase(databasePath);
mkdirSync(dirname(databasePath), { recursive: true });
const authDatabase = new Database(databasePath);
authDatabase.pragma("journal_mode = WAL");
authDatabase.pragma("busy_timeout = 5000");
authDatabase.exec(AUTH_SCHEMA);

const sessionColumns = authDatabase.prepare("PRAGMA table_info(session)").all() as Array<{
  name: string;
}>;
if (!sessionColumns.some((column) => column.name === "activeOrganizationId")) {
  authDatabase.exec("ALTER TABLE session ADD COLUMN activeOrganizationId TEXT");
}

export const auth = betterAuth({
  appName: "Agentic Invoice",
  secret: process.env.BETTER_AUTH_SECRET ?? "local-development-secret-change-me-0123456789",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  database: authDatabase,
  emailAndPassword: {
    enabled: true,
  },
  plugins: [
    organization({
      ac,
      roles,
      creatorRole: "admin",
    }),
    nextCookies(),
  ],
});

export async function betterPrincipal(): Promise<Principal> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session?.user?.id) {
    throw unauthorizedError("error.unauthorized");
  }

  const organizationId = session.session.activeOrganizationId ?? null;
  const memberRoles: string[] = [];

  if (organizationId) {
    try {
      const member = await auth.api.getActiveMember({ headers: requestHeaders });
      if (member?.role) {
        memberRoles.push(...(Array.isArray(member.role) ? member.role : [member.role]));
      }
    } catch {
      memberRoles.length = 0;
    }
  }

  const roles = new Set<Role>(["viewer"]);
  if (memberRoles.includes("owner") || memberRoles.includes("admin")) {
    roles.add("reviewer");
    roles.add("admin");
  } else if (memberRoles.some((role) => ["reviewer", "billing_manager"].includes(role))) {
    roles.add("reviewer");
  }

  return {
    tenantId: uuidFromExternalId("org", organizationId ?? `user:${session.user.id}`),
    userId: uuidFromExternalId("user", session.user.id),
    roles: [...roles],
  };
}

export async function pagePrincipal(): Promise<Principal> {
  try {
    return await betterPrincipal();
  } catch (error) {
    if (error instanceof AppError && error.code === ErrorCode.UNAUTHORIZED) {
      redirect("/sign-in");
    }
    throw error;
  }
}
