import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('meetup_time_polls')
export class MeetupTimePollEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('uuid', { name: 'meetup_id' }) meetupId: string;
  @Column('integer', { name: 'collection_cycle', default: 1 })
  collectionCycle: number;
  @Column('uuid', { name: 'start_request_id', nullable: true }) startRequestId:
    string | null;
  @Column('varchar', { name: 'start_request_hash', length: 64, nullable: true })
  startRequestHash: string | null;
  @Column('timestamptz', { name: 'deadline_at' }) deadlineAt: Date;
  @Column('uuid', { name: 'chosen_option_id', nullable: true }) chosenOptionId:
    string | null;
  @Column('timestamptz', { name: 'closed_at', nullable: true })
  closedAt: Date | null;
  @Column('varchar', {
    name: 'finalization_request_hash',
    length: 64,
    nullable: true,
  })
  finalizationRequestHash: string | null;
}
