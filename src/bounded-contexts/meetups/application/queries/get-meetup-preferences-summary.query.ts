import { assertRecommendationMode } from '../../domain/value-objects/selected-place';
import { MeetupError } from '../../domain/errors/meetup.error';
import type { MeetupPreferencesSummaryResponseDto } from '../dto/meetup-response.dto';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import type { ProfilePreferenceFallbackPort } from '../ports/profile-preference-fallback.port';
import { resolveMeetupPreferences } from '../services/resolve-meetup-preferences';

export class GetMeetupPreferencesSummaryQuery {
  constructor(
    private readonly store: MeetupStorePort,
    private readonly fallbackPort: ProfilePreferenceFallbackPort,
  ) {}
  async execute(
    actorId: string,
    meetupId: string,
  ): Promise<MeetupPreferencesSummaryResponseDto> {
    const state = await this.store.findVisible(meetupId, actorId.toLowerCase());
    if (!state) throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    assertRecommendationMode(state.placeSelectionMode);
    const activeTags = await this.fallbackPort.getActiveTags();
    const activeParticipants = state.participants.filter((p) =>
      ['invited', 'accepted'].includes(p.status),
    );
    const participants = await Promise.all(
      activeParticipants.map(async (p) => {
        if (p.userId.toLowerCase() !== actorId.toLowerCase()) {
          return { participantId: p.id, userId: p.userId, status: p.status };
        }
        const resolved = await resolveMeetupPreferences(
          p,
          activeTags,
          this.fallbackPort,
        );
        return {
          participantId: p.id,
          userId: p.userId,
          budgetVnd: p.budgetVnd ?? null,
          ...(p.travelMode != null ? { travelMode: p.travelMode } : {}),
          ...(p.maxTravelSeconds != null
            ? { maxTravelSeconds: p.maxTravelSeconds }
            : {}),
          status: p.status,
          source: resolved.hasExplicitMeetupPreference
            ? ('meetup_input' as const)
            : ('profile_fallback' as const),
          ...resolved,
        };
      }),
    );
    return {
      meetupId: state.id,
      totalParticipants: participants.length,
      participants,
    };
  }
}
