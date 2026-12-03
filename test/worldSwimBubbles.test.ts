import assert from "node:assert/strict";
import test from "node:test";
import { planWorldSwimBubbles } from "../client/src/lib/worldSwimBubbles";
import { containsSwimAreaPoint, type SwimCorners } from "../shared/worlds/worldSwimAreas";

test("swim bubbles form a deterministic, occasional trickle inside slanted water",()=>{
  const corners:SwimCorners=[{x:.16,y:0},{x:1,y:.12},{x:.86,y:1},{x:0,y:.78}];
  const area={id:"aquarium",corners};
  const bounds={x:0,y:0,width:320,height:180};
  const bubbles=planWorldSwimBubbles(area,bounds.width,bounds.height,1);
  assert.equal(bubbles.length,2);
  assert.deepEqual(bubbles,planWorldSwimBubbles(area,bounds.width,bounds.height,1));
  for(const bubble of bubbles){
    assert.ok(bubble.size>=3&&bubble.size<=6);
    assert.ok(bubble.duration>=15&&bubble.duration<=22);
    assert.ok(bubble.delay<=0&&bubble.delay>-bubble.duration);
    assert.ok(bubble.from.y>bubble.to.y);
    for(const point of [bubble.from,bubble.to]){
      assert.ok(containsSwimAreaPoint(area,bounds,{x:point.x+bubble.size/2,y:point.y+bubble.size/2}));
    }
  }
  assert.notEqual(bubbles[0].delay,bubbles[1].delay);
});
test("bubble sizes and paths scale with artwork and are bounded in tiny pools",()=>{
  const area={id:"small pond"};
  const base=planWorldSwimBubbles(area,40,30,1);
  const scaled=planWorldSwimBubbles(area,80,60,2);
  assert.equal(base.length,1);
  assert.equal(scaled.length,1);
  assert.equal(scaled[0].size,base[0].size*2);
  assert.equal(scaled[0].from.x,base[0].from.x*2);
  assert.equal(scaled[0].to.y,base[0].to.y*2);
  assert.deepEqual(planWorldSwimBubbles(area,0,30,1),[]);
  assert.deepEqual(planWorldSwimBubbles(area,100,NaN,1),[]);
});
