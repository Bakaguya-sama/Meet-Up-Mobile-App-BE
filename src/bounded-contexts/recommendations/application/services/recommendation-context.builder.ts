import type { TravelMode } from '../ports/route-matrix.port';
import { recommendationPreferenceFingerprint } from '../../../meetups/application/public/meetup-preference-reader';
import { calculateAverageSearchCenter } from '../../domain/group-search-center';
import { RecommendationError } from '../../domain/recommendation.error';
import type { MeetupCandidateSearchPort } from '../ports/meetup-candidate-search.port';
import type { MeetupLocationPort } from '../ports/meetup-location.port';
import type { MeetupPreferencePort } from '../ports/meetup-preference.port';

export interface RecommendationMemberContext {
  participantId: string;
  budgetVnd: number | null;
  maxTravelSeconds?: number | null;
  latitude: number;
  longitude: number;
  travelMode: TravelMode;
  preferences: Array<{
    tagCode: string;
    level: 'high' | 'normal' | 'avoid';
    source: 'meetup_input' | 'profile_fallback';
  }>;
}

export interface RecommendationContext {
  meetupId: string;
  requestedAt: string;
  scheduledAt: string;
  members: RecommendationMemberContext[];
  acceptedMemberCount?: number;
  dispersion?: 'within_1km' | 'within_5km' | 'over_5km';
  preferenceFingerprint?: string;
  roundPreferenceSnapshot?: NonNullable<
    import('../../domain/recommendation-run').RecommendationRun['roundPreferenceSnapshot']
  >['preferences'];
  searchCenter: { latitude: number; longitude: number };
}

export class RecommendationContextBuilder {
  private readonly preferences?: MeetupPreferencePort;
  private readonly now: () => Date;

  constructor(
    private readonly meetups: MeetupCandidateSearchPort,
    private readonly locations: MeetupLocationPort,
    preferencesOrNow?: MeetupPreferencePort | (() => Date),
    now: () => Date = () => new Date(),
  ) {
    this.preferences =
      typeof preferencesOrNow === 'function' ? undefined : preferencesOrNow;
    this.now = typeof preferencesOrNow === 'function' ? preferencesOrNow : now;
  }

  async prepareLocations(actorId: string, meetupId: string) {
    const meetup = await this.meetups.getCandidateSearchContext(
      actorId.toLowerCase(),
      meetupId.toLowerCase(),
    );
    const members = uniqueMembers(meetup.acceptedMembers);
    return {
      memberKey: memberKey(members),
      values: await this.locations.getActiveLocations(
        meetupId,
        actorId.toLowerCase(),
        members.map((member) => member.userId),
      ),
    };
  }

  async build(
    actorId: string,
    meetupId: string,
    prepared?: Awaited<
      ReturnType<RecommendationContextBuilder['prepareLocations']>
    >,
    centerPolicy: 'medoid' | 'average' = 'medoid',
  ): Promise<RecommendationContext> {
    const meetup = await this.meetups.getCandidateSearchContext(
      actorId.toLowerCase(),
      meetupId.toLowerCase(),
    );
    const acceptedMembers = uniqueMembers(meetup.acceptedMembers);
    if (prepared && prepared.memberKey !== memberKey(acceptedMembers)) {
      throw new RecommendationError(
        'RECOMMENDATION_STALE_CONTEXT',
        'Membership changed while starting the run; retry',
      );
    }
    const locations =
      prepared?.values ??
      (await this.locations.getActiveLocations(
        meetup.meetupId,
        actorId.toLowerCase(),
        acceptedMembers.map((member) => member.userId),
      ));
    const effectivePreferences = this.preferences
      ? await this.preferences.getEffectivePreferences(meetup.meetupId)
      : [];
    if (this.preferences) {
      const expected = acceptedMembers
        .map((member) => member.participantId)
        .sort();
      const actual = effectivePreferences
        .map((member) => member.participantId.toLowerCase())
        .sort();
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        throw new RecommendationError(
          'RECOMMENDATION_STALE_CONTEXT',
          'Meetup membership changed; retry recommendation',
        );
      }
    }
    const preferencesByParticipant = new Map(
      effectivePreferences.map((value) => [
        value.participantId.toLowerCase(),
        {
          tags: value.tags.map((tag) => ({ ...tag })),
          budgetVnd: value.budgetVnd,
          maxTravelSeconds: value.maxTravelSeconds,
          travelMode: value.travelMode,
        },
      ]),
    );
    const locationByUserId = new Map(
      locations
        .filter(isValidCoordinate)
        .map((location) => [location.userId.toLowerCase(), location] as const),
    );
    const members = acceptedMembers
      .flatMap((member) => {
        const location = locationByUserId.get(member.userId);
        return location
          ? [
              {
                participantId: member.participantId,
                latitude: location.latitude,
                longitude: location.longitude,
                travelMode:
                  preferencesByParticipant.get(member.participantId)
                    ?.travelMode ?? 'TWO_WHEELER',
                preferences:
                  preferencesByParticipant.get(member.participantId)?.tags ??
                  [],
                maxTravelSeconds: preferencesByParticipant.get(
                  member.participantId,
                )?.maxTravelSeconds,
                budgetVnd:
                  preferencesByParticipant.get(member.participantId)
                    ?.budgetVnd ?? null,
              },
            ]
          : [];
      })
      .sort((a, b) => a.participantId.localeCompare(b.participantId));
    if (members.length < 2) {
      throw new RecommendationError(
        'INSUFFICIENT_VALID_MEMBERS',
        'At least two accepted members must share a valid current location',
      );
    }
    const requestedAt = this.now();
    const scheduledAt = meetup.scheduledAt;
    if (!scheduledAt) {
      throw new RecommendationError(
        'MEETUP_SCHEDULE_REQUIRED',
        'Confirm the meetup time before searching for places',
      );
    }
    if (
      !Number.isFinite(requestedAt.getTime()) ||
      !Number.isFinite(scheduledAt.getTime())
    ) {
      throw new RecommendationError(
        'INVALID_RECOMMENDATION_CONTEXT',
        'Meetup temporal context is invalid',
      );
    }
    const searchCenter =
      centerPolicy === 'average'
        ? calculateAverageSearchCenter(members)
        : medoid(members);
    const farthestKm =
      Math.max(...members.map((member) => haversine(member, searchCenter))) /
      1000;
    return {
      meetupId: meetup.meetupId,
      acceptedMemberCount: acceptedMembers.length,
      dispersion:
        farthestKm <= 1
          ? 'within_1km'
          : farthestKm <= 5
            ? 'within_5km'
            : 'over_5km',
      requestedAt: requestedAt.toISOString(),
      scheduledAt: scheduledAt.toISOString(),
      members,
      roundPreferenceSnapshot: effectivePreferences.map(
        ({ participantId, tags, maxTravelSeconds, travelMode }) => ({
          participantId,
          tags,
          maxTravelSeconds,
          declaredTravelMode: travelMode ?? null,
          effectiveTravelMode: travelMode ?? 'TWO_WHEELER',
        }),
      ),
      preferenceFingerprint: this.preferences
        ? recommendationPreferenceFingerprint(effectivePreferences)
        : undefined,
      searchCenter,
    };
  }
}

function memberKey(members: Array<{ participantId: string; userId: string }>) {
  return JSON.stringify(
    members
      .map(({ participantId, userId }) => [participantId, userId])
      .sort((a, b) => a[0].localeCompare(b[0])),
  );
}

function uniqueMembers(
  members: Array<{ participantId: string; userId: string }>,
) {
  const byParticipant = new Map<
    string,
    { participantId: string; userId: string }
  >();
  for (const member of members) {
    const participantId = member.participantId.toLowerCase();
    if (!byParticipant.has(participantId)) {
      byParticipant.set(participantId, {
        participantId,
        userId: member.userId.toLowerCase(),
      });
    }
  }
  return [...byParticipant.values()];
}

function isValidCoordinate(location: {
  latitude: number;
  longitude: number;
}): boolean {
  return (
    Number.isFinite(location.latitude) &&
    location.latitude >= -90 &&
    location.latitude <= 90 &&
    Number.isFinite(location.longitude) &&
    location.longitude >= -180 &&
    location.longitude <= 180
  );
}

function medoid(members: RecommendationMemberContext[]) {
  return members
    .map((candidate) => ({
      candidate,
      total: members.reduce(
        (sum, member) => sum + haversine(candidate, member),
        0,
      ),
    }))
    .sort(
      (a, b) =>
        a.total - b.total ||
        a.candidate.participantId.localeCompare(b.candidate.participantId),
    )[0].candidate;
}

function haversine(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const radians = Math.PI / 180;
  const latitudeDelta = (b.latitude - a.latitude) * radians;
  const longitudeDelta = (b.longitude - a.longitude) * radians;
  const value =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(a.latitude * radians) *
      Math.cos(b.latitude * radians) *
      Math.sin(longitudeDelta / 2) ** 2;
  const clamped = Math.min(1, Math.max(0, value));
  return 2 * 6_371_000 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
}
