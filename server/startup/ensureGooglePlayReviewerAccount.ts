import bcrypt from "bcryptjs";
import { storage } from "../storage";
import { createRegisteredUser } from "../registration";

const username = "ParaPetsReviewer";
const email = "google-play-reviewer@parapets.invalid";

/** Opt-in, create-only provisioning. Never changes an existing account or the login/registration rules. */
export async function ensureGooglePlayReviewerAccount(): Promise<"disabled" | "created" | "ready"> {
  const password = process.env.GOOGLE_PLAY_REVIEWER_PASSWORD;
  if (!password) return "disabled";
  if (password.length < 16 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Reviewer password must contain at least 16 characters and at most 72 UTF-8 bytes");
  }
  const [byName, byEmail] = await Promise.all([
    storage.getUserByUsernameCaseInsensitive(username),
    storage.getUserByEmail(email),
  ]);
  if (byName || byEmail) {
    if (!byName || !byEmail || byName.id !== byEmail.id ||
        byName.isAdmin || byName.isModerator || byName.isBot || byName.isBanned ||
        !byName.emailVerified || !await bcrypt.compare(password, byName.password)) {
      throw new Error("Reviewer identity already exists; refusing to modify it");
    }
    return "ready";
  }
  const account = {
    ...createRegisteredUser({ username, email, password: await bcrypt.hash(password, 10), profileImage: null, timeZone: null }),
    isBot: false,
    emailVerified: true,
    emailVerificationToken: null,
    emailVerificationExpires: null,
  };
  // createUser serializes case-insensitive identifiers and refuses collisions.
  await storage.createUser(account);
  return "created";
}
