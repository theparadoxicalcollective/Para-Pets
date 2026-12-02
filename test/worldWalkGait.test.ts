import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_WALK_SPEED } from "../client/src/lib/worldSceneWalk";
import { advanceWorldWalkGait, worldGaitHip, REST_WORLD_GAIT, WORLD_GAIT_CYCLE, worldHeadJoint, worldFeetAnchor, worldRearFacing, worldArmJoint } from "../client/src/lib/worldWalkGait";

function travel(distance: number, dx = 1, dy = 0, samples = 8) {
  let pose = REST_WORLD_GAIT;
  for (let i = 0; i < samples; i++) pose = advanceWorldWalkGait(pose, distance * dx / samples, distance * dy / samples);
  return pose;
}

test("world gait follows actual distance, not rendering frames or joystick pressure", () => {
  const half = WORLD_GAIT_CYCLE / 2;
  const slow = travel(half), fast = travel(half, 1, 0, 4);
  assert.ok(Math.abs(slow.phase - fast.phase) < 1e-9);
  assert.equal(advanceWorldWalkGait(slow, 0, 0), slow, "blocked feet do not step");
  assert.deepEqual(advanceWorldWalkGait(slow, 500, 0), REST_WORLD_GAIT, "spawn is not a footfall");
});

test("front-facing steps alternate gentler shortening and mirrored inward foot motion", () => {
  const quarter = WORLD_GAIT_CYCLE / 4;
  const first = travel(quarter), second = travel(quarter * 3);
  assert.equal(first.leftScale, .92);
  assert.equal(first.rightScale, 1);
  assert.equal(second.rightScale, .92);
  assert.equal(second.leftScale, 1);
  assert.equal(travel(quarter, 0, -1).leftScale, first.leftScale, "same gait for vertical travel");
  assert.equal(travel(quarter, -1, 0).leftScale, first.leftScale, "no mirrored gait on horizontal reversal");
  assert.equal(first.leftInward,1.8);
  assert.equal(second.rightInward,-1.8);
  assert.equal(first.rightInward,0);
  assert.equal(second.leftInward,0);
  assert.ok(Math.abs(first.squash - .92)<1e-9);
  assert.ok(Math.abs(second.squash - .92)<1e-9);
  const contact=travel(WORLD_GAIT_CYCLE/2+.1);
  assert.ok(Math.abs(contact.squash - REST_WORLD_GAIT.squash)<.00001, "smooth transition at foot contact");
  assert.ok(Math.abs(contact.rightScale-1)<.00001,"soft landing/lift near contact");
  let pose = REST_WORLD_GAIT;
  for (let i = 0; i < 100; i++) {
    pose = advanceWorldWalkGait(pose, 4, 3);
    assert.ok(pose.leftScale >= .92 && pose.leftScale <= 1);
    assert.ok(pose.rightScale >= .92 && pose.rightScale <= 1);
    assert.ok(pose.leftScale === 1 || pose.rightScale === 1, "one foot stays planted");
    assert.ok(pose.squash >= .84-1e-9 && pose.squash <= .92+1e-9);
    assert.ok(pose.leftInward >= 0 && pose.leftInward <= 1.8);
    assert.ok(pose.rightInward <= 0 && pose.rightInward >= -1.8);
    assert.ok(pose.leftInward === 0 || pose.rightInward === 0);
    if(pose.leftScale===1)assert.equal(pose.leftInward,0);
    if(pose.rightScale===1)assert.ok(Math.abs(pose.rightInward)<1e-9);
  }
});

test("full-canvas hip follows the visible leg top; cropped legacy art uses the authored joint", () => {
  const part = { partType: "left_leg" as const, imageUrl: "/api/media/fixture", xPct: 50, yPct: 50,
    widthPct: 100, pivotXPct: 50, pivotYPct: 50, rotationDeg: 0, zIndex: 40 };
  assert.equal(worldGaitHip(part, {left:.4, top:.64, width:.1, height:.25}), 66);
  assert.equal(worldGaitHip(part, {left:0, top:0, width:1, height:1}), 60);
  assert.equal(worldGaitHip({...part,widthPct:22,yPct:68}),68);
});


test("full-canvas and cropped heads compensate around the authored visible neck", () => {
  const head = { partType:"head" as const, imageUrl:"/api/media/head", xPct:50, yPct:50,
    widthPct:100, pivotXPct:50, pivotYPct:50, rotationDeg:0, zIndex:50 };
  for (const [part, bounds, aspect, expected] of [
    [head, {left:.25,top:.06,width:.5,height:.35},1,41],
    [{...head,widthPct:40,yPct:28}, {left:.1,top:.1,width:.8,height:.8},.75,40],
    [{...head,widthPct:40,yPct:28,rotationDeg:90}, {left:.3,top:.15,width:.6,height:.7},1,32],
  ] as const) {
    const joint = worldHeadJoint(part,bounds,aspect);
    const neck = joint.y;
    assert.ok(Math.abs(joint.x-(part.rotationDeg===90?36:50))<1e-8, "real horizontal neck pivot");
    assert.ok(Math.abs(neck-expected)<1e-8);
    // Head's bottom point is fixed to the compressed torso at its neck,
    // while its tip-to-neck distance remains at original size.
    for (const squash of [.84, .88, .92]) {
    const feet = 94;
    const transformBody=(y:number)=>feet+(y-feet)*squash;
    const transformHead=(y:number)=>transformBody(neck+(y-neck)/squash);
    assert.equal(transformHead(neck),transformBody(neck));
    assert.ok(Math.abs(transformHead(neck)-transformHead(neck-12)-12)<1e-8);
    }
  }
});


test("collision and squash pivot use the actual feet on a padded canvas", () => {
  const foot={partType:"left_foot" as const, imageUrl:"/foot",xPct:50,yPct:50,widthPct:100,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:10};
  const right={...foot,partType:"right_foot" as const,imageUrl:"/right"};
  const bounds={left:.2,top:.8,width:.25,height:.08};
  assert.equal(worldFeetAnchor([foot,right],()=>({bounds,aspect:1})),88);
  assert.equal(worldFeetAnchor([foot,right],p=>p===foot?{bounds,aspect:1}:undefined),94,"wait for both feet");
  const cropped={...foot,yPct:75,widthPct:20};
  assert.equal(worldFeetAnchor([cropped],()=>({bounds:{left:.1,top:.1,width:.7,height:.8},aspect:.5})),79);
});

test("both steps have equal visible bounce at a brisker cadence", () => {
  const footstepsPerSecond = WORLD_WALK_SPEED * 2 / WORLD_GAIT_CYCLE;
  assert.ok(footstepsPerSecond >= 2.3 && footstepsPerSecond <= 2.6);
  for (const phase of [0, .5, 1]) assert.ok(Math.abs(travel(WORLD_GAIT_CYCLE * phase).squash - .84)<1e-9);
  for (const phase of [.25, .75]) assert.ok(Math.abs(travel(WORLD_GAIT_CYCLE * phase).squash - .92)<1e-9);
  for (let i=0;i<=100;i++) {
    const pose=travel(WORLD_GAIT_CYCLE*i/100);
    const opposite=travel(WORLD_GAIT_CYCLE*(i/100+.5));
    assert.ok(Math.abs(pose.squash-opposite.squash)<1e-9,"equal spring on both feet");
  }
});

test("the entire head leans subtly toward travel, never a separate facial offset", () => {
  const right=travel(48), left=travel(48,-1);
  assert.ok(right.headLean>.5 && right.headLean<=.65);
  assert.equal(right.headLean,-left.headLean);
  assert.ok(Math.abs(right.headLean-travel(48,1,0,16).headLean)<1e-9);
  const turning=advanceWorldWalkGait(right,-1,0);
  assert.ok(turning.headLean>0 && turning.headLean<right.headLean);
  let vertical=right;
  for(let i=0;i<24;i++) vertical=advanceWorldWalkGait(vertical,0,4);
  assert.ok(Math.abs(vertical.headLean)<.02);
  assert.equal(advanceWorldWalkGait(right,0,0),right);
  assert.equal(advanceWorldWalkGait(right,500,0).headLean,0);
  let jitter=REST_WORLD_GAIT;
  for(let i=0;i<100;i++) {
    jitter=advanceWorldWalkGait(jitter,i%2===0?2:-2,0);
    assert.ok(Math.abs(jitter.headLean)<.06,"rapid tiny corrections do not rattle the head");
  }
});

test("upward movement uses a small increased inward swing and changes rear-facing only on meaningful direction", () => {
  const q = WORLD_GAIT_CYCLE / 4;
  const left = travel(q,0,-1), right = travel(q*3,0,-1);
  assert.equal(left.leftInward,5);
  assert.equal(left.rightInward,0);
  assert.equal(right.rightInward,-5);
  assert.equal(right.leftInward,0);
  assert.equal(left.rightScale,1);
  assert.equal(right.leftScale,1);
  assert.equal(worldRearFacing(0,-1),true);
  assert.equal(worldRearFacing(1,-1),true);
  assert.equal(worldRearFacing(1,-.85,true),true);
  assert.equal(worldRearFacing(1,-.85,false),false);
  assert.equal(worldRearFacing(1,0,true),false);
  assert.equal(worldRearFacing(0,1,true),false);
  assert.equal(worldRearFacing(0,0,true),true);
});

test("weapon swing pivots at the visible shoulder for padded and legacy artwork", () => {
  const arm = {partType:"right_arm" as const,imageUrl:"/arm",xPct:50,yPct:50,widthPct:100,pivotXPct:50,pivotYPct:50,rotationDeg:0,zIndex:50};
  const right=worldArmJoint(arm,"right_arm",{left:.62,top:.45,width:.16,height:.24});
  assert.ok(Math.abs(right.x-66.8)<.001);
  assert.ok(Math.abs(right.y-47.5)<.001);
  const left=worldArmJoint({...arm,partType:"left_arm"},"left_arm",{left:.22,top:.45,width:.16,height:.24});
  assert.ok(Math.abs(left.x-33.2)<.001);
  assert.equal(left.y,right.y);
  assert.deepEqual(worldArmJoint({...arm,widthPct:20,xPct:32,yPct:44},"right_arm"),{x:32,y:44});
  assert.deepEqual(worldArmJoint(arm,"right_arm",{left:0,top:0,width:1,height:1}),{x:64,y:45});
});
