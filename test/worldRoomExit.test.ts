import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { worldRoomExitKey } from "../shared/worlds/worldRoomExit";

test("historical exit settings remain isolated and are removed only with their own building", () => {
  assert.equal(worldRoomExitKey("swamp", "room"), "world_room_exit:swamp:room");
  assert.notEqual(worldRoomExitKey("swamp", "room"), worldRoomExitKey("haunted_woods", "room"));
  const routes = readFileSync("server/routes/worldSceneContent.routes.ts", "utf8");
  assert.match(routes, /delete\(gameSettings\).where\(eq\(gameSettings.key, worldRoomExitKey\(worldId, id\)\)\)/);
  assert.doesNotMatch(routes, /buildings\/:buildingId\/exit|loadWorldSceneExits/);
});
