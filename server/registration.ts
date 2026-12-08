import type { InsertUser } from "@shared/schema";

type RegisteredUser = InsertUser & {
  isAdmin: false;
  isModerator: false;
  coins: 0;
  essence: 1000;
};

/** The fixed, least-privilege fields used for every self-service registration. */
export function createRegisteredUser(input: Pick<InsertUser, "username" | "email" | "password" | "profileImage" | "timeZone">): RegisteredUser {
  return {
    // The runtime object may contain more properties than its TypeScript
    // type. Never forward client-supplied columns to the database.
    username: input.username,
    email: input.email,
    password: input.password,
    profileImage: input.profileImage,
    timeZone: input.timeZone,
    isAdmin: false,
    isModerator: false,
    coins: 0,
    essence: 1000,
  };
}
