import type { RecommendationHistoryReader } from '../../../recommendations/application/public/recommendation-history-reader';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import { ListMeetupHistoryQuery } from './list-meetup-history.query';
import { ListMeetupsQuery } from './list-meetups.query';

describe('ListMeetupHistoryQuery', () => {
  it('forwards optional query/placeTypes filters and maps placeType in history items', async () => {
    const scheduledAt = new Date('2026-12-01T10:00:00.000Z');
    const finishedAt = new Date('2026-12-01T12:00:00.000Z');
    const meetups = {
      listFinishedHistory: jest.fn().mockResolvedValue({
        items: [
          {
            id: 'meetup-1',
            title: 'Coffee Catchup',
            description: null,
            placeType: 'cafe',
            scheduledAt,
            finishedAt,
            chosenRunId: 'run-1',
            chosenRecommendationPlaceId: 'place-1',
          },
        ],
        total: 1,
      }),
    } as unknown as jest.Mocked<MeetupStorePort>;
    const recommendationHistory: jest.Mocked<RecommendationHistoryReader> = {
      getSelectedPlaceSnapshots: jest.fn().mockResolvedValue([
        {
          meetupId: 'meetup-1',
          runId: 'run-1',
          recommendationPlaceId: 'place-1',
          canonicalCandidateKey: 'google-places:abc',
          provider: 'google-places',
          providerPlaceId: 'abc',
          name: 'The Coffee House',
        },
      ]),
    };

    const result = await new ListMeetupHistoryQuery(
      meetups,
      recommendationHistory,
    ).execute('ALICE-ID', 0, 20, {
      query: 'Coffee',
      placeTypes: ['cafe', 'bar'],
    });

    expect(meetups.listFinishedHistory.mock.calls).toEqual([
      [
        {
          actorId: 'alice-id',
          offset: 0,
          limit: 20,
          query: 'Coffee',
          placeTypes: ['cafe', 'bar'],
        },
      ],
    ]);
    expect(result).toEqual({
      items: [
        {
          meetupId: 'meetup-1',
          title: 'Coffee Catchup',
          description: null,
          placeType: 'cafe',
          placeSelectionMode: 'RECOMMENDATION',
          scheduledAt: scheduledAt.toISOString(),
          finishedAt: finishedAt.toISOString(),
          selectedPlace: {
            recommendationPlaceId: 'place-1',
            canonicalCandidateKey: 'google-places:abc',
            provider: 'google-places',
            providerPlaceId: 'abc',
            placeId: 'abc',
            name: 'The Coffee House',
          },
        },
      ],
      total: 1,
      offset: 0,
      limit: 20,
    });
  });
});

describe('ListMeetupsQuery', () => {
  it('forwards optional query and placeTypes filters to listVisible', async () => {
    const meetups = {
      listVisible: jest.fn().mockResolvedValue({
        items: [],
        total: 0,
      }),
    } as unknown as jest.Mocked<MeetupStorePort>;

    const result = await new ListMeetupsQuery(meetups).execute(
      'ALICE-ID',
      0,
      10,
      {
        query: 'Bar',
        placeTypes: ['bar', 'cafe'],
      },
    );

    expect(meetups.listVisible.mock.calls).toEqual([
      [
        {
          actorId: 'alice-id',
          offset: 0,
          limit: 10,
          query: 'Bar',
          placeTypes: ['bar', 'cafe'],
        },
      ],
    ]);
    expect(result).toEqual({ items: [], total: 0, offset: 0, limit: 10 });
  });
});
