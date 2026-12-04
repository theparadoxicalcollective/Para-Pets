import { attractionSceneDenial } from "../attractionSceneAccess";
import type { Express, Request, RequestHandler, Response } from "express";
import { isEditableWorldSceneId } from "@shared/worlds/worldSceneDraft";
import { validSceneId } from "@shared/worlds/worldSceneContent";
import { parseBankSettings, parseBankerPosition, validBankAmount } from "@shared/worlds/worldBanks";
import { bankBuildingFilter, getAdminBankConfig, saveBankerPlacement, BankError, getBankState, joinBank, saveBankConfig, transferBankCoins } from "../worldBanks";
import { validLockBoxNumber } from "@shared/worlds/worldBankLockBoxes";
import { getLockBoxLayout, saveLockBoxLayout, getPlayerLockBoxState, getLockBoxContents, getLockBoxCandidates, purchaseLockBox, moveLockBoxItem } from "../worldBankLockBoxes";
import { parseExchangeRate, parseExchangeOrder, WORLD_BANK_EXCHANGE_ADMIN_URL } from "@shared/worlds/worldBankExchange";
import { loadExchangeRate, saveExchangeRate, getExchangeState, exchangeCurrency } from "../worldBankExchange";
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
    try {
      if (typeof req.params.worldId === "string" && req.path?.startsWith("/api/admin/")) {
        const denial = await attractionSceneDenial(db, req.params.worldId, undefined, true);
        if (denial) throw new BankError(denial.status, denial.message);
      }
      res.json(await fn(req));
    }
    catch (error) {
      if (error instanceof BankError) res.status(error.status).json({ message: error.message });
      else { console.error("[world-bank]", error); res.status(500).json({ message: "The banker could not complete your request. Please try again." }); }
    }
  };
  app.get(WORLD_BANK_EXCHANGE_ADMIN_URL, isAdmin, handle(() => loadExchangeRate(db)));
  app.put(WORLD_BANK_EXCHANGE_ADMIN_URL, isAdmin, handle(async req => {
    const rate = parseExchangeRate(req.body);
    if (!rate) throw new BankError(400, "Enter positive whole-number exchange units.");
    return saveExchangeRate(db, rate);
  }));
  app.get(playerPath + "/exchange", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    return getExchangeState(db, worldId, buildingId, viewer(req));
  }));
  app.post(playerPath + "/exchange", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const order = parseExchangeOrder(req.body);
    if (!order) throw new BankError(400, "Invalid exchange request.");
    return exchangeCurrency(db, worldId, buildingId, viewer(req), order);
  }));
  app.get(adminPath, isAdmin, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const [building] = await db.select({ id: worldScenePlacements.id }).from(worldScenePlacements).where(bankBuildingFilter(worldId, buildingId));
    if (!building) throw new BankError(404, "Building not found.");
    return getAdminBankConfig(db, worldId, buildingId);
  }));
  app.put(adminPath, isAdmin, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const { enabled, revision, settings: rawSettings } = req.body ?? {};
    const settings = rawSettings === undefined ? undefined : parseBankSettings(rawSettings);
    if (typeof enabled !== "boolean" || !Number.isSafeInteger(revision) || revision < 0 || settings === null || (!enabled && settings))
      throw new BankError(400, "Invalid bank settings.");
    await saveBankConfig(db, worldId, buildingId, enabled, revision, settings);
    return getAdminBankConfig(db, worldId, buildingId);
  }));
  app.put(adminPath + "/banker-placement", isAdmin, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const { npcId, bankRevision, revision, position: raw } = req.body ?? {};
    const position = parseBankerPosition(raw);
    if (!validSceneId(npcId) || !Number.isSafeInteger(bankRevision) || bankRevision < 1 ||
      !Number.isSafeInteger(revision) || revision < 0 || !position)
      throw new BankError(400, "Invalid banker position.");
    return saveBankerPlacement(db, worldId, buildingId, npcId, bankRevision, revision, position);
  }));
  app.get(playerPath, isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    return getBankState(db, worldId, buildingId, viewer(req));
  }));
  app.post(playerPath + "/join", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    if (!validBankAmount(req.body?.quotedFee)) throw new BankError(400, "Invalid membership quote.");
    if (!validLockBoxNumber(req.body?.freeBoxNumber)) throw new BankError(400, "Choose your included numbered lock box.");
    return joinBank(db, worldId, buildingId, viewer(req), req.body.quotedFee, req.body.freeBoxNumber);
  }));
  app.post(playerPath + "/transfer", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const { kind, amount, actionId } = req.body ?? {};
    if ((kind !== "deposit" && kind !== "withdraw") || !validBankAmount(amount) ||
      typeof actionId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(actionId))
      throw new BankError(400, "Enter a positive whole number of coins.");
    return transferBankCoins(db, worldId, buildingId, viewer(req), kind, amount, actionId.toLowerCase());
  }));
  app.get(adminPath + "/lock-boxes/layout", isAdmin, handle(async req => {
    const { worldId, buildingId } = ids(req);
    return getLockBoxLayout(db, worldId, buildingId);
  }));
  app.put(adminPath + "/lock-boxes/layout", isAdmin, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const { revision, tiles } = req.body ?? {};
    if (!Number.isSafeInteger(revision) || revision < 0) throw new BankError(400, "Invalid layout revision.");
    return saveLockBoxLayout(db, worldId, buildingId, revision, tiles);
  }));
  const boxNumber = (req: Request) => {
    const raw = req.params.number;
    const number = Number(raw);
    if (typeof raw !== "string" || String(number) !== raw || !validLockBoxNumber(number))
      throw new BankError(404, "Unknown lock box.");
    return number;
  };
  app.get(playerPath + "/lock-boxes", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    return getPlayerLockBoxState(db, worldId, buildingId, viewer(req));
  }));
  app.post(playerPath + "/lock-boxes/:number/purchase", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    if (!validBankAmount(req.body?.quotedPrice)) throw new BankError(400, "Invalid price quote.");
    return purchaseLockBox(db, worldId, buildingId, viewer(req), boxNumber(req), req.body.quotedPrice);
  }));
  app.get(playerPath + "/lock-boxes/:number", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    return getLockBoxContents(db, worldId, buildingId, viewer(req), boxNumber(req));
  }));
  app.get(playerPath + "/lock-boxes/:number/inventory", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    return getLockBoxCandidates(db, worldId, buildingId, viewer(req), boxNumber(req));
  }));
  app.post(playerPath + "/lock-boxes/:number/items", isAuthenticated, handle(async req => {
    const { worldId, buildingId } = ids(req);
    const { kind, actionId, source, itemId } = req.body ?? {};
    if ((kind !== "deposit" && kind !== "withdraw") || typeof actionId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(actionId) || !validSceneId(itemId) ||
      (kind === "deposit" ? !["inventory", "fish", "decor"].includes(source) : source !== undefined))
      throw new BankError(400, "Invalid item transfer.");
    return moveLockBoxItem(db, worldId, buildingId, viewer(req), boxNumber(req), { kind, actionId: actionId.toLowerCase(), source, itemId });
  }));
}
