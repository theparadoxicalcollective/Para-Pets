/** Geometry in the authored canvas, independent of the preview/display size.
 * A child has a local pivot and a second local anchor on its parent. */
export type ArtworkJoint = {pivotX?:number;pivotY?:number;jointParentId?:string;jointParentX?:number;jointParentY?:number;jointEdited?:true};
export type JointLayer = ArtworkJoint & {id:string;x:number;y:number;width:number;height:number};
export type JointPoint = {x:number;y:number};
const fraction=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1;
const coordinate=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=400;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));

export function parseArtworkJoint(value:Record<string,unknown>):ArtworkJoint|null {
  const {pivotX,pivotY,jointParentId,jointParentX,jointParentY,jointEdited}=value;
  if (!fraction(pivotX)||!fraction(pivotY)||(jointEdited!==undefined&&jointEdited!==true)) return null;
  if(jointParentId===undefined&&jointParentX===undefined&&jointParentY===undefined)
    return {pivotX,pivotY,...(jointEdited?{jointEdited:true as const}:{})};
  if(typeof jointParentId!=="string"||!jointParentId||jointParentId.length>100||!coordinate(jointParentX)||!coordinate(jointParentY))return null;
  return {pivotX,pivotY,jointParentId,jointParentX,jointParentY,jointEdited:true};
}
export const jointPoint=(layer:JointLayer):JointPoint=>({
  x:layer.x+layer.width*((layer.pivotX??.5)-.5), y:layer.y+layer.height*((layer.pivotY??.5)-.5),
});
export function jointAt(layer:JointLayer, point:JointPoint, parent?:JointLayer):ArtworkJoint {
  const pivotX=clamp((point.x-layer.x)/layer.width+.5),pivotY=clamp((point.y-layer.y)/layer.height+.5);
  const anchor=jointPoint({...layer,pivotX,pivotY});
  return {pivotX,pivotY,jointEdited:true,jointParentId:parent?.id,
    jointParentX:parent?(anchor.x-parent.x)/parent.width+.5:undefined,
    jointParentY:parent?(anchor.y-parent.y)/parent.height+.5:undefined};
}
export function jointAncestors<T extends JointLayer>(layer:T,layers:readonly T[]):T[] {
  const parents:T[]=[];const seen=new Set([layer.id]);
  let id=layer.jointParentId;
  while(id){
    if(seen.has(id))return [];
    const parent=layers.find(l=>l.id===id);if(!parent)break;
    parents.unshift(parent);seen.add(id);id=parent.jointParentId;
  }
  return parents;
}
/** Parent candidates must be in the same view and cannot form a cycle. */
export function jointParents<T extends JointLayer>(child:T,layers:readonly T[]):T[] {
  return layers.filter(l=>l.id!==child.id&&!jointAncestors(l,layers).some(p=>p.id===child.id));
}
export function validJointGraph<T extends JointLayer>(layers:readonly T[]) {
  return layers.every(layer=>{
    const seen=new Set([layer.id]);let id=layer.jointParentId;
    while(id){if(seen.has(id))return false;seen.add(id);id=layers.find(l=>l.id===id)?.jointParentId;}
    return true;
  });
}
/** Missing/deleted parent falls back to authored geometry. A moved parent
 * carries its attached child; a nested chain resolves from root to tip. */
export function resolvedJointLayers<T extends JointLayer>(layers:readonly T[]):T[] {
  const cache=new Map<string,T>();
  function resolve(layer:T,seen:Set<string>):T {
    const old=cache.get(layer.id);if(old)return old;
    if(seen.has(layer.id))return layer;
    const parent=layers.find(l=>l.id===layer.jointParentId);
    let value=layer;
    if(parent&&layer.jointParentX!==undefined&&layer.jointParentY!==undefined){
      const p=resolve(parent,new Set([...seen,layer.id]));
      value={...layer,x:p.x+p.width*(layer.jointParentX-.5)-layer.width*((layer.pivotX??.5)-.5),
        y:p.y+p.height*(layer.jointParentY-.5)-layer.height*((layer.pivotY??.5)-.5)};
    }
    cache.set(layer.id,value);return value;
  }
  return validJointGraph(layers)?layers.map(l=>resolve(l,new Set())):[...layers];
}
export const jointOrigin=(layer:JointLayer)=>{const p=jointPoint(layer);return `${p.x*100}% ${p.y*100}%`;};

export const FISH_PARTS_CANVAS=500;
const fishDefaultPivots:Record<string,[number,number]>={tail:[.15,.5],top_fin:[.5,.95],side_fin:[.1,.5],bottom_fin_1:[.5,.05],bottom_fin_2:[.5,.05],bottom_fin:[.5,.05],front_arm:[.5,0],front_leg:[.5,0],back_arm:[.5,0],back_leg:[.5,0],tail_1:[.5,0],tail_2:[.5,0],tail_3:[.5,0]};
export type FishJointPart = ArtworkJoint & {id:string;partType:string;posX:number;posY:number;width:number;height:number};
export function fishJointLayer<T extends FishJointPart>(part:T):T&JointLayer {
  const [pivotX,pivotY]=fishDefaultPivots[part.partType]??[.5,.5];
  return {...part,pivotX:part.pivotX??pivotX,pivotY:part.pivotY??pivotY,x:(part.posX+part.width/2)/FISH_PARTS_CANVAS,
    y:(part.posY+part.height/2)/FISH_PARTS_CANVAS,width:part.width/FISH_PARTS_CANVAS,height:part.height/FISH_PARTS_CANVAS};
}
export const fishJointKey=(id:string)=>"fish-part-joint:"+id;
