import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('meetup_time_polls')
export class MeetupTimePollEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('uuid', { name: 'meetup_id' }) meetupId: string;
  @Column('timestamptz', { name: 'deadline_at' }) deadlineAt: Date;
}
