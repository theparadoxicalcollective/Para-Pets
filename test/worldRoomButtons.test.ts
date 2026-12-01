import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {parseRoomButtons,positionRoomButton,resizeRoomButton,roomButtonKey,ROOM_BUTTON_LIMIT} from "../shared/worlds/worldRoomButtons";
const button={id:randomUUID(),label:"Exchange",x:.1,y:.2,width:.2,height:.14};
test("room buttons persist normalized geometry, labels and stable IDs; no actions are accepted",()=>{
  assert.deepEqual(parseRoomButtons([{...button,label:" Exchange ",action:"open-bank",destination:"external"}]),[button]);
  for(const changes of [{label:" "},{label:"x".repeat(81)},{x:NaN},{y:Infinity},{width:.001},{x:.9},{height:1},{id:"../room"}])
    assert.equal(parseRoomButtons([{...button,...changes}]),null);
  assert.equal(parseRoomButtons([button,button]),null);
  assert.equal(parseRoomButtons(Array.from({length:ROOM_BUTTON_LIMIT+1},()=>({...button,id:randomUUID()}))),null);
  assert.notEqual(roomButtonKey("world-a","room-a"),roomButtonKey("world-a","room-b"));
});
test("hotspot drag and resize keep the complete target on the room artwork",()=>{
  assert.deepEqual(positionRoomButton(button,-.2,2),{...button,x:0,y:1-button.height});
  const resized=resizeRoomButton(button,5,5);
  assert.equal(resized.width,1-button.x);assert.equal(resized.height,1-button.y);
  assert.ok(parseRoomButtons([resized]));
});
