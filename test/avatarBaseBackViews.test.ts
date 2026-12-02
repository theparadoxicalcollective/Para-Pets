import assert from "node:assert/strict";
import test from "node:test";
import {
  SIMPLE_AVATAR_BODY_ORDER,
  canvasAlignedAvatarBodyTransform,
  completePlayerCharacterParts,
  mergeCompatiblePlayerCharacterBackParts,
  playerCharacterBodyWriteSchema,
  playerCharacterPartSchema,
  playerCharacterPartsForFacing,
  resolvePlayerCharacterParts,
  supportsPlayerCharacterBack,
  type PlayerCharacterPart,
} from "../shared/playerCharacter";
import { registerPlayerCharacterRoutes, type PlayerCharacterRouteDependencies } from "../server/routes/playerCharacter.routes";
import type { Express, RequestHandler } from "express";

const png = "data:image/png;base64,aGVsbG8=";
const media = (name: string) => "/api/media/" + name.replaceAll("_", "-");
const full = (kind = "Fem"): PlayerCharacterPart[] => SIMPLE_AVATAR_BODY_ORDER
  .filter(type => kind !== "Masc" || type !== "top")
  .map(partType => ({
    partType, imageUrl: media(partType), ...canvasAlignedAvatarBodyTransform(partType),
  }));
const backTorso: PlayerCharacterPart = {
  partType: "top", imageUrl: null, backImageUrl: media("back-top"),
  ...canvasAlignedAvatarBodyTransform("top"),
};

test("only the requested base anatomy supports optional back uploads", () => {
  assert.deepEqual(SIMPLE_AVATAR_BODY_ORDER.filter(type => supportsPlayerCharacterBack("Fem", type)),
    ["head", "left_arm", "right_arm", "left_foot", "right_foot"]);
  assert.deepEqual(SIMPLE_AVATAR_BODY_ORDER.filter(type => supportsPlayerCharacterBack("Masc", type)),
    ["head", "top", "left_arm", "right_arm", "left_foot", "right_foot"]);
  assert.equal(supportsPlayerCharacterBack("Custom", "head"), false);
});

test("back edits have the same processed-media and combined upload constraints as front edits", () => {
  const valid = (parts: unknown[]) => playerCharacterBodyWriteSchema.safeParse({ expectedRevision: 1, parts }).success;
  assert.equal(valid([{ partType: "head", imageData: png, backImageData: png }]), true);
  assert.equal(valid([{ partType: "top", backImageData: png }]), true);
  assert.equal(valid([{ partType: "top", removeBackImage: true }]), true);
  for (const part of [
    { partType: "head" },
    { partType: "head", backImageData: png, removeBackImage: true },
    { partType: "head", backImageData: "https://outside.invalid/image.png" },
    { partType: "left_leg", backImageData: png },
    { partType: "right_leg", removeBackImage: true },
  ]) assert.equal(valid([part]), false);
  const huge = "data:image/png;base64," + "A".repeat(7_000_000);
  assert.equal(valid(SIMPLE_AVATAR_BODY_ORDER.filter(type => supportsPlayerCharacterBack("Masc", type))
    .map(partType => ({ partType, imageData: huge, backImageData: huge }))), false);
  assert.equal(playerCharacterPartSchema.safeParse(backTorso).success, true);
  assert.equal(playerCharacterPartSchema.safeParse({ ...backTorso, backImageUrl: undefined }).success, false);
  assert.equal(playerCharacterPartSchema.safeParse({ ...backTorso, backImageUrl: "https://outside.invalid" }).success, false);
});

test("front and back use the same anchors, with front fallback and a rear-only optional Masc torso", () => {
  const original = full("Masc");
  const withBack = [...original.map(part => part.partType === "head"
    ? { ...part, backImageUrl: media("back-head") } : part), backTorso];
  const before = JSON.stringify(withBack);
  assert.equal(completePlayerCharacterParts(withBack, "Masc"), true);
  assert.equal(completePlayerCharacterParts(withBack, "Fem"), false);
  const front = playerCharacterPartsForFacing(withBack, false);
  assert.deepEqual(front.map(({ backImageUrl: _back, ...part }) => part), original);
  const back = playerCharacterPartsForFacing(withBack, true);
  assert.deepEqual(back.find(part => part.partType === "top"), { ...backTorso, imageUrl: backTorso.backImageUrl });
  assert.equal(back.find(part => part.partType === "head")?.imageUrl, media("back-head"));
  assert.deepEqual(back.find(part => part.partType === "left_leg"), original.find(part => part.partType === "left_leg"));
  assert.equal(JSON.stringify(withBack), before);
  assert.equal(completePlayerCharacterParts(withBack.map(part => part.partType === "head"
    ? { ...part, imageUrl: null } : part), "Masc"), false, "back head cannot satisfy the required front slot");
});

test("existing players of matching front bodies receive rear updates and removals without rewriting snapshots", () => {
  const snapshot = full("Masc");
  const latest = [...snapshot.map(part => part.partType === "head"
    ? { ...part, backImageUrl: media("back-head") } : part), backTorso];
  const merged = mergeCompatiblePlayerCharacterBackParts(snapshot, latest, "Masc");
  assert.deepEqual(merged, resolvePlayerCharacterParts(latest));
  assert.deepEqual(mergeCompatiblePlayerCharacterBackParts(merged, snapshot, "Masc"), resolvePlayerCharacterParts(snapshot));
  const alteredFront = latest.map(part => part.partType === "head" ? { ...part, imageUrl: media("new-front") } : part);
  assert.deepEqual(mergeCompatiblePlayerCharacterBackParts(snapshot, alteredFront, "Masc"), resolvePlayerCharacterParts(snapshot));
  const alteredTransform = latest.map(part => part.partType === "head" ? { ...part, xPct: 51 } : part);
  assert.deepEqual(mergeCompatiblePlayerCharacterBackParts(snapshot, alteredTransform, "Masc"), resolvePlayerCharacterParts(snapshot));
  assert.equal(snapshot.some(part => part.backImageUrl), false);
});

test("admin body route saves and removes rear artwork without replacing front art or fit version", async () => {
  const publishedAt = new Date("2026-11-10T00:00:00.000Z");
  let current = {
    id: "masc", name: "Masc", revision: 1, draftParts: full("Masc"),
    publishedParts: full("Masc"), publishedAt, updatedAt: publishedAt,
  };
  let processed = 0, updates = 0;
  const handlers = new Map<string, RequestHandler>();
  const app = {
    get() {}, post() {}, patch() {}, delete() {},
    put(path: string, _auth: RequestHandler, handler: RequestHandler) { handlers.set(path, handler); },
  } as unknown as Express;
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [current] }) }) }),
    update: () => ({ set: (values: Partial<typeof current>) => ({ where: () => ({
      returning: async () => { updates++; current = { ...current, ...values }; return [current]; },
    }) }) }),
  } as unknown as PlayerCharacterRouteDependencies["db"];
  const auth: RequestHandler = (_req, _res, next) => next();
  registerPlayerCharacterRoutes(app, {
    db, isAdmin: auth, isAuthenticated: auth,
    processImage: async () => media("back-" + ++processed),
  });
  const save = async (parts: unknown[], expectedRevision = current.revision) => {
    let status = 200;
    const response = { status(code: number) { status = code; return this; }, json() { return this; } };
    await handlers.get("/api/admin/player-character/bases/:id/body")!(
      { params: { id: current.id }, body: { expectedRevision, parts } } as never, response as never, () => {});
    return status;
  };
  const original = current.draftParts.map(part => ({ ...part }));
  assert.equal(await save([{ partType: "top", backImageData: png }, { partType: "head", backImageData: png }]), 200);
  assert.equal(processed, 2);
  assert.equal(updates, 1);
  assert.equal(current.revision, 2);
  assert.equal(current.publishedAt, publishedAt);
  assert.equal(current.draftParts.find(part => part.partType === "top")?.imageUrl, null);
  assert.equal(current.publishedParts.find(part => part.partType === "head")?.backImageUrl, media("back-2"));
  assert.deepEqual(playerCharacterPartsForFacing(current.publishedParts, false)
    .map(({ backImageUrl: _back, ...part }) => part), resolvePlayerCharacterParts(original));
  assert.equal(await save([{ partType: "head", backImageData: png }], 1), 409);
  assert.equal(processed, 2);
  assert.equal(await save([{ partType: "top", removeBackImage: true }]), 200);
  assert.equal(current.publishedParts.some(part => part.partType === "top"), false);
  assert.equal(await save([{ partType: "head", imageData: png }]), 200);
  assert.equal(current.draftParts.find(part => part.partType === "head")?.backImageUrl, media("back-2"));
  current = { ...current, name: "Fem" };
  assert.equal(await save([{ partType: "top", backImageData: png }]), 400);
  assert.equal(await save([{ partType: "left_leg", backImageData: png }]), 400);
  assert.equal(processed, 3);
});
