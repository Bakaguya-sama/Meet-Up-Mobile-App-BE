import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddActivityTaxonomy1792350000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE activity_tags
        ADD COLUMN parent_activity_tag_id smallint REFERENCES activity_tags(id),
        ADD COLUMN aliases text[] NOT NULL DEFAULT '{}',
        ADD COLUMN e1_only boolean NOT NULL DEFAULT false;
      ALTER TABLE recommendation_candidates ADD COLUMN taxonomy_evidence jsonb;
      INSERT INTO activity_tags (id, code, display_name, is_active, parent_activity_tag_id, aliases, e1_only)
      VALUES
        (20, 'food_noodles', 'Quán mì', true, 1, ARRAY['mì', 'quán mì'], true),
        (21, 'food_hot_pot', 'Quán lẩu', true, 1, ARRAY['lẩu', 'quán lẩu'], true),
        (22, 'food_family', 'Nhà hàng gia đình', true, 1, ARRAY['quán cơm gia đình'], true),
        (23, 'dessert', 'Tráng miệng', true, NULL, ARRAY['đồ ngọt'], true),
        (24, 'dessert_ice_cream', 'Quán kem', true, 23, ARRAY['kem'], true),
        (25, 'dessert_bakery', 'Tiệm bánh', true, 23, ARRAY['bánh ngọt'], true),
        (26, 'bar', 'Quán bar', true, NULL, ARRAY['bar'], true),
        (27, 'culture', 'Văn hóa', false, NULL, ARRAY[]::text[], true),
        (28, 'culture_museum', 'Bảo tàng', false, 27, ARRAY['bảo tàng'], true),
        (29, 'culture_gallery', 'Phòng tranh', false, 27, ARRAY['triển lãm tranh'], true),
        (30, 'entertainment_bowling', 'Bowling', false, 6, ARRAY['bowling'], true),
        (31, 'entertainment_karaoke', 'Karaoke', false, 6, ARRAY['karaoke'], true);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE activity_tags, user_preference_tags, meetup_participant_preferences, recommendation_candidates IN SHARE ROW EXCLUSIVE MODE;
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM user_preference_tags WHERE activity_tag_id BETWEEN 20 AND 31
          UNION ALL
          SELECT 1 FROM meetup_participant_preferences WHERE activity_tag_id BETWEEN 20 AND 31
        ) OR EXISTS (
          SELECT 1 FROM recommendation_candidates WHERE taxonomy_evidence IS NOT NULL
        ) THEN
          RAISE EXCEPTION 'Use the E1a flag to roll back while E1a preference or candidate data exists';
        END IF;
      END $$;
      ALTER TABLE recommendation_candidates DROP COLUMN taxonomy_evidence;
      DELETE FROM activity_tags WHERE id BETWEEN 20 AND 31 AND e1_only;
      ALTER TABLE activity_tags DROP COLUMN e1_only, DROP COLUMN aliases,
        DROP COLUMN parent_activity_tag_id;
    `);
  }
}
