import { sql } from "drizzle-orm";
import { db } from "../../db";

/** Additive storage with database-enforced ownership and capacity. */
export async function ensureWorldBankLockBoxStorage(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS world_bank_lock_boxes (
      building_id varchar NOT NULL, user_id varchar NOT NULL,
      number integer NOT NULL CHECK (number BETWEEN 1 AND 100),
      price_paid integer NOT NULL CHECK (price_paid >= 0),
      purchased_at timestamp NOT NULL DEFAULT now(),
      PRIMARY KEY (building_id,user_id,number),
      CONSTRAINT world_bank_boxes_account_fk FOREIGN KEY (building_id,user_id)
        REFERENCES world_bank_accounts(building_id,user_id) ON DELETE CASCADE
    );
    -- Existing paid boxes retain their prices. A new membership may include
    -- exactly one zero-price box, recorded in the same ownership table.
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'world_bank_lock_boxes'::regclass
          AND conname = 'world_bank_lock_boxes_price_paid_check'
          AND position('>=' in pg_get_constraintdef(oid)) = 0
      ) THEN
        ALTER TABLE world_bank_lock_boxes DROP CONSTRAINT world_bank_lock_boxes_price_paid_check;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'world_bank_lock_boxes'::regclass
          AND conname = 'world_bank_lock_boxes_price_paid_check'
      ) THEN
        ALTER TABLE world_bank_lock_boxes ADD CONSTRAINT world_bank_lock_boxes_price_paid_check CHECK (price_paid >= 0);
      END IF;
    END $$;
    CREATE TABLE IF NOT EXISTS world_bank_lock_box_slots (
      id varchar PRIMARY KEY, building_id varchar NOT NULL, user_id varchar NOT NULL,
      number integer NOT NULL, slot integer NOT NULL CHECK (slot BETWEEN 1 AND 13),
      inventory_id varchar UNIQUE REFERENCES user_inventory(id) ON DELETE RESTRICT,
      fish_id varchar UNIQUE REFERENCES player_fish_inventory(id) ON DELETE RESTRICT,
      decor_id varchar UNIQUE REFERENCES user_home_decor_inventory(id) ON DELETE RESTRICT,
      shop_item_id varchar REFERENCES shop_items(id) ON DELETE RESTRICT,
      decor_item_id varchar REFERENCES home_decor_items(id) ON DELETE RESTRICT,
      CHECK (num_nonnulls(inventory_id,fish_id,decor_id) = 1),
      CHECK ((decor_id IS NOT NULL AND decor_item_id IS NOT NULL AND shop_item_id IS NULL)
        OR (decor_id IS NULL AND decor_item_id IS NULL AND shop_item_id IS NOT NULL)),
      CONSTRAINT world_bank_box_slot_unique UNIQUE(building_id,user_id,number,slot),
      CONSTRAINT world_bank_slots_box_fk FOREIGN KEY (building_id,user_id,number)
        REFERENCES world_bank_lock_boxes(building_id,user_id,number) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS world_bank_lock_box_receipts (
      user_id varchar NOT NULL, action_id varchar NOT NULL, building_id varchar NOT NULL,
      number integer NOT NULL, kind text NOT NULL CHECK (kind IN ('deposit','withdraw')),
      item_id varchar NOT NULL, source text,
      PRIMARY KEY(user_id,action_id),
      CONSTRAINT world_bank_box_receipt_fk FOREIGN KEY(building_id,user_id,number)
        REFERENCES world_bank_lock_boxes(building_id,user_id,number) ON DELETE CASCADE
    );
    -- Older gameplay paths can update an inventory ID after an ownership
    -- check. Prevent such stale requests from touching a banked physical row.
    CREATE OR REPLACE FUNCTION protect_world_bank_custody() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.user_id LIKE 'bank-vault:%' AND EXISTS (
        SELECT 1 FROM world_bank_lock_box_slots WHERE id = substring(OLD.user_id from 12)
      ) THEN
        RAISE EXCEPTION 'Item is secured in a bank lock box';
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END $$;
    DROP TRIGGER IF EXISTS protect_bank_inventory ON user_inventory;
    CREATE TRIGGER protect_bank_inventory BEFORE UPDATE OR DELETE ON user_inventory
      FOR EACH ROW EXECUTE FUNCTION protect_world_bank_custody();
    DROP TRIGGER IF EXISTS protect_bank_fish ON player_fish_inventory;
    CREATE TRIGGER protect_bank_fish BEFORE UPDATE OR DELETE ON player_fish_inventory
      FOR EACH ROW EXECUTE FUNCTION protect_world_bank_custody();
    DROP TRIGGER IF EXISTS protect_bank_decor ON user_home_decor_inventory;
    CREATE TRIGGER protect_bank_decor BEFORE UPDATE OR DELETE ON user_home_decor_inventory
      FOR EACH ROW EXECUTE FUNCTION protect_world_bank_custody();
    -- Player-account deletion cascades the slots. Clean up their private
    -- custody rows too. Historical FK references may require a tombstone.
    CREATE OR REPLACE FUNCTION cleanup_deleted_bank_box_slot() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM world_bank_lock_boxes
        WHERE building_id = OLD.building_id AND user_id = OLD.user_id AND number = OLD.number) THEN
        IF OLD.inventory_id IS NOT NULL THEN
          BEGIN
            DELETE FROM user_inventory WHERE id = OLD.inventory_id AND user_id = 'bank-vault:' || OLD.id;
          EXCEPTION WHEN foreign_key_violation THEN
            UPDATE user_inventory SET quantity = 0 WHERE id = OLD.inventory_id AND user_id = 'bank-vault:' || OLD.id;
          END;
        ELSIF OLD.fish_id IS NOT NULL THEN
          DELETE FROM player_fish_inventory WHERE id = OLD.fish_id AND user_id = 'bank-vault:' || OLD.id;
        ELSIF OLD.decor_id IS NOT NULL THEN
          DELETE FROM user_home_decor_inventory WHERE id = OLD.decor_id AND user_id = 'bank-vault:' || OLD.id;
        END IF;
      END IF;
      RETURN OLD;
    END $$;
    DROP TRIGGER IF EXISTS cleanup_bank_box_slot ON world_bank_lock_box_slots;
    CREATE TRIGGER cleanup_bank_box_slot AFTER DELETE ON world_bank_lock_box_slots
      FOR EACH ROW EXECUTE FUNCTION cleanup_deleted_bank_box_slot();
  `);
}

/** Share-lock the actual inventory row before equipping it. This closes the
 * check-then-equip race with the bank's row lock, including legacy endpoints. */
export async function ensureWorldBankEquipmentGuards(): Promise<void> {
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION prevent_equipping_banked_item() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE column_name text; item_id varchar; owner_id varchar;
    BEGIN
      FOREACH column_name IN ARRAY TG_ARGV LOOP
        item_id := to_jsonb(NEW)->>column_name;
        IF item_id IS NULL THEN CONTINUE; END IF;
        SELECT user_id INTO owner_id FROM user_inventory WHERE id = item_id FOR SHARE;
        IF owner_id LIKE 'bank-vault:%' THEN RAISE EXCEPTION 'Retrieve this item from its bank lock box first'; END IF;
      END LOOP;
      RETURN NEW;
    END $$;
    DROP TRIGGER IF EXISTS guard_banked_equipment ON pet_equipped_accessories;
    CREATE TRIGGER guard_banked_equipment BEFORE INSERT OR UPDATE OF accessory_inventory_id ON pet_equipped_accessories
      FOR EACH ROW EXECUTE FUNCTION prevent_equipping_banked_item('accessory_inventory_id');
    DROP TRIGGER IF EXISTS guard_banked_equipment ON pet_equipped_costumes;
    CREATE TRIGGER guard_banked_equipment BEFORE INSERT OR UPDATE OF costume_inventory_id ON pet_equipped_costumes
      FOR EACH ROW EXECUTE FUNCTION prevent_equipping_banked_item('costume_inventory_id');
    DROP TRIGGER IF EXISTS guard_banked_equipment ON pet_equipped_mini_pets;
    CREATE TRIGGER guard_banked_equipment BEFORE INSERT OR UPDATE OF mini_pet_inventory_id ON pet_equipped_mini_pets
      FOR EACH ROW EXECUTE FUNCTION prevent_equipping_banked_item('mini_pet_inventory_id');
    DROP TRIGGER IF EXISTS guard_banked_equipment ON player_avatar_equipment;
    CREATE TRIGGER guard_banked_equipment BEFORE INSERT OR UPDATE OF inventory_id ON player_avatar_equipment
      FOR EACH ROW EXECUTE FUNCTION prevent_equipping_banked_item('inventory_id');
    DROP TRIGGER IF EXISTS guard_banked_equipment ON user_clearing_loadouts;
    CREATE TRIGGER guard_banked_equipment BEFORE INSERT OR UPDATE OF helmet_inventory_id, weapon_inventory_id, armor_inventory_id, charm_inventory_id, boots_inventory_id ON user_clearing_loadouts
      FOR EACH ROW EXECUTE FUNCTION prevent_equipping_banked_item('helmet_inventory_id','weapon_inventory_id','armor_inventory_id','charm_inventory_id','boots_inventory_id');
    DROP TRIGGER IF EXISTS guard_banked_equipment ON player_fishing_equipment;
    CREATE TRIGGER guard_banked_equipment BEFORE INSERT OR UPDATE OF pole_inventory_id, bait_inventory_id ON player_fishing_equipment
      FOR EACH ROW EXECUTE FUNCTION prevent_equipping_banked_item('pole_inventory_id','bait_inventory_id');
    -- Lock box filtering needs pending attempts even during background startup.
    CREATE TABLE IF NOT EXISTS fishing_attempts (
      id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), user_id VARCHAR NOT NULL,
      location_id VARCHAR NOT NULL, world_id VARCHAR, selected_fish_id VARCHAR NOT NULL,
      presentation_rarity INTEGER NOT NULL, catch_roll REAL NOT NULL,
      pole_inventory_id VARCHAR NOT NULL, bait_inventory_id VARCHAR,
      status TEXT NOT NULL DEFAULT 'pending', result_json JSONB,
      expires_at TIMESTAMP NOT NULL, completed_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    DROP TRIGGER IF EXISTS guard_banked_equipment ON fishing_attempts;
    CREATE TRIGGER guard_banked_equipment BEFORE INSERT OR UPDATE OF pole_inventory_id, bait_inventory_id ON fishing_attempts
      FOR EACH ROW EXECUTE FUNCTION prevent_equipping_banked_item('pole_inventory_id','bait_inventory_id');
  `);
}
