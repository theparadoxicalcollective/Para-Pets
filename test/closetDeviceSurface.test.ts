import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calculateStageLayout, clientPointInRenderedElement, usesDeviceGameplaySurface } from "../client/src/lib/stage";
import { calculateArtworkTransform, dragArtworkPercentOffset } from "../client/src/lib/artworkViewportTransform";

test("Artwork drag preview uses local HUD pixels with translated or scaled bounds", () => {
  for (const scale of [.75,1,1.5]) {
    const rect={left:5,top:37,width:834*scale,height:1194*scale};
    assert.deepEqual(clientPointInRenderedElement(rect,rect.left+123*scale,rect.top+456*scale,834,1194),{x:123,y:456});
  }
});

test("Saved scene placement remains proportional as the preview resizes", () => {
  for (const size of [158,238,351,470]) {
    const bounds={left:23,top:100,width:size,height:size};
    const saved={x:8,y:-13,scale:1.2};
    const moved=dragArtworkPercentOffset(saved,{x:0,y:0},{x:size*.1,y:-size*.05},calculateArtworkTransform(bounds,bounds));
    assert.ok(Math.abs(moved.x-18)<1e-8);
    assert.ok(Math.abs(moved.y+18)<1e-8);
    assert.equal(moved.scale,saved.scale);
  }
});
