import type { Express, NextFunction, Request, Response } from "express";
import type { Server } from "http";
import { registerRoutes } from "../routes";
import { registerDailyClaimRoutes } from "../routes/dailyClaim.routes";
import { registerClientDiagnosticsRoutes } from "../routes/clientDiagnostics.routes";
import { registerGinnyQuestRoutes } from "../routes/ginnyQuest.routes";
import { registerJansonQuestRoutes } from "../routes/jansonQuest.routes";
import { registerBeauPrizeWheelRoutes } from "../routes/beauPrizeWheel.routes";
import { registerQaTesterRoutes } from "../routes/qaTester.routes";
import { serveStatic } from "../static";
import { pool } from "../db";
import { reconcileCanonicalWorldMaps } from "../worlds/canonicalWorldMaps";
import { reconcileHauntedWoodsWorld } from "../worlds/haunted-woods/reconcile";
import { runEssentialBoot } from "./migrations/runEssentialBoot";
import { ensureHauntedBingoSchema } from "./migrations/ensureHauntedBingo";
import { ensureGinnyQuestSchema } from "./migrations/ensureGinnyQuest";
import { ensureJansonQuestsSchema } from "./migrations/ensureJansonQuests";
import { ensureBeauPrizeWheelSchema } from "./migrations/ensureBeauPrizeWheel";
import { repairAccessoryEquipmentIntegrity } from "./migrations/repairAccessoryEquipmentIntegrity";
import { runNonCriticalStartup } from "./backfills/runNonCriticalStartup";
import { tagSquirrelFoxAnimationProfile } from "./backfills/tagSquirrelFoxAnimationProfile";
import { withStartupAdvisoryLock } from "./advisoryLock";
import { preserveDynamicWorldLocationsDuringLegacyStartup } from "./preserveDynamicWorldLocations";
import { ensureQaModeratorAccount } from "./ensureQaModeratorAccount";
import { ensureGooglePlayReviewerAccount } from "./ensureGooglePlayReviewerAccount";

interface StartupDependencies {
  app: Express;
  httpServer: Server;
  log: (message: string, source?: string) => void;
}

async function runBackgroundInitialization(): Promise<void> {
  try {
    // The legacy non-critical startup contains an old Haunted Woods cleanup
    // written before admins could place NPCs. Protect dynamic NPC rows around
    // that legacy pass so deploys/restarts cannot erase intentional placements.
    await preserveDynamicWorldLocationsDuringLegacyStartup(runNonCriticalStartup);
    // Runs after the legacy non-critical migrations so pet_templates.idle_style
    // is guaranteed to exist. The update is idempotent and only targets the
    // Forest Squirrel Fox template, leaving every other pet profile untouched.
    await tagSquirrelFoxAnimationProfile();
  } finally {
    // Keep both focused reconciliations independent: even if the Haunted Woods
    // location repair hits an unrelated data problem, the requested canonical
    // world-map backgrounds still receive the final word for this boot.
    try {
      // The legacy backfill understands older Haunted Woods databases. The
      // focused reconciliation runs afterward so canonical world locations and
      // source-controlled assets win without replacing admin placement values.
      await reconcileHauntedWoodsWorld();
    } finally {
      // Apply the current source-controlled world-map art after every legacy
      // background backfill. This updates only the world background URLs; the
      // world IDs, locations, hotspot placement, and destination behavior remain
      // untouched. Volcanic keeps its existing one-shot/admin-safe semantics.
      await reconcileCanonicalWorldMaps();
    }
  }
}

export async function runStartup({ app, httpServer, log }: StartupDependencies): Promise<void> {
  await runEssentialBoot();
  await ensureHauntedBingoSchema();
  await ensureGinnyQuestSchema();
  await ensureJansonQuestsSchema();
  await ensureBeauPrizeWheelSchema();

  // Accessory ownership/equipment is persisted player state and must be valid
  // before any inventory or Closet route can answer. Older versions allowed
  // stacked accessory rows and duplicate equipment references, so repair and
  // constrain that state synchronously before registering routes.
  await repairAccessoryEquipmentIntegrity();

  // Dedicated player QA account. This is opt-in through Railway variables and
  // deliberately non-fatal so a testing-account problem can never block normal
  // players from the production realm.
  try {
    const qaAccount = await ensureQaModeratorAccount();
    if (qaAccount.enabled) {
      for (const account of qaAccount.accounts) {
        if (account.error) {
          console.error(`[qa] tester slot ${account.slot} skipped (${account.username}): ${account.error}`);
        } else {
          console.log(`[qa] tester slot ${account.slot} ${account.created ? "created" : "ready"}: ${account.username}`);
        }
      }
    }
  } catch (error) {
    console.error("[qa] moderator account provisioning skipped:", error instanceof Error ? error.message : error);
  }

  // Opt-in Google reviewer account has ordinary player permissions.
  // No credential values are logged and provisioning failures do not block boot.
  try {
    const reviewer = await ensureGooglePlayReviewerAccount();
    if (reviewer !== "disabled") log(`Google Play reviewer account: ${reviewer}`, "reviewer");
  } catch {
    console.error("[reviewer] Account provisioning failed; check configuration or identity collision");
  }

  // Register focused infrastructure routes before the legacy route monolith.
  // Diagnostics must exist in production even if the failing feature is owned
  // by a later route module, and it intentionally accepts both authenticated
  // and unauthenticated browser failures.
  registerClientDiagnosticsRoutes(app);

  // Register focused quest/claim implementations before the legacy route
  // monolith. Ginny's quest owns its dedicated endpoints and remains isolated
  // from the daily-quest reset/progress system.
  registerDailyClaimRoutes(app);
  registerGinnyQuestRoutes(app);
  registerJansonQuestRoutes(app);
  registerBeauPrizeWheelRoutes(app);
  registerQaTesterRoutes(app);
  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";
    console.error("Internal Server Error:", err);
    if (res.headersSent) return next(err);
    return res.status(status).json({ message });
  });

  if (process.env.NODE_ENV === "production") serveStatic(app);
  else {
    const { setupVite } = await import("../vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen({ port, host: "0.0.0.0" }, () => { log(`serving on port ${port}`); });

  void withStartupAdvisoryLock(pool, runBackgroundInitialization)
    .then((ran) => { if (!ran) console.log("Background initialization is already running on another instance; skipping this boot."); })
    .catch((err) => console.error("Background init error:", err));
}
