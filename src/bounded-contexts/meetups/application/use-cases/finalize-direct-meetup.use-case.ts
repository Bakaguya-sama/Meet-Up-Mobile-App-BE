import { toMeetupDetail } from '../dto/meetup-response.dto';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';

export class FinalizeDirectMeetupUseCase {
  constructor(private readonly store: MeetupStorePort) {}

  async execute(actorId: string, meetupId: string) {
    actorId = actorId.toLowerCase();
    const state = await this.store.updateLocked(
      meetupId.toLowerCase(),
      (meetup) =>
        meetup.finalizeDirect(actorId, new Date()) ? undefined : false,
    );
    return toMeetupDetail(state, actorId);
  }
}
