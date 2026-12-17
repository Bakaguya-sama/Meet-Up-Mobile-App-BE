import { type MeetupTravelMode } from '../../domain/value-objects/travel-mode';
import { assertRecommendationMode } from '../../domain/value-objects/selected-place';
import { MeetupError } from '../../domain/errors/meetup.error';
import type { PreferenceTagInput } from '../dto/meetup-request.dto';
import type { MeetupMemberPreferenceResponseDto } from '../dto/meetup-response.dto';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import type { ProfilePreferenceFallbackPort } from '../ports/profile-preference-fallback.port';
import type { PreferenceSuggestionTelemetryPort } from '../ports/preference-suggestion-telemetry.port';
import { resolveMeetupPreferences } from '../services/resolve-meetup-preferences';
import type {
  PreferenceDraftSession,
  PreferenceDraftStore,
} from '../ports/preference-draft-store.port';
import {
  draftVersion,
  memberDraftVersion,
} from '../services/preference-draft-version';

export class SetMeetupMemberPreferenceUseCase {
  constructor(
    private readonly store: MeetupStorePort,
    private readonly fallbackPort: ProfilePreferenceFallbackPort,
    private readonly telemetry?: PreferenceSuggestionTelemetryPort,
    private readonly drafts?: PreferenceDraftStore,
  ) {}

  async execute(
    actorId: string,
    meetupId: string,
    preferences: PreferenceTagInput[],
    budgetVnd?: number | null,
    aiSuggestionId?: string,
    aiSuggestionRevision?: number,
    maxTravelSeconds?: number | null,
    travelMode?: MeetupTravelMode | null,
    expectedCollectionCycle?: number,
    expectedPreferenceRound?: number,
  ): Promise<MeetupMemberPreferenceResponseDto> {
    actorId = actorId.toLowerCase();
    meetupId = meetupId.toLowerCase();
    if (
      (aiSuggestionId === undefined) !==
      (aiSuggestionRevision === undefined)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Pair aiSuggestionId with aiSuggestionRevision',
      );
    }
    const orderedPreferences = [...preferences].sort(
      (a, b) => a.activityTagId - b.activityTagId,
    );
    const payloadHash = draftVersion({
      revision: aiSuggestionRevision,
      preferences: orderedPreferences,
      budgetVnd,
      maxTravelSeconds,
      travelMode,
      expectedCollectionCycle,
      expectedPreferenceRound,
    });
    let draft: PreferenceDraftSession | null = null;
    let lease: string | null = null;
    let response!: MeetupMemberPreferenceResponseDto;
    let replayed = false;
    try {
      await this.store.updateLocked(meetupId, async (meetup, confirmations) => {
        meetup.assertVisible(actorId);
        assertRecommendationMode(meetup.snapshot().placeSelectionMode);
        meetup.assertVisible(actorId);
        if (aiSuggestionId) {
          const receipt = await confirmations.findLatest(
            actorId,
            aiSuggestionId,
          );
          if (receipt?.suggestionId === aiSuggestionId) {
            if (receipt.payloadHash !== payloadHash) {
              throw new MeetupError(
                'PREFERENCE_DRAFT_CONFLICT',
                'Confirmation payload differs from the committed request',
              );
            }
            response = receipt.response;
            replayed = true;
            return false as const;
          }
          meetup.assertCollectionCycle(
            expectedCollectionCycle,
            expectedPreferenceRound,
            true,
          );
          meetup.assertPreferenceCollectionOpen(new Date());
          try {
            lease = (await this.drafts?.acquire(aiSuggestionId)) ?? null;
            draft = lease ? await this.drafts!.load(aiSuggestionId) : null;
          } catch {
            throw new MeetupError(
              'PREFERENCE_DRAFT_UNAVAILABLE',
              'Draft confirmation is temporarily unavailable; manual input is still available',
            );
          }
          if (
            !draft ||
            draft.actorId !== actorId ||
            draft.meetupId !== meetupId ||
            draft.revision !== aiSuggestionRevision ||
            draft.mode !== 'proposal' ||
            draft.expiresAt <= Date.now()
          ) {
            throw new MeetupError(
              'PREFERENCE_DRAFT_CONFLICT',
              'Draft is expired, busy or belongs to another revision',
            );
          }
        }
        meetup.assertCollectionCycle(
          expectedCollectionCycle,
          expectedPreferenceRound,
          true,
        );
        meetup.assertPreferenceCollectionOpen(new Date());
        const apply = async () => {
          const activeTags = (await this.fallbackPort.getActiveTags()).sort(
            (a, b) => a.id - b.id,
          );
          if (draft) {
            const current = meetup.snapshot();
            const member = current.participants.find(
              (p) => p.userId === actorId,
            );
            if (
              !member ||
              draft.preferenceRound !== (current.preferenceRound ?? 1) ||
              draft.baseVersion !== memberDraftVersion(current, actorId) ||
              draft.taxonomyVersion !== draftVersion(activeTags)
            ) {
              throw new MeetupError(
                'PREFERENCE_DRAFT_STALE',
                'Preferences or meetup changed; review a new draft',
              );
            }
            const effective = await resolveMeetupPreferences(
              member,
              activeTags,
              this.fallbackPort,
            );
            if (
              draft.profileVersion !==
              draftVersion(
                effective.tags
                  .map(({ activityTagId, level }) => ({ activityTagId, level }))
                  .sort((a, b) => a.activityTagId - b.activityTagId),
              )
            ) {
              throw new MeetupError(
                'PREFERENCE_DRAFT_STALE',
                'Profile preferences changed; review a new draft',
              );
            }
          }
          const activeIds = new Set(activeTags.map((tag) => tag.id));
          const inactive = preferences.find(
            (item) => !activeIds.has(item.activityTagId),
          );
          if (inactive) {
            throw new MeetupError(
              'INVALID_INPUT',
              `Activity tag ID ${inactive.activityTagId} does not exist or is inactive`,
            );
          }
          meetup.setParticipantPreferences(
            actorId,
            preferences,
            budgetVnd,
            new Date(),
            maxTravelSeconds,
            travelMode,
          );
          const participant = meetup
            .snapshot()
            .participants.find((p) => p.userId === actorId)!;
          response = {
            meetupId,
            participantId: participant.id,
            userId: participant.userId,
            budgetVnd: participant.budgetVnd ?? null,
            ...(participant.travelMode != null || travelMode === null
              ? { travelMode: participant.travelMode ?? null }
              : {}),
            ...(participant.maxTravelSeconds != null ||
            maxTravelSeconds === null
              ? { maxTravelSeconds: participant.maxTravelSeconds ?? null }
              : {}),
            ...(await resolveMeetupPreferences(
              participant,
              activeTags,
              this.fallbackPort,
            )),
          };
          if (aiSuggestionId) {
            let renewed: boolean;
            try {
              renewed =
                lease !== null &&
                (await this.drafts!.renew(aiSuggestionId, lease));
            } catch {
              throw new MeetupError(
                'PREFERENCE_DRAFT_UNAVAILABLE',
                'Draft confirmation is temporarily unavailable',
              );
            }
            if (!draft || draft.expiresAt <= Date.now() || !renewed) {
              throw new MeetupError(
                'PREFERENCE_DRAFT_CONFLICT',
                'Draft lease or proposal expired during confirmation',
              );
            }
            await confirmations.replaceLatest({
              actorId,
              suggestionId: aiSuggestionId,
              payloadHash,
              response,
            });
          }
        };
        if (draft && this.fallbackPort.withStablePreferences)
          await this.fallbackPort.withStablePreferences(apply);
        else await apply();
      });
    } finally {
      if (aiSuggestionId && lease) {
        try {
          await this.drafts!.release(aiSuggestionId, lease);
        } catch {
          /* TTL releases the lease */
        }
      }
    }
    if (!replayed) {
      const confirmed = draft as PreferenceDraftSession | null;
      try {
        this.telemetry?.recordConfirmation({
          ...(confirmed
            ? {
                suggestionId: confirmed.id,
                revision: confirmed.revision,
                durationMs: Date.now() - confirmed.createdAt,
                editedTags:
                  draftVersion(orderedPreferences) !==
                  draftVersion(
                    [...confirmed.draft.preferences].sort(
                      (a, b) => a.activityTagId - b.activityTagId,
                    ),
                  ),
              }
            : {}),
          usedAi: confirmed !== null,
          finalTagCount: preferences.length,
        });
      } catch {
        /* telemetry is best effort */
      }
    }
    return response;
  }
}
