import { createContext, useContext, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { WelcomeQuestView } from "@shared/welcomeQuest";

const key = (userId:string|undefined) => ["/api/welcome-quest",userId] as const;
export function useWelcomeQuest(userId:string|undefined,enabled:boolean){
  const cache=useQueryClient();
  const query=useQuery<WelcomeQuestView>({
    queryKey:key(userId), enabled:!!userId&&enabled,
    queryFn:async()=> (await apiRequest("GET","/api/welcome-quest")).json(),
    staleTime:0, retry:1, refetchOnWindowFocus:true,
  });
  const refresh=()=>cache.invalidateQueries({queryKey:key(userId)});
  const advance=async(action:string,data:Record<string,unknown>={})=>{
    await cache.cancelQueries({queryKey:key(userId)});
    const view:WelcomeQuestView=await (await apiRequest("POST","/api/welcome-quest/"+action,data)).json();
    await cache.cancelQueries({queryKey:key(userId)});
    cache.setQueryData(key(userId),view);
    if(action==="choose")void cache.invalidateQueries({queryKey:["/api/inventory"]});
    return view;
  };
  const view=enabled&&userId?query.data:undefined;
  return {view,active:!!view?.progress&&view.progress.stage!=="complete",query,refresh,advance};
}
type WelcomeQuestContextValue=ReturnType<typeof useWelcomeQuest>;
const Context=createContext<WelcomeQuestContextValue|null>(null);
export function WelcomeQuestProvider({value,children}:{value:WelcomeQuestContextValue;children:ReactNode}){
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useWelcomeQuestContext=()=>useContext(Context);
