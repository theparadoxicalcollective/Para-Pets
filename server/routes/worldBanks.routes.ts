import type { Express, Request, RequestHandler, Response } from "express";
import { isEditableWorldSceneId } from "@shared/worlds/worldSceneDraft";
import { validSceneId } from "@shared/worlds/worldSceneContent";
import { parseBankSettings, validBankAmount } from "@shared/worlds/worldBanks";
import { bankBuildingFilter, bankConfig, BankError, getBankState, joinBank, saveBankConfig, transferBankCoins } from "../worldBanks";
import { worldScenePlacements } from "@shared/schema";
import type { db as database } from "../db";

export function registerWorldBankRoutes(app: Express, { db, isAdmin, isAuthenticated }:
  { db: typeof database; isAdmin: RequestHandler; isAuthenticated: RequestHandler }) {
  const adminPath = "/api/admin/world-editor/:worldId/buildings/:buildingId/bank";
  const playerPath = "/api/worlds/:worldId/buildings/:buildingId/bank";
  const ids = (req: Request) => {
    const { worldId, buildingId } = req.params;
    if (typeof worldId !== "string" || !isEditableWorldSceneId(worldId) || !validSceneId(buildingId))
      throw new BankError(404, "Building not found.");
    return { worldId, buildingId };
  };
  const viewer = (req: Request) => {
    const user = req.user as { id?: string; isAdmin?: boolean; isModerator?: boolean } | undefined;
    if (!user?.id) throw new BankError(401, "Sign in to use the bank.");
    return { ...user, id: user.id };
  };
  const handle = (fn: (req: Request) => Promise<unknown>): RequestHandler => async (req, res: Response) => {
    res.set("Cache-Control", "private, no-store");
    try { res.json(await fn(req)); }
    catch (error) {
      if (error instanceof BankError) res.status(error.status).json({ message: error.message });
      else { console.error("[world-bank]", error); res.status(500).json({ message: "The banker could not complete your request. Please try again." }); }
    }
  };
  app.get(adminPath, isAdmin, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const [building] = await db.select({ id: worldScenePlacements.id }).from(worldScenePlacements).where(bankBuildingFilter(worldId, buildingId));
    if (!building) throw new BankError(404, "Building not found.");
    return bankConfig(db, worldId, buildingId);
  }));
  app.put(adminPath, isAdmin, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const { enabled, revision, settings: rawSettings } = req.body ?? {};
    const settings = rawSettings === undefined ? undefined : parseBankSettings(rawSettings);
    if (typeof enabled !== "boolean" || !Number.isSafeInteger(revision) || revision < 0 || settings === null || (!enabled && settings))
      throw new BankError(400, "Invalid bank settings.");
    return saveBankConfig(db, worldId, buildingId, enabled, revision, settings);
  }));
  app.get(playerPath, isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    return getBankState(db, worldId, buildingId, viewer(req));
  }));
  app.post(playerPath + "/join", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    if (!validBankAmount(req.body?.quotedFee)) throw new BankError(400, "Invalid membership quote.");
    return joinBank(db, worldId, buildingId, viewer(req), req.body.quotedFee);
  }));
  app.post(playerPath + "/transfer", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const { kind, amount, actionId } = req.body ?? {};
    if ((kind !== "deposit" && kind !== "withdraw") || !validBankAmount(amount) ||
      typeof actionId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(actionId))
      throw new BankError(400, "Enter a positive whole number of coins.");
    return transferBankCoins(db, worldId, buildingId, viewer(req), kind, amount, actionId.toLowerCase());
  }));
}
