import assert from "node:assert/strict";
import test from "node:test";
import { createRegisteredUser } from "../server/registration";

test("new registrations never receive administrator or moderator privileges", () => {
  const user = createRegisteredUser({
    username: "new_player",
    email: "player@example.com",
    password: "hashed-password",
    profileImage: null,
  });

  assert.equal(user.isAdmin, false);
  assert.equal(user.isModerator, false);
});

test("the registration factory ignores extra runtime fields, not only extra role flags", () => {
  const user = createRegisteredUser({
    username: "new_player", email: "player@example.com", password: "hashed-password",
    profileImage: null, isAdmin: true, isModerator: true, emailVerified: true,
    isBot: true, coins: 999999, essence: 999999, id: "chosen-id",
    passwordResetToken: "injected", pendingEmail: "other@example.com",
  } as any);
  assert.equal(user.isAdmin, false);
  assert.equal(user.isModerator, false);
  assert.equal(user.coins, 0);
  assert.equal(user.essence, 1000);
  for (const key of ["id", "emailVerified", "isBot", "passwordResetToken", "pendingEmail"]) {
    assert.equal(Object.hasOwn(user, key), false, key);
  }
});
