import { sql } from "drizzle-orm";
import { db } from "../../db";

/** Additive, idempotent migration; ordinary buildings and player wallets
 * are untouched until an admin enables a bank and a player joins it. */
export async function ensureWorldBankStorage(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS world_banks (
      building_id varchar PRIMARY KEY,
      world_id text NOT NULL,
      account_opening_price integer NOT NULL DEFAULT 100 CHECK (account_opening_price >= 100),
      lock_box_price integer NOT NULL DEFAULT 100 CHECK (lock_box_price > 0),
      lock_box_count integer NOT NULL DEFAULT 12 CHECK (lock_box_count BETWEEN 1 AND 100),
      banker_npc_id varchar REFERENCES shop_items(id) ON DELETE SET NULL,
      revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
      CONSTRAINT world_banks_building_fk FOREIGN KEY (building_id, world_id)
        REFERENCES world_scene_placements(id, world_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS world_bank_accounts (
      building_id varchar NOT NULL REFERENCES world_banks(building_id) ON DELETE RESTRICT,
      user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
      opening_fee integer NOT NULL CHECK (opening_fee >= 100),
      opened_at timestamp NOT NULL DEFAULT now(),
      PRIMARY KEY (building_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS world_bank_accounts_user_idx ON world_bank_accounts(user_id);
    CREATE TABLE IF NOT EXISTS world_bank_transfers (
      user_id varchar NOT NULL,
      action_id varchar NOT NULL,
      building_id varchar NOT NULL,
      kind text NOT NULL CHECK (kind IN ('deposit','withdraw')),
      amount integer NOT NULL CHECK (amount > 0),
      resulting_coins integer NOT NULL CHECK (resulting_coins >= 0),
      resulting_balance integer NOT NULL CHECK (resulting_balance >= 0),
      created_at timestamp NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, action_id),
      CONSTRAINT world_bank_transfers_account_fk FOREIGN KEY (building_id, user_id)
        REFERENCES world_bank_accounts(building_id, user_id) ON DELETE CASCADE
    );
  `);
}
