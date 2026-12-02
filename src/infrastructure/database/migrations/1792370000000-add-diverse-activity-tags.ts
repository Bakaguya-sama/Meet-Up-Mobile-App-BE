import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDiverseActivityTags1792370000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE activity_tags ADD COLUMN diverse_only boolean NOT NULL DEFAULT false;
      INSERT INTO activity_tags (id, code, display_name, parent_activity_tag_id, aliases, is_active, e1_only, diverse_only)
      VALUES
        (32, 'sports', 'Thể thao', NULL, ARRAY['chơi thể thao'], true, true, true),
        (33, 'live_music', 'Nhạc sống', NULL, ARRAY['nhạc live', 'đi nghe nhạc'], true, true, true),
        (34, 'food_bbq', 'Đồ nướng', 1, ARRAY['BBQ', 'quán nướng'], true, true, true),
        (35, 'food_buffet', 'Buffet', 1, ARRAY['ăn buffet'], true, true, true),
        (36, 'food_pizza', 'Pizza', 1, ARRAY['bánh pizza'], true, true, true),
        (37, 'food_sushi', 'Sushi', 1, ARRAY['quán sushi'], true, true, true),
        (38, 'food_seafood', 'Hải sản', 1, ARRAY['quán hải sản'], true, true, true),
        (39, 'food_vegetarian', 'Đồ chay', 1, ARRAY['ăn chay', 'thuần chay'], true, true, true),
        (40, 'coffee_tea_house', 'Quán trà', 2, ARRAY['trà quán', 'thưởng trà'], true, true, true),
        (41, 'coffee_cat_cafe', 'Cà phê mèo', 2, ARRAY['cafe mèo'], true, true, true),
        (42, 'park_botanical', 'Vườn thực vật', 5, ARRAY['vườn bách thảo'], true, true, true),
        (43, 'entertainment_arcade', 'Khu trò chơi điện tử', 6, ARRAY['arcade', 'khu game'], true, true, true),
        (44, 'dessert_cake_shop', 'Tiệm bánh ngọt', 23, ARRAY['quán bánh ngọt'], true, true, true),
        (45, 'mall_flea_market', 'Chợ đồ cũ', 4, ARRAY['chợ phiên đồ cũ', 'flea market'], true, true, true),
        (46, 'sports_tennis', 'Tennis', 32, ARRAY['quần vợt', 'sân tennis'], true, true, true),
        (47, 'sports_swimming', 'Bơi lội', 32, ARRAY['hồ bơi', 'bể bơi'], true, true, true);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE activity_tags, user_preference_tags, meetup_participant_preferences IN SHARE ROW EXCLUSIVE MODE;
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM user_preference_tags WHERE activity_tag_id BETWEEN 32 AND 47
          UNION ALL
          SELECT 1 FROM meetup_participant_preferences WHERE activity_tag_id BETWEEN 32 AND 47
        ) THEN
          RAISE EXCEPTION 'Switch taxonomy mode to baseline instead of removing tags with saved preferences';
        END IF;
      END $$;
      DELETE FROM activity_tags WHERE id BETWEEN 32 AND 47 AND diverse_only;
      ALTER TABLE activity_tags DROP COLUMN diverse_only;
    `);
  }
}
