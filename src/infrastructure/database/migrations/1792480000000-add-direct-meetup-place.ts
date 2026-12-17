import type { MigrationInterface, QueryRunner } from 'typeorm';

const recommendationFinalizedFields = `
  (chosen_recommendation_place_id IS NOT NULL AND chosen_run_id IS NOT NULL AND
   chosen_by_id IS NOT NULL AND chosen_at IS NOT NULL) OR
  (chosen_recommendation_place_id IS NULL AND chosen_run_id IS NULL AND
   chosen_by_id IS NULL AND chosen_at IS NULL)
`;

export class AddDirectMeetupPlace1792480000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE meetup_sessions
        ADD COLUMN place_selection_mode varchar(20) NOT NULL DEFAULT 'RECOMMENDATION',
        ADD COLUMN direct_place jsonb,
        ALTER COLUMN search_radius_m DROP NOT NULL,
        ALTER COLUMN place_type DROP NOT NULL,
        DROP CONSTRAINT chk_meetups_finalized_fields,
        DROP CONSTRAINT chk_meetups_selected_has_place,
        ADD CONSTRAINT chk_meetups_place_selection CHECK (
          (place_selection_mode = 'RECOMMENDATION' AND direct_place IS NULL AND
           search_radius_m IS NOT NULL AND place_type IS NOT NULL) OR
          (place_selection_mode = 'DIRECT' AND direct_place IS NOT NULL AND
           jsonb_typeof(direct_place) = 'object' AND
           (direct_place->>'provider' = 'GOOGLE_PLACES') IS TRUE AND
           jsonb_typeof(direct_place->'placeId') IS NOT DISTINCT FROM 'string' AND
           (direct_place->>'placeId' ~ '^[A-Za-z0-9_-]+$') IS TRUE AND
           char_length(direct_place->>'placeId') <= 300 AND
           search_radius_m IS NULL AND place_type IS NULL AND
           preference_deadline_at IS NULL AND vote_deadline_at IS NULL AND
           active_recommendation_run_id IS NULL)
        ),
        ADD CONSTRAINT chk_meetups_finalized_fields CHECK (
          (place_selection_mode = 'RECOMMENDATION' AND (${recommendationFinalizedFields})) OR
          (place_selection_mode = 'DIRECT' AND chosen_run_id IS NULL AND
           chosen_recommendation_place_id IS NULL AND
           (chosen_by_id IS NULL) = (chosen_at IS NULL))
        ),
        ADD CONSTRAINT chk_meetups_selected_has_place CHECK (
          status <> 'selected' OR
          (place_selection_mode = 'RECOMMENDATION' AND chosen_recommendation_place_id IS NOT NULL) OR
          (place_selection_mode = 'DIRECT' AND direct_place IS NOT NULL AND chosen_at IS NOT NULL AND scheduled_at IS NOT NULL)
        )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM meetup_sessions WHERE place_selection_mode = 'DIRECT') THEN
          RAISE EXCEPTION 'Cannot revert direct place migration while direct meetups exist';
        END IF;
      END $$;
      ALTER TABLE meetup_sessions
        DROP CONSTRAINT chk_meetups_place_selection,
        DROP CONSTRAINT chk_meetups_finalized_fields,
        DROP CONSTRAINT chk_meetups_selected_has_place,
        DROP COLUMN direct_place,
        DROP COLUMN place_selection_mode,
        ALTER COLUMN search_radius_m SET NOT NULL,
        ALTER COLUMN place_type SET NOT NULL,
        ADD CONSTRAINT chk_meetups_finalized_fields CHECK (${recommendationFinalizedFields}),
        ADD CONSTRAINT chk_meetups_selected_has_place CHECK (status <> 'selected' OR chosen_recommendation_place_id IS NOT NULL)
    `);
  }
}
