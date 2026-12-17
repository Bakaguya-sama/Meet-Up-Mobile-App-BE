import { ThrottlerModule } from '@nestjs/throttler';
import {
  PLACE_DIRECTORY,
  type PlaceDirectoryPort,
} from './application/ports/place-directory.port';
import { GooglePlaceDirectoryAdapter } from './infrastructure/adapters/google-place-directory.adapter';
import { ChangeMeetupSelectedPlaceUseCase } from './application/use-cases/change-meetup-selected-place.use-case';
import { FinalizeDirectMeetupUseCase } from './application/use-cases/finalize-direct-meetup.use-case';
import { DirectMeetupsController } from './presentation/http/direct-meetups.controller';
import { PlacesController } from './presentation/http/places.controller';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { FriendsModule } from '../friends/friends.module';
import { RecommendationVotingModule } from '../recommendations/recommendation-voting.module';
import { RecommendationHistoryModule } from '../recommendations/recommendation-history.module';
import { RecommendationHistoryReader } from '../recommendations/application/public/recommendation-history-reader';
import { RecommendationVotingReader } from '../recommendations/application/public/recommendation-voting-reader';
import { MEETUP_STORE } from './application/ports/persistence/meetup-store.port';
import type { MeetupStorePort } from './application/ports/persistence/meetup-store.port';
import { INVITEE_ELIGIBILITY } from './application/ports/invitee-eligibility.port';
import type { InviteeEligibilityPort } from './application/ports/invitee-eligibility.port';
import { PROFILE_PREFERENCE_FALLBACK } from './application/ports/profile-preference-fallback.port';
import type { ProfilePreferenceFallbackPort } from './application/ports/profile-preference-fallback.port';
import { MeetupMembershipReader } from './application/public/meetup-membership-reader';
import { MeetupPreferenceRounds } from './application/public/meetup-preference-rounds';
import { MeetupCandidateSearchReader } from './application/public/meetup-candidate-search-reader';
import { MeetupPreferenceReader } from './application/public/meetup-preference-reader';
import { MeetupScheduleReader } from './application/public/meetup-schedule-reader';
import { MeetupVoteReader } from './application/public/meetup-vote-reader';
import { GetMeetupDetailQuery } from './application/queries/get-meetup-detail.query';
import { ListMeetupsQuery } from './application/queries/list-meetups.query';
import { GetMeetupPreferencesSummaryQuery } from './application/queries/get-meetup-preferences-summary.query';
import { ReplaceTimePollVotesUseCase } from './application/use-cases/replace-time-poll-votes.use-case';
import { FinalizeTimePollUseCase } from './application/use-cases/finalize-time-poll.use-case';
import { ClosePreferenceCollectionEarlyUseCase } from './application/use-cases/close-preference-collection-early.use-case';
import { ChangeMeetupScheduleUseCase } from './application/use-cases/change-meetup-schedule.use-case';
import { StartNewMeetupCollectionUseCase } from './application/use-cases/start-new-meetup-collection.use-case';
import { MeetupSchedulingController } from './presentation/http/meetup-scheduling.controller';
import { CreateMeetupUseCase } from './application/use-cases/create-meetup.use-case';
import { UpdateMeetupUseCase } from './application/use-cases/update-meetup.use-case';
import { InviteParticipantsUseCase } from './application/use-cases/invite-participants.use-case';
import { RespondInvitationUseCase } from './application/use-cases/respond-invitation.use-case';
import { LeaveMeetupUseCase } from './application/use-cases/leave-meetup.use-case';
import { RemoveParticipantUseCase } from './application/use-cases/remove-participant.use-case';
import { CancelMeetupUseCase } from './application/use-cases/cancel-meetup.use-case';
import { FinishMeetupUseCase } from './application/use-cases/finish-meetup.use-case';
import { SetMeetupMemberPreferenceUseCase } from './application/use-cases/set-meetup-member-preference.use-case';
import { GetMeetupMemberPreferenceUseCase } from './application/use-cases/get-meetup-member-preference.use-case';
import { MEETUP_INVITE_LINK_STORE } from './application/ports/persistence/meetup-invite-link-store.port';
import type { MeetupInviteLinkStorePort } from './application/ports/persistence/meetup-invite-link-store.port';
import { AcceptMeetupInviteLinkUseCase } from './application/use-cases/accept-meetup-invite-link.use-case';
import { CreateMeetupInviteLinkUseCase } from './application/use-cases/create-meetup-invite-link.use-case';
import { PreviewMeetupInviteLinkUseCase } from './application/use-cases/preview-meetup-invite-link.use-case';
import { RevokeMeetupInviteLinkUseCase } from './application/use-cases/revoke-meetup-invite-link.use-case';
import { InviteeEligibilityAdapter } from './infrastructure/adapters/invitee-eligibility.adapter';
import { ProfilePreferenceFallbackAdapter } from './infrastructure/adapters/profile-preference-fallback.adapter';
import { TypeOrmMeetupPreferenceReader } from './infrastructure/adapters/meetup-preference-reader.adapter';
import { TypeOrmMeetupVoteReader } from './infrastructure/adapters/meetup-vote-reader.adapter';
import { MeetupTimePollEntity } from './infrastructure/persistence/typeorm/entities/meetup-time-poll.typeorm-entity';
import { MeetupTimeOptionEntity } from './infrastructure/persistence/typeorm/entities/meetup-time-option.typeorm-entity';
import { MeetupEntity } from './infrastructure/persistence/typeorm/entities/meetup.typeorm-entity';
import { ParticipantEntity } from './infrastructure/persistence/typeorm/entities/participant.typeorm-entity';
import { ParticipantPreferenceEntity } from './infrastructure/persistence/typeorm/entities/participant-preference.typeorm-entity';
import { MeetupInviteLinkEntity } from './infrastructure/persistence/typeorm/entities/meetup-invite-link.typeorm-entity';
import { MeetupVoteEntity } from './infrastructure/persistence/typeorm/entities/meetup-vote.typeorm-entity';
import {
  MEETUP_VOTING_UNIT_OF_WORK,
  type MeetupVotingUnitOfWork,
} from './application/ports/meetup-voting-unit-of-work.port';
import { TypeOrmMeetupVotingUnitOfWork } from './infrastructure/persistence/typeorm/typeorm-meetup-voting-unit-of-work';
import { CastMeetupVoteUseCase } from './application/use-cases/cast-meetup-vote.use-case';
import { FinalizeMeetupUseCase } from './application/use-cases/finalize-meetup.use-case';
import { VoteWinnerDomainService } from './domain/services/vote-winner.domain-service';
import { ListMeetupHistoryQuery } from './application/queries/list-meetup-history.query';
import { TypeOrmMeetupRepository } from './infrastructure/persistence/typeorm/typeorm-meetup-repository';
import { TypeOrmMeetupInviteLinkRepository } from './infrastructure/persistence/typeorm/typeorm-meetup-invite-link.repository';
import { MeetupsController } from './presentation/http/meetups.controller';
import { SuggestMeetupPreferencesUseCase } from './application/use-cases/suggest-meetup-preferences.use-case';
import { GeminiPreferenceSuggestionAdapter } from './infrastructure/adapters/gemini-preference-suggestion.adapter';
import {
  PREFERENCE_SUGGESTION_PROVIDER,
  type PreferenceSuggestionProvider,
} from './application/ports/preference-suggestion.port';
import { PREFERENCE_SUGGESTION_TELEMETRY } from './application/ports/preference-suggestion-telemetry.port';
import type { PreferenceSuggestionTelemetryPort } from './application/ports/preference-suggestion-telemetry.port';
import { MeetupPreferenceSuggestionTelemetryAdapter } from './infrastructure/adapters/meetup-preference-suggestion-telemetry.adapter';
import {
  PREFERENCE_DRAFT_STORE,
  type PreferenceDraftStore,
} from './application/ports/preference-draft-store.port';
import {
  PREFERENCE_AUDIO,
  type PreferenceAudioPort,
} from './application/ports/preference-audio.port';
import { RedisPreferenceDraftStore } from './infrastructure/adapters/redis-preference-draft.store';
import { PreferenceAudioAdapter } from './infrastructure/adapters/preference-audio.adapter';
import {
  MeetupInviteLinkAcceptController,
  MeetupInviteLinkPreviewController,
  MeetupInviteLinksController,
} from './presentation/http/meetup-invite-links.controller';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    AuthModule,
    FriendsModule,
    RecommendationVotingModule,
    RecommendationHistoryModule,
    TypeOrmModule.forFeature([
      MeetupEntity,
      MeetupTimePollEntity,
      MeetupTimeOptionEntity,
      ParticipantEntity,
      ParticipantPreferenceEntity,
      MeetupInviteLinkEntity,
      MeetupVoteEntity,
    ]),
  ],
  controllers: [
    PlacesController,
    DirectMeetupsController,
    MeetupsController,
    MeetupSchedulingController,
    MeetupInviteLinksController,
    MeetupInviteLinkPreviewController,
    MeetupInviteLinkAcceptController,
  ],
  providers: [
    {
      provide: PLACE_DIRECTORY,
      useFactory: (config: ConfigService) =>
        new GooglePlaceDirectoryAdapter(
          config.get<string>('googleMaps.apiKey') ?? '',
        ),
      inject: [ConfigService],
    },
    {
      provide: ChangeMeetupSelectedPlaceUseCase,
      useFactory: (store: MeetupStorePort, places: PlaceDirectoryPort) =>
        new ChangeMeetupSelectedPlaceUseCase(store, places),
      inject: [MEETUP_STORE, PLACE_DIRECTORY],
    },
    {
      provide: FinalizeDirectMeetupUseCase,
      useFactory: (store: MeetupStorePort) =>
        new FinalizeDirectMeetupUseCase(store),
      inject: [MEETUP_STORE],
    },
    {
      provide: GetMeetupDetailQuery,
      useFactory: (
        store: MeetupStorePort,
        history: RecommendationHistoryReader,
      ) => new GetMeetupDetailQuery(store, history),
      inject: [MEETUP_STORE, RecommendationHistoryReader],
    },
    ...[
      ReplaceTimePollVotesUseCase,
      FinalizeTimePollUseCase,
      ClosePreferenceCollectionEarlyUseCase,
      ChangeMeetupScheduleUseCase,
    ].map((useCase) => ({
      provide: useCase,
      useFactory: (store: MeetupStorePort) => new useCase(store),
      inject: [MEETUP_STORE],
    })),
    {
      provide: StartNewMeetupCollectionUseCase,
      useFactory: (
        store: MeetupStorePort,
        recommendations: RecommendationVotingReader,
        config: ConfigService,
      ) =>
        new StartNewMeetupCollectionUseCase(
          store,
          recommendations,
          config.get<boolean>('MEETUP_TIME_POLL_CREATION_ENABLED') === true,
        ),
      inject: [MEETUP_STORE, RecommendationVotingReader, ConfigService],
    },
    {
      provide: MeetupPreferenceRounds,
      useFactory: (
        store: MeetupStorePort,
        profiles: ProfilePreferenceFallbackPort,
      ) => new MeetupPreferenceRounds(store, profiles),
      inject: [MEETUP_STORE, PROFILE_PREFERENCE_FALLBACK],
    },
    { provide: PREFERENCE_DRAFT_STORE, useClass: RedisPreferenceDraftStore },
    { provide: PREFERENCE_AUDIO, useClass: PreferenceAudioAdapter },
    { provide: MEETUP_STORE, useClass: TypeOrmMeetupRepository },
    {
      provide: MEETUP_VOTING_UNIT_OF_WORK,
      useClass: TypeOrmMeetupVotingUnitOfWork,
    },
    VoteWinnerDomainService,
    {
      provide: CastMeetupVoteUseCase,
      useFactory: (
        uow: MeetupVotingUnitOfWork,
        recommendations: RecommendationVotingReader,
      ) => new CastMeetupVoteUseCase(uow, recommendations, true),
      inject: [MEETUP_VOTING_UNIT_OF_WORK, RecommendationVotingReader],
    },
    {
      provide: FinalizeMeetupUseCase,
      useFactory: (
        uow: MeetupVotingUnitOfWork,
        recommendations: RecommendationVotingReader,
        winner: VoteWinnerDomainService,
      ) => new FinalizeMeetupUseCase(uow, recommendations, winner, true),
      inject: [
        MEETUP_VOTING_UNIT_OF_WORK,
        RecommendationVotingReader,
        VoteWinnerDomainService,
      ],
    },
    {
      provide: ListMeetupHistoryQuery,
      useFactory: (
        store: MeetupStorePort,
        places: RecommendationHistoryReader,
      ) => new ListMeetupHistoryQuery(store, places),
      inject: [MEETUP_STORE, RecommendationHistoryReader],
    },
    {
      provide: MEETUP_INVITE_LINK_STORE,
      useClass: TypeOrmMeetupInviteLinkRepository,
    },
    { provide: INVITEE_ELIGIBILITY, useClass: InviteeEligibilityAdapter },
    {
      provide: PROFILE_PREFERENCE_FALLBACK,
      useClass: ProfilePreferenceFallbackAdapter,
    },
    {
      provide: MeetupPreferenceReader,
      useClass: TypeOrmMeetupPreferenceReader,
    },
    {
      provide: GeminiPreferenceSuggestionAdapter,
      useFactory: (config: ConfigService) =>
        new GeminiPreferenceSuggestionAdapter(
          config.get<string>('aiPreference.geminiApiKey') ?? '',
          config.get<string>('aiPreference.model') ?? 'gemini-2.5-flash-lite',
          config.get<number>('aiPreference.timeoutMs') ?? 8_000,
        ),
      inject: [ConfigService],
    },
    {
      provide: PREFERENCE_SUGGESTION_PROVIDER,
      useExisting: GeminiPreferenceSuggestionAdapter,
    },
    {
      provide: SuggestMeetupPreferencesUseCase,
      useFactory: (
        store: MeetupStorePort,
        fallback: ProfilePreferenceFallbackPort,
        provider: PreferenceSuggestionProvider,
        telemetry: PreferenceSuggestionTelemetryPort,
        config: ConfigService,
        sessions: PreferenceDraftStore,
        audio: PreferenceAudioPort,
      ) =>
        new SuggestMeetupPreferencesUseCase(
          store,
          fallback,
          provider,
          telemetry,
          config.get<boolean>('aiPreference.enabled') ?? false,
          sessions,
          audio,
          config.get<number>('aiPreference.sessionTtlSeconds') ?? 900,
        ),
      inject: [
        MEETUP_STORE,
        PROFILE_PREFERENCE_FALLBACK,
        PREFERENCE_SUGGESTION_PROVIDER,
        PREFERENCE_SUGGESTION_TELEMETRY,
        ConfigService,
        PREFERENCE_DRAFT_STORE,
        PREFERENCE_AUDIO,
      ],
    },
    MeetupPreferenceSuggestionTelemetryAdapter,
    {
      provide: PREFERENCE_SUGGESTION_TELEMETRY,
      useExisting: MeetupPreferenceSuggestionTelemetryAdapter,
    },
    {
      provide: CreateMeetupInviteLinkUseCase,
      useFactory: (store: MeetupInviteLinkStorePort, config: ConfigService) =>
        new CreateMeetupInviteLinkUseCase(
          store,
          config.getOrThrow<string>('app.publicAppBaseUrl'),
        ),
      inject: [MEETUP_INVITE_LINK_STORE, ConfigService],
    },
    ...[
      AcceptMeetupInviteLinkUseCase,
      PreviewMeetupInviteLinkUseCase,
      RevokeMeetupInviteLinkUseCase,
    ].map((useCase) => ({
      provide: useCase,
      useFactory: (store: MeetupInviteLinkStorePort) => new useCase(store),
      inject: [MEETUP_INVITE_LINK_STORE],
    })),
    {
      provide: CreateMeetupUseCase,
      useFactory: (
        store: MeetupStorePort,
        eligibility: InviteeEligibilityPort,
        config: ConfigService,
        places: PlaceDirectoryPort,
      ) =>
        new CreateMeetupUseCase(
          store,
          eligibility,
          config.get<boolean>('MEETUP_TIME_POLL_CREATION_ENABLED') === true,
          places,
        ),
      inject: [
        MEETUP_STORE,
        INVITEE_ELIGIBILITY,
        ConfigService,
        PLACE_DIRECTORY,
      ],
    },
    {
      provide: InviteParticipantsUseCase,
      useFactory: (
        store: MeetupStorePort,
        eligibility: InviteeEligibilityPort,
      ) => new InviteParticipantsUseCase(store, eligibility),
      inject: [MEETUP_STORE, INVITEE_ELIGIBILITY],
    },
    ...[GetMeetupMemberPreferenceUseCase, GetMeetupPreferencesSummaryQuery].map(
      (useCase) => ({
        provide: useCase,
        useFactory: (
          store: MeetupStorePort,
          fallback: ProfilePreferenceFallbackPort,
        ) => new useCase(store, fallback),
        inject: [MEETUP_STORE, PROFILE_PREFERENCE_FALLBACK],
      }),
    ),
    {
      provide: SetMeetupMemberPreferenceUseCase,
      useFactory: (
        store: MeetupStorePort,
        fallback: ProfilePreferenceFallbackPort,
        telemetry: PreferenceSuggestionTelemetryPort,
        drafts: PreferenceDraftStore,
      ) =>
        new SetMeetupMemberPreferenceUseCase(
          store,
          fallback,
          telemetry,
          drafts,
        ),
      inject: [
        MEETUP_STORE,
        PROFILE_PREFERENCE_FALLBACK,
        PREFERENCE_SUGGESTION_TELEMETRY,
        PREFERENCE_DRAFT_STORE,
      ],
    },
    ...[
      UpdateMeetupUseCase,
      RespondInvitationUseCase,
      LeaveMeetupUseCase,
      RemoveParticipantUseCase,
      CancelMeetupUseCase,
      FinishMeetupUseCase,
      ListMeetupsQuery,
      MeetupMembershipReader,
      MeetupCandidateSearchReader,
      MeetupScheduleReader,
    ].map((useCase) => ({
      provide: useCase,
      useFactory: (store: MeetupStorePort) => new useCase(store),
      inject: [MEETUP_STORE],
    })),
    TypeOrmMeetupVoteReader,
    { provide: MeetupVoteReader, useExisting: TypeOrmMeetupVoteReader },
  ],
  exports: [
    MeetupPreferenceRounds,
    MeetupMembershipReader,
    MeetupPreferenceReader,
    MeetupCandidateSearchReader,
    MeetupScheduleReader,
    MeetupVoteReader,
  ],
})
export class MeetupsModule {}
