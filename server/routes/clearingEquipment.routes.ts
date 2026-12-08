import type { Express, RequestHandler } from "express";
import { z } from "zod";
import type { ClearingEquipmentSlot } from "@shared/clearingEquipment";
import { ClearingEquipmentError, equipClearingItem, getClearingInventory, getClearingLoadout, unequipClearingItem } from "../clearingEquipment";
import { calculateClearingStats } from "../clearingEquipment";

const equipSchema = z.object({ inventoryId: z.string().min(1) }).strict();
const unequipSchema = z.object({ slot: z.enum(["helmet", "weapon", "armor", "boots", "charm"]) }).strict();

export function registerClearingEquipmentRoutes(app: Express, deps: { db: any; storage:any; isAuthenticated: RequestHandler }): void {
  const { db, storage, isAuthenticated } = deps;
  const respondError = (res: any, error: unknown) => {
    if (error instanceof ClearingEquipmentError) return res.status(error.code === "not_found" ? 404 : 400).json({ message: error.message });
    console.error("Clearing equipment error:", error);
    return res.status(500).json({ message: "Armor operation failed" });
  };

  app.get("/api/clearing/inventory", isAuthenticated, async (req, res) => {
    try { return res.json(await getClearingInventory(db, (req.user as any).id)); }
    catch (error) { return respondError(res, error); }
  });

  app.get("/api/clearing/loadout", isAuthenticated, async (req, res) => {
    try { const user=req.user as any;const loadout=await getClearingLoadout(db,user.id);const inventory=await storage.getUserInventory(user.id);const pet=inventory.find((item:any)=>item.id===user.activePetId&&item.isHatched);return res.json({...loadout,effectiveStats:pet?calculateClearingStats({hp:pet.petHealth||1000,atk:pet.petAtk||50,def:pet.petDef||50},loadout.totals):null}); }
    catch (error) { return respondError(res, error); }
  });

  app.post("/api/clearing/loadout/equip", isAuthenticated, async (req, res) => {
    const parsed = equipSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "A valid inventory ID is required" });
    try { const user=req.user as any;await equipClearingItem(db,user.id,parsed.data.inventoryId);const loadout=await getClearingLoadout(db,user.id),inventory=await storage.getUserInventory(user.id),pet=inventory.find((item:any)=>item.id===user.activePetId&&item.isHatched),effective=pet?calculateClearingStats({hp:pet.petHealth||1000,atk:pet.petAtk||50,def:pet.petDef||50},loadout.totals):null;return res.json({...loadout,effectiveStats:effective}); }
    catch (error) { return respondError(res, error); }
  });

  app.post("/api/clearing/loadout/unequip", isAuthenticated, async (req, res) => {
    const parsed = unequipSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Clearing slot must be helmet, weapon, armor, boots, or charm" });
    try { const user=req.user as any;await unequipClearingItem(db,user.id,parsed.data.slot as ClearingEquipmentSlot);const loadout=await getClearingLoadout(db,user.id),inventory=await storage.getUserInventory(user.id),pet=inventory.find((item:any)=>item.id===user.activePetId&&item.isHatched),effective=pet?calculateClearingStats({hp:pet.petHealth||1000,atk:pet.petAtk||50,def:pet.petDef||50},loadout.totals):null;return res.json({...loadout,effectiveStats:effective}); }
    catch (error) { return respondError(res, error); }
  });

}
