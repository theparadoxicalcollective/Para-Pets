import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { users, type InsertUser, type User } from "@shared/schema";
import { db } from "../db";
import { storage } from "../storage";
import { getQaTesterIdentities, isDedicatedQaTester, type QaTesterIdentity } from "../qaTester";

export type QaModeratorAccountStatus =
  | { enabled: false }
  | {
      enabled: true;
      accounts: Array<{
        slot: number;
        created: boolean;
        username: string;
        userId: string;
        error?: string;
      }>;
    };

type QaCreation = InsertUser & Pick<User,
  "isAdmin" | "isModerator" | "isBot" | "emailVerified" |
  "emailVerificationToken" | "emailVerificationExpires">;

type QaProvisioningDependencies = {
  getUserByUsernameCaseInsensitive: typeof storage.getUserByUsernameCaseInsensitive;
  getUserByEmail: typeof storage.getUserByEmail;
  createUser: (input: QaCreation) => Promise<User>;
  rotatePassword: (user: User, passwordHash: string) => Promise<{ id: string; username: string } | undefined>;
};

const dependencies: QaProvisioningDependencies = {
  getUserByUsernameCaseInsensitive: username => storage.getUserByUsernameCaseInsensitive(username),
  getUserByEmail: email => storage.getUserByEmail(email),
  createUser: input => storage.createUser(input),
  async rotatePassword(user, passwordHash) {
    // Recheck identity and role at the write boundary, not just in the
    // earlier lookup. A concurrent role/identity change must never be undone
    // by provisioning or leave a non-QA account with the configured password.
    const [updated] = await db.update(users).set({ password: passwordHash })
      .where(and(
        eq(users.id, user.id),
        eq(users.username, user.username),
        eq(users.email, user.email),
        eq(users.password, user.password),
        eq(users.isAdmin, false),
        eq(users.isModerator, true),
        eq(users.isBot, false),
        eq(users.emailVerified, true),
      ))
      .returning({ id: users.id, username: users.username });
    return updated;
  },
};

export async function provisionOneQaAccount(identity: QaTesterIdentity, deps = dependencies) {
  const { slot, username, email, password } = identity;
  const [byName, byEmail] = await Promise.all([
    deps.getUserByUsernameCaseInsensitive(username),
    deps.getUserByEmail(email),
  ]);

  if ((byName && byEmail && byName.id !== byEmail.id) || (byName && !byEmail) || (!byName && byEmail)) {
    throw new Error("QA username/email collides with an existing account; refusing to repurpose it");
  }

  const user = byName ?? byEmail;
  if (!user) {
    // Use the existing account-creation transaction, which serializes
    // case-insensitive identifiers. Create ALL QA flags in the same insert,
    // so a failed startup cannot leave an ordinary player awaiting promotion.
    const created = await deps.createUser({
      username,
      email,
      password: await bcrypt.hash(password, 10),
      profileImage: null,
      isAdmin: false,
      isModerator: true,
      isBot: false,
      emailVerified: true,
      emailVerificationToken: null,
      emailVerificationExpires: null,
      coins: 0,
    });
    return { slot, created: true, username: created.username, userId: created.id };
  }

  // Matching a configured username/email does not prove that a row was
  // created by the QA provisioner. A player may already own that identity
  // and have active sessions. Never elevate, demote or replace credentials
  // on an ordinary account, administrator, bot or revoked QA account.
  if (!isDedicatedQaTester(user)) {
    throw new Error("QA identity belongs to an account without the dedicated QA role; refusing to repurpose it");
  }

  const passwordMatches = await bcrypt.compare(password, user.password);
  if (passwordMatches) return { slot, created: false, username: user.username, userId: user.id };

  const nextPassword = await bcrypt.hash(password, 10);
  const updated = await deps.rotatePassword(user, nextPassword);
  if (!updated) throw new Error("QA account changed during provisioning; refusing to overwrite it");
  return { slot, created: false, username: updated.username, userId: updated.id };
}

/**
 * Provision five dedicated player-facing QA accounts without weakening normal
 * registration or email verification. Existing QA accounts remain compatible
 * with password rotation; a collision with any ordinary account fails closed.
 */
export async function ensureQaModeratorAccount(): Promise<QaModeratorAccountStatus> {
  const identities = getQaTesterIdentities();
  if (!identities.length) return { enabled: false };

  const accounts: Extract<QaModeratorAccountStatus, { enabled: true }>["accounts"] = [];

  // Provision independently so one accidental name/email collision cannot stop
  // the other reserved QA players from becoming available.
  for (const identity of identities) {
    try {
      accounts.push(await provisionOneQaAccount(identity));
    } catch (error) {
      accounts.push({
        slot: identity.slot,
        created: false,
        username: identity.username,
        userId: "",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { enabled: true, accounts };
}
