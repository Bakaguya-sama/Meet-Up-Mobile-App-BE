import { createHash } from 'node:crypto';
import { MeetupError } from '../../domain/errors/meetup.error';
import type { MeetupState } from '../../domain/aggregates/meetup.aggregate';
import type { ProfilePreferenceFallbackPort } from '../ports/profile-preference-fallback.port';
import { resolveMeetupPreferences } from './resolve-meetup-preferences';

export function recommendationPreferenceFingerprint(
  members: ReadonlyArray<{
    participantId: string;
    tags: ReadonlyArray<{ tagCode: string; level: string; source: string }>;
  }>,
): string {
  const entries = members
    .map(
      ({ participantId, tags }) =>
        [
          participantId.toLowerCase(),
          tags
            .map(({ tagCode, level, source }) => [tagCode, level, source])
            .sort((a, b) => a[0].localeCompare(b[0])),
        ] as const,
    )
    .sort((a, b) => a[0].localeCompare(b[0]));
  return createHash('sha256')
    .update(JSON.stringify(['preference-v1', entries]))
    .digest('hex');
}

export async function assertRecommendationPreferences(
  expected: string | null | undefined,
  state: MeetupState,
  fallback: ProfilePreferenceFallbackPort,
): Promise<void> {
  const check = async () => {
    const activeTags = await fallback.getActiveTags();
    const members = await Promise.all(
      state.participants
        .filter((p) => p.status === 'accepted')
        .map(async (p) => ({
          participantId: p.id,
          ...(await resolveMeetupPreferences(p, activeTags, fallback)),
        })),
    );
    if (recommendationPreferenceFingerprint(members) !== expected) {
      throw new MeetupError(
        'RECOMMENDATION_STALE_CONTEXT',
        'Recommendation preferences or membership changed; request a new run',
      );
    }
  };
  if (!expected)
    throw new MeetupError(
      'RECOMMENDATION_STALE_CONTEXT',
      'Recommendation input snapshot is unavailable; request a new run',
    );
  if (fallback.withStablePreferences)
    await fallback.withStablePreferences(check);
  else await check();
}
