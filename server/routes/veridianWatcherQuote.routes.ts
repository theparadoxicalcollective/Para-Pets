import type { Express, RequestHandler } from "express";
import { isDedicatedQaTester } from "../qaTester";

type VeridianWatcherQuoteStorage = Pick<typeof import("../storage").storage,
  | "getVWQuotes"
  | "addVWQuote"
  | "deleteVWQuote"
>;

export interface VeridianWatcherQuoteRouteDependencies {
  storage: VeridianWatcherQuoteStorage;
  isAuthenticated: RequestHandler;
}

/**
 * Veridian Watcher quote administration.
 *
 * Real moderators retain quote management. The same active-session guard
 * used by the chat filter excludes banned accounts, and dedicated QA users
 * are limited to player-facing testing rather than global moderation.
 */
export function registerVeridianWatcherQuoteRoutes(
  app: Express,
  { storage, isAuthenticated }: VeridianWatcherQuoteRouteDependencies,
): void {
  app.get("/api/admin/vw-quotes", isAuthenticated, async (req, res) => {
    try {
      const user = req.user as any;
      if (!user?.isAdmin && (!user?.isModerator || isDedicatedQaTester(user))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const quotes = await storage.getVWQuotes();
      return res.json(quotes);
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/admin/vw-quotes", isAuthenticated, async (req, res) => {
    try {
      const user = req.user as any;
      if (!user?.isAdmin && (!user?.isModerator || isDedicatedQaTester(user))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      const { message } = req.body;
      if (!message?.trim()) {
        return res.status(400).json({ message: "Message is required" });
      }
      const quote = await storage.addVWQuote(message.trim(), user.username);
      return res.json(quote);
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });

  app.delete("/api/admin/vw-quotes/:id", isAuthenticated, async (req, res) => {
    try {
      const user = req.user as any;
      if (!user?.isAdmin && (!user?.isModerator || isDedicatedQaTester(user))) {
        return res.status(403).json({ message: "Forbidden" });
      }
      await storage.deleteVWQuote(String(req.params.id));
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });
}
