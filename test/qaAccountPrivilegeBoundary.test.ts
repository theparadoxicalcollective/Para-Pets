import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import type { User } from "../shared/schema";
import { getQaTesterIdentity } from "../server/qaTester";
import { provisionOneQaAccount } from "../server/startup/ensureQaModeratorAccount";

test("QA provisioning never appropriates another account and creates or rotates only dedicated QA accounts", async () => {
  const original = { ...process.env };
  try {
    process.env.QA_MOD_ACCOUNT_ENABLED = "true";
    process.env.QA_MOD_USERNAME = "qa_test_fixture";
    process.env.QA_MOD_EMAIL = "qa-fixture@example.com";
    process.env.QA_MOD_PASSWORD = "test-password-not-a-real-secret";
    const identity = getQaTesterIdentity()!;
    assert.ok(identity);
    const existing = {
      id: "existing-user", username: identity.username, email: identity.email,
      password: await bcrypt.hash(identity.password, 4),
      isAdmin: false, isModerator: true, isBot: false, emailVerified: true,
    } as User;

    const harness = (user?: User, byEmail = user) => {
      const calls = { created: [] as any[], rotated: [] as any[] };
      const deps = {
        getUserByUsernameCaseInsensitive: async () => user,
        getUserByEmail: async () => byEmail,
        createUser: async (input: any) => {
          calls.created.push(input);
          return { id: "new-qa", ...input } as User;
        },
        rotatePassword: async (row: User, passwordHash: string) => {
          calls.rotated.push({ row, passwordHash });
          return { id: row.id, username: row.username };
        },
      };
      return { deps, calls };
    };

    // Exact name AND email are insufficient. Most importantly, an ordinary
    // player with an existing session must never be elevated on restart.
    for (const changes of [
      { isModerator: false },
      { isModerator: false, emailVerified: false },
      { isAdmin: true },
      { isBot: true },
      { emailVerified: false },
    ]) {
      const { deps, calls } = harness({ ...existing, ...changes });
      await assert.rejects(provisionOneQaAccount(identity, deps), /refusing to repurpose/);
      assert.deepEqual(calls, { created: [], rotated: [] });
    }
    const split = harness(existing, { ...existing, id: "other-user" });
    await assert.rejects(provisionOneQaAccount(identity, split.deps), /collides/);
    assert.deepEqual(split.calls, { created: [], rotated: [] });

    // First creation is atomic: no intermediate unprivileged user exists.
    const fresh = harness();
    assert.equal((await provisionOneQaAccount(identity, fresh.deps)).created, true);
    assert.equal(fresh.calls.created.length, 1);
    const input = fresh.calls.created[0];
    assert.equal(input.isAdmin, false);
    assert.equal(input.isModerator, true);
    assert.equal(input.isBot, false);
    assert.equal(input.emailVerified, true);
    assert.equal(input.emailVerificationToken, null);
    assert.equal(input.emailVerificationExpires, null);
    assert.equal(input.coins, 0);
    assert.equal(await bcrypt.compare(identity.password, input.password), true);
    assert.equal(fresh.calls.rotated.length, 0);

    // The original five working QA accounts keep their identity, data and role.
    const unchanged = harness(existing);
    const ready = await provisionOneQaAccount(identity, unchanged.deps);
    assert.equal(ready.created, false);
    assert.equal(ready.userId, existing.id);
    assert.deepEqual(unchanged.calls, { created: [], rotated: [] });

    const oldPassword = { ...existing, password: await bcrypt.hash("previous-test-password", 4) };
    const rotation = harness(oldPassword);
    assert.equal((await provisionOneQaAccount(identity, rotation.deps)).userId, existing.id);
    assert.equal(rotation.calls.created.length, 0);
    assert.equal(rotation.calls.rotated.length, 1);
    assert.equal(await bcrypt.compare(identity.password, rotation.calls.rotated[0].passwordHash), true);

    const changed = harness(oldPassword);
    await assert.rejects(provisionOneQaAccount(identity, {
      ...changed.deps, rotatePassword: async () => undefined,
    }), /changed during provisioning/);
  } finally {
    process.env = original;
  }
});
