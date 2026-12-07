import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('meetup_time_options')
export class MeetupTimeOptionEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('uuid', { name: 'poll_id' }) pollId: string;
  @Column('timestamptz', { name: 'scheduled_at' }) scheduledAt: Date;
}
