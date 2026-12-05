import { useCallback, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { EMPTY_WORLD_COMBAT, WORLD_ATTACK_COOLDOWN_MS, isWorldCombatView, type WorldCombatCommand, type WorldCombatView } from "@shared/worlds/worldExplorationCombat";

function parseView(value: unknown): WorldCombatView {
  if(!isWorldCombatView(value))throw new Error("Invalid exploration combat state");
  return value;
}

/** UI commands carry only an intended target and the current world-space
 * feet position. The server decides damage, loot, and ownership. */
export function useWorldExplorationCombat(worldId:string,userId:string|undefined,visitId:string,enabled:boolean,polling=true,holidayEvent=false) {
  const client=useQueryClient();
  const key=["world-exploration-combat",userId,worldId] as const;
  const endpoint="/api/worlds/"+encodeURIComponent(worldId)+"/exploration-combat";
  const state=useQuery<WorldCombatView>({
    queryKey:key,enabled:!!userId&&enabled,refetchInterval:query=>polling&&query.state.data&&Object.keys(query.state.data.enemies).length?10_000:false,
    queryFn:async({signal})=>{
      const response=await fetch(endpoint,{credentials:"include",cache:"no-store",signal});
      if(!response.ok)throw new Error("Could not load exploration combat");
      return parseView(await response.json());
    },
  });
  const pending=useRef(false), lastAttempt=useRef(0),lastAttack=useRef(0);
  const execute=useCallback(async(command:WorldCombatCommand)=>{
    const now=Date.now();
    if(!userId||pending.current||(command.action==="pickup"&&now-lastAttempt.current<220)||
       (command.action==="attack"&&now-lastAttack.current<WORLD_ATTACK_COOLDOWN_MS))return false;
    pending.current=true;lastAttempt.current=now;
    if(command.action==="attack")lastAttack.current=now;
    try{
      // An older background GET must not replace a successfully opened or
      // collected chest with a stale snapshot.
      await client.cancelQueries({queryKey:key});
      const next=parseView(await(await apiRequest("POST",endpoint,{...command,visitId})).json());
      client.setQueryData(key,next);
      if(command.action==="attack" && next.enemies[command.placementId]?.defeated){
        void client.invalidateQueries({queryKey:["/api/inventory"]});
        void client.invalidateQueries({queryKey:["/api/player/progression",userId]});
      }
      if(command.action==="pickup"){
        if(holidayEvent)void client.invalidateQueries({queryKey:["holiday-event-balance",worldId,userId]});
        void client.invalidateQueries({queryKey:["world-exploration-bag",userId,worldId]});
        void client.invalidateQueries({queryKey:["/api/inventory"]});
        void client.invalidateQueries({queryKey:["/api/auth/me"]});
        void client.invalidateQueries({queryKey:["/api/clearing/inventory"]});
        void client.invalidateQueries({queryKey:["/api/player/avatar"]});
      }
      return true;
    }catch(error){
      // Refetch on a competing device/expired chest. Back off failed auto
      // pickups rather than issuing a request for every movement frame.
      lastAttempt.current=Date.now()+1700;
      void client.invalidateQueries({queryKey:key});
      throw error;
    }finally{pending.current=false;}
  },[client,endpoint,userId,worldId,visitId,holidayEvent]);
  return {view:state.data??EMPTY_WORLD_COMBAT,execute,refresh:state.refetch};
}
