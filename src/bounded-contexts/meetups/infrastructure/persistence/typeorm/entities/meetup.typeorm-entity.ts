import type {
  PlaceSelectionMode,
  SelectedPlace,
} from '../../../../domain/value-objects/selected-place';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { MEETUP_STATUSES } from '../../../../domain/aggregates/meetup.aggregate';
import type {
  MeetupState,
  MeetupStatus,
  RecommendationMode,
} from '../../../../domain/aggregates/meetup.aggregate';

@Entity('meetup_sessions')
@Index('idx_meetups_organizer_status', ['organizerId', 'status'])
@Index('idx_meetups_schedule_status', ['scheduledAt', 'status'])
@Check('chk_meetups_radius', 'search_radius_m BETWEEN 100 AND 50000')
@Check('chk_meetups_deadline', 'invitation_deadline_at <= scheduled_at')
@Check('chk_meetups_mode', "recommendation_mode = 'balanced'")
@Check(
  'chk_meetups_closed_at',
  "(status = 'cancelled') = (cancelled_at IS NOT NULL) AND (status = 'finished') = (finished_at IS NOT NULL)",
)
export class MeetupEntity implements Omit<MeetupState, 'participants'> {
  @Column('varchar', { name: 'preference_collection_status' })
  preferenceCollectionStatus: 'COLLECTING' | 'LOCKED';
  @Column('integer', { name: 'preference_round' }) preferenceRound: number;
  @Column('uuid', { name: 'active_recommendation_run_id', nullable: true })
  activeRecommendationRunId: string | null;

  @PrimaryColumn('uuid') id: string;
  @Column('uuid', { name: 'organizer_id' }) organizerId: string;
  @Column('varchar', { length: 150 }) title: string;
  @Column('varchar', { length: 1000, nullable: true }) description:
    string | null;
  @Column('timestamptz', { name: 'scheduled_at', nullable: true })
  scheduledAt: Date | null;
  @Column('integer', { name: 'schedule_revision', default: 0 })
  scheduleRevision: number;
  @Column('integer', { name: 'collection_cycle', default: 1 })
  collectionCycle: number;
  @Column('timestamptz', { name: 'preference_deadline_at', nullable: true })
  preferenceDeadlineAt: Date | null;
  @Column('timestamptz', { name: 'preference_closed_at', nullable: true })
  preferenceClosedAt: Date | null;
  @Column('timestamptz', { name: 'invitation_deadline_at' })
  invitationDeadlineAt: Date;
  @Column('timestamptz', { name: 'vote_deadline_at', nullable: true })
  voteDeadlineAt: Date | null;
  @Column('uuid', { name: 'chosen_recommendation_place_id', nullable: true })
  chosenRecommendationPlaceId: string | null;
  @Column('uuid', { name: 'chosen_run_id', nullable: true })
  chosenRunId: string | null;
  @Column('uuid', { name: 'chosen_by_id', nullable: true })
  chosenById: string | null;
  @Column('timestamptz', { name: 'chosen_at', nullable: true })
  chosenAt: Date | null;
  @Column('integer', { name: 'search_radius_m', nullable: true })
  searchRadiusM: number | null;
  @Column('varchar', { name: 'place_type', length: 100, nullable: true })
  placeType: string | null;
  @Column('varchar', {
    name: 'place_selection_mode',
    length: 20,
    default: 'RECOMMENDATION',
  })
  placeSelectionMode: PlaceSelectionMode;
  @Column('jsonb', { name: 'direct_place', nullable: true })
  directPlace: SelectedPlace | null;
  @Column('varchar', {
    name: 'recommendation_mode',
    length: 30,
    default: 'balanced',
  })
  recommendationMode: RecommendationMode;
  @Column('enum', {
    enum: [...MEETUP_STATUSES],
    enumName: 'meetup_status',
    default: 'inviting',
  })
  status: MeetupStatus;
  @Column('timestamptz', { name: 'cancelled_at', nullable: true })
  cancelledAt: Date | null;
  @Column('timestamptz', { name: 'finished_at', nullable: true })
  finishedAt: Date | null;
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
  @Column('timestamptz', { name: 'updated_at' }) updatedAt: Date;
}
