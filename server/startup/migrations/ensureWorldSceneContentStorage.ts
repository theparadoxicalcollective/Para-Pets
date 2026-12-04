import { db } from "../../db";
import { sql } from "drizzle-orm";

/** Additive, private world-scene authoring storage; no Pet Park or live-world rows. */
export async function ensureWorldSceneContentStorage(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS world_scene_assets (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      world_id text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('decor', 'building')),
      name text NOT NULL,
      image_url text NOT NULL,
      tap_image_url text,
      interior_image_url text,
      night_interior_image_url text,
      created_at timestamp NOT NULL DEFAULT now(),
      CONSTRAINT world_scene_assets_id_world_unique UNIQUE (id, world_id)
    );
    CREATE INDEX IF NOT EXISTS world_scene_assets_world_idx ON world_scene_assets (world_id);
    ALTER TABLE world_scene_assets ADD COLUMN IF NOT EXISTS night_interior_image_url text;

    CREATE TABLE IF NOT EXISTS world_scene_placements (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      world_id text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('decor', 'building', 'effect', 'terrain')),
      asset_id varchar,
      effect_type text,
      terrain_key text,
      x_pct real NOT NULL DEFAULT 0.5 CHECK (x_pct BETWEEN 0 AND 1),
      y_pct real NOT NULL DEFAULT 0.5 CHECK (y_pct BETWEEN 0 AND 1),
      size integer NOT NULL DEFAULT 100 CHECK (size BETWEEN 1 AND 1000),
      flipped boolean NOT NULL DEFAULT false,
      layer integer NOT NULL DEFAULT 0,
      decor_effects jsonb NOT NULL DEFAULT '[]'::jsonb,
      is_water_source boolean NOT NULL DEFAULT false,
      is_shop boolean NOT NULL DEFAULT false,
      shop_item_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
      shop_item_placements jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_at timestamp NOT NULL DEFAULT now(),
      CONSTRAINT world_scene_placements_asset_fk FOREIGN KEY (asset_id, world_id)
        REFERENCES world_scene_assets (id, world_id) ON DELETE RESTRICT,
      CONSTRAINT world_scene_placements_id_world_unique UNIQUE (id, world_id),
      CONSTRAINT world_scene_placements_kind_asset_check CHECK (
        (kind IN ('decor','building') AND asset_id IS NOT NULL AND effect_type IS NULL AND terrain_key IS NULL)
        OR (kind IN ('effect','terrain') AND asset_id IS NULL AND effect_type IS NOT NULL)
      )
    );
    ALTER TABLE world_scene_placements ADD COLUMN IF NOT EXISTS effect_color text;
    ALTER TABLE world_scene_placements ADD COLUMN IF NOT EXISTS mini_pet_id varchar REFERENCES shop_items(id) ON DELETE CASCADE;
    ALTER TABLE world_scene_placements ADD COLUMN IF NOT EXISTS idle_animation text CHECK (idle_animation IS NULL OR (kind IN ('npc', 'mini_pet') AND idle_animation IN ('breath', 'float')));
    CREATE INDEX IF NOT EXISTS world_scene_placements_mini_pet_idx ON world_scene_placements (mini_pet_id) WHERE mini_pet_id IS NOT NULL;
    -- Existing placements keep their original orientation; only admin artwork can rotate.
    ALTER TABLE world_scene_placements ADD COLUMN IF NOT EXISTS rotation integer NOT NULL DEFAULT 0
      CHECK (rotation BETWEEN 0 AND 359);
    -- Additive shared decor-type role across placements of one world asset; existing drafts remain barriers.
    ALTER TABLE world_scene_placements ADD COLUMN IF NOT EXISTS decor_surface text NOT NULL DEFAULT 'barrier'
      CHECK (decor_surface IN ('barrier', 'grass', 'ground', 'fence', 'archway'));
    -- Upgrade only the old world-role CHECK. Existing values, IDs and artwork
    -- remain unchanged; Pet Park retains its own three-role constraint.
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'world_scene_placements'::regclass
          AND conname = 'world_scene_placements_decor_surface_check'
          AND position('archway' in pg_get_constraintdef(oid)) = 0
      ) THEN
        ALTER TABLE world_scene_placements
          DROP CONSTRAINT world_scene_placements_decor_surface_check;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'world_scene_placements'::regclass
          AND conname = 'world_scene_placements_decor_surface_check'
      ) THEN
        ALTER TABLE world_scene_placements ADD CONSTRAINT world_scene_placements_decor_surface_check
          CHECK (decor_surface IN ('barrier', 'grass', 'ground', 'fence', 'archway'));
      END IF;
    END $$;
    -- Existing saved buildings retain their positions and receive the prior 35% appearance.
    ALTER TABLE world_scene_placements
      ADD COLUMN IF NOT EXISTS interior_darkness integer NOT NULL DEFAULT 35;
    ALTER TABLE world_scene_placements
      ADD COLUMN IF NOT EXISTS interior_night_darkness integer;
    ALTER TABLE world_scene_placements
      ADD COLUMN IF NOT EXISTS shop_item_placements jsonb NOT NULL DEFAULT '[]'::jsonb;
    -- Optional link to an original world-location page. No legacy data is
    -- copied or changed; deletion of that page safely clears this link.
    ALTER TABLE world_scene_placements
      ADD COLUMN IF NOT EXISTS legacy_location_id varchar;
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'world_scene_placements_legacy_location_fk'
      ) THEN
        ALTER TABLE world_scene_placements
          ADD CONSTRAINT world_scene_placements_legacy_location_fk
          FOREIGN KEY (legacy_location_id)
          REFERENCES world_locations(id) ON DELETE SET NULL;
      END IF;
    END $$;
    -- NPC placements are private world-scoped references to the existing catalog.
    ALTER TABLE world_scene_placements ADD COLUMN IF NOT EXISTS npc_id varchar;
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'world_scene_placements_npc_fk') THEN
        ALTER TABLE world_scene_placements ADD CONSTRAINT world_scene_placements_npc_fk
          FOREIGN KEY (npc_id) REFERENCES shop_items(id) ON DELETE CASCADE;
      END IF;
      -- Upgrade only old checks, preserving all existing placements.
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'world_scene_placements_kind_check'
          AND position('mini_pet' in pg_get_constraintdef(oid)) > 0
      ) THEN
        ALTER TABLE world_scene_placements DROP CONSTRAINT IF EXISTS world_scene_placements_kind_check;
        ALTER TABLE world_scene_placements ADD CONSTRAINT world_scene_placements_kind_check
          CHECK (kind IN ('decor', 'building', 'effect', 'terrain', 'npc', 'mini_pet'));
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'world_scene_placements_kind_asset_check'
          AND position('mini_pet' in pg_get_constraintdef(oid)) > 0
      ) THEN
        ALTER TABLE world_scene_placements DROP CONSTRAINT IF EXISTS world_scene_placements_kind_asset_check;
        ALTER TABLE world_scene_placements ADD CONSTRAINT world_scene_placements_kind_asset_check CHECK (
          (kind IN ('decor','building') AND asset_id IS NOT NULL
            AND effect_type IS NULL AND terrain_key IS NULL AND npc_id IS NULL AND mini_pet_id IS NULL)
          OR (kind IN ('effect','terrain') AND asset_id IS NULL
            AND effect_type IS NOT NULL AND npc_id IS NULL AND mini_pet_id IS NULL)
          OR (kind = 'npc' AND asset_id IS NULL
            AND effect_type IS NULL AND terrain_key IS NULL AND npc_id IS NOT NULL AND mini_pet_id IS NULL)
          OR (kind = 'mini_pet' AND asset_id IS NULL
            AND effect_type IS NULL AND terrain_key IS NULL AND npc_id IS NULL AND mini_pet_id IS NOT NULL)
        );
      END IF;
    END $$;
    CREATE INDEX IF NOT EXISTS world_scene_placements_npc_idx
      ON world_scene_placements (npc_id) WHERE npc_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS world_scene_placements_legacy_location_idx
      ON world_scene_placements (legacy_location_id)
      WHERE legacy_location_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS world_scene_placements_world_idx ON world_scene_placements (world_id);
    CREATE UNIQUE INDEX IF NOT EXISTS world_scene_terrain_cell_unique
      ON world_scene_placements (world_id, terrain_key) WHERE terrain_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS world_scene_interior_items (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      world_id text NOT NULL,
      building_id varchar NOT NULL,
      kind text NOT NULL CHECK (kind IN ('decor','effect')),
      asset_id varchar,
      effect_type text,
      x_pct real NOT NULL CHECK (x_pct BETWEEN 0 AND 1),
      y_pct real NOT NULL CHECK (y_pct BETWEEN 0 AND 1),
      size integer NOT NULL CHECK (size BETWEEN 1 AND 1000),
      flipped boolean NOT NULL DEFAULT false,
      created_at timestamp NOT NULL DEFAULT now(),
      CONSTRAINT world_scene_interior_building_fk FOREIGN KEY (building_id, world_id)
        REFERENCES world_scene_placements (id, world_id) ON DELETE CASCADE,
      CONSTRAINT world_scene_interior_asset_fk FOREIGN KEY (asset_id, world_id)
        REFERENCES world_scene_assets (id, world_id) ON DELETE RESTRICT,
      CONSTRAINT world_scene_interior_kind_check CHECK (
        (kind = 'decor' AND asset_id IS NOT NULL AND effect_type IS NULL)
        OR (kind = 'effect' AND asset_id IS NULL AND effect_type IS NOT NULL)
      )
    );
    -- Existing interior lamps keep their original appearance when no color is saved.
    ALTER TABLE world_scene_interior_items ADD COLUMN IF NOT EXISTS effect_color text;
    ALTER TABLE world_scene_interior_items ADD COLUMN IF NOT EXISTS rotation integer NOT NULL DEFAULT 0
      CHECK (rotation BETWEEN 0 AND 359);
    CREATE INDEX IF NOT EXISTS world_scene_interior_building_idx
      ON world_scene_interior_items (world_id, building_id);
  `);
}
