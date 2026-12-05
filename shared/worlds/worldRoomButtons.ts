import {validSceneId} from "./worldSceneContent";

export const ROOM_BUTTON_LIMIT=40;
export const ROOM_BUTTON_MIN=.015;
export type RoomButton={id:string;label:string;x:number;y:number;width:number;height:number};
export type RoomButtonScene={revision:number;buttons:RoomButton[];roomPurpose?: import("./worldHatchery").RoomPurpose;miniGameActivity?: import("./worldSceneActions").WorldSceneAction;hatcheryNpc?: import("./worldHatchery").HatcheryNpcConfig;costumeShop?: import("./worldCostumeShop").CostumeShopConfig};
export const EMPTY_ROOM_BUTTONS:RoomButtonScene={revision:0,buttons:[]};
export const roomButtonKey=(worldId:string,buildingId:string)=>"world-room-buttons:"+worldId+":"+buildingId;
const fraction=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1;
export function parseRoomButtons(value:unknown):RoomButton[]|null {
  if(!Array.isArray(value)||value.length>ROOM_BUTTON_LIMIT)return null;
  const ids=new Set<string>(),result:RoomButton[]=[];
  for(const b of value){
    if(!b||typeof b!=="object"||!validSceneId(b.id)||ids.has(b.id)||
      typeof b.label!=="string"||!b.label.trim()||b.label.trim().length>80||
      !fraction(b.x)||!fraction(b.y)||!fraction(b.width)||!fraction(b.height)||
      b.width<ROOM_BUTTON_MIN||b.height<ROOM_BUTTON_MIN||b.x+b.width>1+1e-8||b.y+b.height>1+1e-8)return null;
    ids.add(b.id);result.push({id:b.id,label:b.label.trim(),x:b.x,y:b.y,width:b.width,height:b.height});
  }
  return result;
}
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function positionRoomButton(b:RoomButton,x:number,y:number):RoomButton {
  return {...b,x:clamp(x,0,1-b.width),y:clamp(y,0,1-b.height)};
}
export function resizeRoomButton(b:RoomButton,width:number,height:number):RoomButton {
  return {...b,width:clamp(width,ROOM_BUTTON_MIN,1-b.x),height:clamp(height,ROOM_BUTTON_MIN,1-b.y)};
}
