/** Historical setting key. Existing artwork is left intact; delete the
 * associated setting only when its building is deliberately deleted. */
export function worldRoomExitKey(worldId: string, buildingId: string) {
  return `world_room_exit:${worldId}:${buildingId}`;
}
