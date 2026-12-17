/** Frontend-copyable API contracts derived from backend DTOs/controllers. */

export type UUID = string;
/** ISO 8601 string with timezone. */
export type ISODateTime = string;
export type PreferenceLevel = 'high' | 'normal' | 'avoid';
export type UserRole = 'user' | 'admin';

export interface ApiErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  path?: string;
  errors?: unknown[];
  details?: { publicReason?: string };
}

export interface OffsetPage<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}

// ---------------------------------------------------------------------------
// Authentication / profile
// ---------------------------------------------------------------------------

export interface PreferenceInput {
  activityTagId?: number;
  tagCode?: string;
  level: PreferenceLevel;
}

export interface UserPreferenceTagResponse {
  activityTagId: number;
  tagCode: string;
  displayName: string;
  level: PreferenceLevel;
}

export interface UserPreferenceResponse {
  id?: UUID | null;
  userId: UUID;
  updatedAt?: ISODateTime | null;
  tags: UserPreferenceTagResponse[];
}

export interface UserProfileResponse {
  id: UUID;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
  preferences?: UserPreferenceResponse | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshExpiresIn: number;
  user: UserProfileResponse;
}

/** POST /auth/register */
export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
  deviceName?: string;
}

/** POST /auth/login */
export interface LoginRequest {
  email: string;
  password: string;
  deviceName?: string;
}

/** POST /api/v1/auth/google/id-token; send the ID token from native Google Sign-In. */
export interface GoogleIdTokenLoginRequest {
  idToken: string;
  deviceName?: string;
}

/** POST /auth/refresh and POST /auth/logout */
export interface RefreshTokenRequest {
  refreshToken: string;
}

/** PATCH /auth/profile and PATCH /auth/me */
export interface UpdateProfileRequest {
  displayName?: string;
  avatarUrl?: string | null;
  preferences?: PreferenceInput[];
}

/** PUT /auth/preferences */
export interface SaveUserPreferencesRequest {
  tags: PreferenceInput[];
}

export interface ActivityTagResponse {
  id: number;
  code: string;
  displayName: string;
  isActive: boolean;
  parentActivityTagId?: number;
  aliases?: string[];
}

// ---------------------------------------------------------------------------
// Privacy / location
// ---------------------------------------------------------------------------

export type SharingMode =
  'off' | 'friends' | 'selected_friends' | 'meetup_only';
export type LocationScope = 'friends' | 'meetup';

/** PUT /auth/privacy */
export interface SavePrivacySettingsRequest {
  sharingMode: SharingMode;
  sharingExpiresAt: ISODateTime | null;
  useApproximateLocation: boolean;
  nearbyFeatureEnabled: boolean;
  selectedFriendIds: UUID[];
}

/** GET/PUT /auth/privacy */
export interface PrivacySettingsResponse extends SavePrivacySettingsRequest {
  isLocationSharingEnabled: boolean;
  updatedAt: ISODateTime | null;
}

/** POST /locations */
export interface PublishLocationRequest {
  latitude: number;
  longitude: number;
  accuracy: number;
  recordedAt: ISODateTime;
  meetupId?: UUID;
}

export interface PublishLocationResponse {
  accepted: boolean;
  expiresInSeconds: number;
}

/** GET /locations/:ownerId and /locations/permissions/:ownerId */
export interface LocationPermissionParams {
  ownerId: UUID;
  scope?: LocationScope;
  meetupId?: UUID;
}

export interface ProjectedLocationResponse {
  latitude: number;
  longitude: number;
  accuracy: number;
  recordedAt: ISODateTime;
  isApproximate: boolean;
}

export interface LocationPermissionResponse {
  allowed: boolean;
  precision: 'precise' | 'approximate' | null;
  expiresAt: ISODateTime | null;
}

// ---------------------------------------------------------------------------
// Friends / QR
// ---------------------------------------------------------------------------

export type FriendshipStatus =
  'pending' | 'accepted' | 'rejected' | 'unfriended' | 'blocked';

export interface FriendshipResponse {
  id: UUID;
  userAId: UUID;
  userBId: UUID;
  requestedById: UUID;
  status: FriendshipStatus;
  requestedAt: ISODateTime;
  respondedAt: ISODateTime | null;
  updatedAt: ISODateTime;
}

export interface FriendUserResponse {
  id: UUID;
  displayName: string;
  avatarUrl: string | null;
}

export interface FriendSearchItemResponse extends FriendUserResponse {
  friendship: FriendshipResponse | null;
}

export interface FriendshipListItemResponse extends FriendshipResponse {
  user: FriendUserResponse | null;
}

export type FriendSearchResponse = OffsetPage<FriendSearchItemResponse>;
export type FriendshipListResponse = OffsetPage<FriendshipListItemResponse>;

/** GET /friends/search */
export interface SearchFriendsParams {
  q: string;
  offset?: number;
  limit?: number;
}

/** GET /friends and /friends/requests */
export interface FriendPageParams {
  offset?: number;
  limit?: number;
}

export interface FriendRequestsParams extends FriendPageParams {
  direction?: 'received' | 'sent';
}

/** POST /friends/requests: exactly one selector. */
export type SendFriendRequest =
  | { recipientId: UUID; recipientPublicHandle?: never; qrSessionToken?: never }
  | {
      recipientId?: never;
      recipientPublicHandle: string;
      qrSessionToken?: never;
    }
  | {
      recipientId?: never;
      recipientPublicHandle?: never;
      qrSessionToken: string;
    };

export interface QrFriendRequestResponse {
  status: 'pending';
  requestedAt: ISODateTime;
}

export interface PublicQrProfileResponse {
  publicHandle: string;
  displayName: string;
  avatarUrl: string | null;
  friendship: FriendshipStatus | null;
}

export interface TemporaryQrProfileResponse {
  displayName: string;
  avatarUrl: string | null;
  friendship: FriendshipStatus | null;
}

export interface CreateFriendQrSessionResponse {
  sessionId: UUID;
  qrUrl: string;
  expiresAt: ISODateTime;
}

export interface PublicHandleResponse {
  publicHandle: string | null;
}

// ---------------------------------------------------------------------------
// Meetups / preferences / history
// ---------------------------------------------------------------------------

export type MeetupStatus =
  'draft' | 'inviting' | 'choosing' | 'selected' | 'cancelled' | 'finished';
export type ParticipantStatus =
  'invited' | 'accepted' | 'declined' | 'left' | 'removed';

export type MeetupPlaceSelectionMode = 'RECOMMENDATION' | 'DIRECT';

export interface DirectMeetupPlace {
  provider: 'GOOGLE_PLACES';
  placeId: string;
}

export type ChangeMeetupSelectedPlaceRequest = DirectMeetupPlace;

export interface SearchPlacesRequest {
  query: string;
  pageSize?: number;
  pageToken?: string;
}

export interface PlaceSearchResult {
  placeId: string;
  displayName: string;
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  googleMapsUri?: string;
  attributions?: Array<{ provider?: string; providerUri?: string }>;
}

export interface SearchPlacesResponse {
  places: PlaceSearchResult[];
  nextPageToken: string | null;
}

export interface PlaceDetailsResponse extends PlaceSearchResult {
  rating?: number;
  userRatingCount?: number;
  regularOpeningHours?: { weekdayDescriptions: string[] };
}

interface CreateMeetupBase {
  title: string;
  description?: string | null;
  invitationDeadlineAt: ISODateTime;
  inviteeIds: UUID[];
}

/**
 * API 33 (POST /api/v1/meetups). Send a fixed time or a poll, and omit the unused field.
 * The new FE sets a response deadline in both flows; legacy fixed-time requests may omit it.
 */
type CreateRecommendationMeetupRequest = CreateMeetupBase & {
  placeSelectionMode?: 'RECOMMENDATION';
  selectedPlace?: never;
  voteDeadlineAt?: ISODateTime | null;
  searchRadiusM: number;
  placeType: string;
} & (
    | {
        scheduledAt: ISODateTime;
        preferenceDeadlineAt?: ISODateTime;
        timePoll?: never;
      }
    | {
        scheduledAt?: never;
        /** At least two distinct future instants, each with an explicit UTC offset. */
        timePoll: { options: ISODateTime[] };
        /** Shared deadline for the time poll and the first preference round. */
        preferenceDeadlineAt: ISODateTime;
      }
  );

export type CreateDirectMeetupRequest = CreateMeetupBase & {
  placeSelectionMode: 'DIRECT';
  selectedPlace: DirectMeetupPlace;
  preferenceDeadlineAt?: never;
  voteDeadlineAt?: never;
  searchRadiusM?: never;
  placeType?: never;
} & (
    | { scheduledAt: ISODateTime; timePoll?: never }
    | {
        scheduledAt?: never;
        timePoll: { options: ISODateTime[]; deadlineAt: ISODateTime };
      }
  );

export type CreateMeetupRequest =
  CreateRecommendationMeetupRequest | CreateDirectMeetupRequest;

export interface UpdateMeetupRequest {
  title?: string;
  description?: string | null;
  scheduledAt?: ISODateTime;
  invitationDeadlineAt?: ISODateTime;
  voteDeadlineAt?: ISODateTime | null;
  searchRadiusM?: number;
  placeType?: string;
}

export interface InviteParticipantsRequest {
  inviteeIds: UUID[];
}
export interface MeetupPageParams {
  offset?: number;
  limit?: number;
}

export interface MeetupParticipantResponse {
  id: UUID;
  userId: UUID;
  invitedById: UUID;
  status: ParticipantStatus;
  respondedAt: ISODateTime | null;
  joinedAt: ISODateTime | null;
  leftAt: ISODateTime | null;
  budgetVnd?: number | null;
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  preferences?: Array<
    MeetupPreferenceInput & { source: 'meetup_input'; updatedAt: ISODateTime }
  >;
}

export interface PreferenceCollectionState {
  scheduleRevision: number;
  collectionCycle: number;
  preferenceCollectionStatus: 'COLLECTING' | 'LOCKED';
  preferenceRound: number;
  preferenceDeadlineAt?: ISODateTime;
  preferenceClosedAt?: ISODateTime;
  activeRecommendationRunId: UUID | null;
}

export interface ReopenPreferenceCollectionRequest {
  expectedRound: number;
  preferenceDeadlineAt?: ISODateTime;
}
export interface ReopenPreferenceCollectionResponse extends PreferenceCollectionState {
  meetupId: UUID;
}

export interface MeetupSummaryResponse extends PreferenceCollectionState {
  id: UUID;
  organizerId: UUID;
  title: string;
  description?: string | null;
  scheduledAt: ISODateTime | null;
  scheduleStatus?: 'PENDING';
  preferenceDeadlinePassed?: boolean;
  invitationDeadlineAt: ISODateTime;
  voteDeadlineAt: ISODateTime | null;
  searchRadiusM: number | null;
  placeType: string | null;
  placeSelectionMode: MeetupPlaceSelectionMode;
  selectedPlace: { provider: string; placeId: string; name?: string } | null;
  status: MeetupStatus;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  cancelledAt: ISODateTime | null;
  finishedAt: ISODateTime | null;
  chosenRecommendationPlaceId: UUID | null;
  chosenRunId: UUID | null;
  chosenById: UUID | null;
  chosenAt: ISODateTime | null;
}

export type MeetupTimePollStatus =
  'OPEN' | 'AWAITING_FINALIZATION' | 'FINALIZED' | 'EXPIRED' | 'CLOSED';

export interface MeetupTimePollResponse {
  id: UUID;
  deadlineAt: ISODateTime;
  status: MeetupTimePollStatus;
  closedAt?: ISODateTime;
  chosenOptionId?: UUID;
  /** Present on GET detail and finalize responses. */
  myOptionIds?: UUID[];
  options: Array<{ id: UUID; scheduledAt: ISODateTime; voteCount?: number }>;
}

export interface ReplaceTimePollVotesRequest {
  optionIds: UUID[];
  /** Required when detail reports collectionCycle > 1. */
  expectedCollectionCycle?: number;
}
export type ReplaceTimePollVotesResponse = Pick<
  ReplaceTimePollVotesRequest,
  'optionIds'
>;

export interface FinalizeTimePollRequest {
  optionId: UUID;
  expectedCollectionCycle?: number;
  invitationDeadlineAt?: ISODateTime;
  voteDeadlineAt?: ISODateTime | null;
}
export type FinalizeTimePollResponse = MeetupDetailResponse;

export type ClosePreferenceCollectionEarlyRequest =
  | ({ expectedRound: number } & FinalizeTimePollRequest)
  | {
      expectedRound: number;
      expectedCollectionCycle?: number;
      optionId?: never;
      invitationDeadlineAt?: never;
      voteDeadlineAt?: never;
    };
export type ClosePreferenceCollectionEarlyResponse = Omit<
  PreferenceCollectionState,
  'preferenceDeadlineAt'
> & {
  meetupId: UUID;
  preferenceDeadlineAt: ISODateTime;
  // Returned when this operation also confirms the time poll.
  scheduledAt?: ISODateTime;
  chosenOptionId?: UUID;
  timePollClosedAt?: ISODateTime;
};

export interface ChangeMeetupScheduleRequest {
  expectedScheduleRevision: number;
  scheduledAt: ISODateTime;
  invitationDeadlineAt?: ISODateTime;
  voteDeadlineAt?: ISODateTime | null;
}
export type ChangeMeetupScheduleResponse = MeetupDetailResponse;

export interface StartNewMeetupCollectionRequest {
  expectedScheduleRevision: number;
  options: ISODateTime[];
  preferenceDeadlineAt: ISODateTime;
}
export interface StartNewMeetupCollectionHeaders {
  /** UUID v4. Keep the same key and request on retry. */
  'Idempotency-Key': UUID;
}
export interface StartNewMeetupCollectionResponse {
  meetupId: UUID;
  timePollId: UUID;
  collectionCycle: number;
  preferenceDeadlineAt: ISODateTime;
}

export interface MeetupDetailResponse extends MeetupSummaryResponse {
  timePoll?: MeetupTimePollResponse;
  participants: MeetupParticipantResponse[];
}

export type MeetupListResponse = OffsetPage<MeetupSummaryResponse>;

export interface SelectedPlaceHistoryResponse {
  placeId: string;
  recommendationPlaceId: UUID;
  canonicalCandidateKey: string;
  provider: string;
  providerPlaceId: string;
  name: string;
}

export interface MeetupHistoryItemResponse {
  meetupId: UUID;
  title: string;
  description: string | null;
  scheduledAt: ISODateTime;
  finishedAt: ISODateTime;
  placeType: string | null;
  selectedPlace: SelectedPlaceHistoryResponse | DirectMeetupPlace;
  placeSelectionMode: MeetupPlaceSelectionMode;
}

export type MeetupHistoryListResponse = OffsetPage<MeetupHistoryItemResponse>;

export interface MeetupPreferenceInput {
  activityTagId: number;
  level: PreferenceLevel;
}

export type MeetupTravelMode = 'TWO_WHEELER' | 'DRIVE';

/** Budget is private to the caller. Omit to preserve, null to clear, and 0 is valid.
 * E2 evaluates all eligible candidates in shadow. Missing comparable prices are neutral.
 * Recommendation responses do not expose a budget signal or a price warning.
 */
export interface MeetupPreferenceWriteScope {
  /** Both are required after starting a new collection. */
  expectedCollectionCycle?: number;
  expectedPreferenceRound?: number;
}

export interface SetMeetupPreferencesRequest extends MeetupPreferenceWriteScope {
  preferences: MeetupPreferenceInput[];
  budgetVnd?: number | null;
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  aiSuggestionId?: UUID;
  aiSuggestionRevision?: number;
}

export interface SuggestMeetupPreferencesRequest extends MeetupPreferenceWriteScope {
  message?: string;
  suggestionId?: UUID;
  revision?: number;
  skipBudget?: boolean;
  audioBase64?: string;
  audioMimeType?:
    | 'audio/wav'
    | 'audio/mp3'
    | 'audio/mpeg'
    | 'audio/ogg'
    | 'audio/webm'
    | 'audio/flac'
    | 'audio/aac'
    | 'audio/m4a';
}

export interface SuggestMeetupPreferencesResponse {
  schemaVersion: 2;
  mode: 'clarification' | 'proposal' | 'manual_fallback';
  suggestionId: UUID;
  revision: number;
  expiresAt: ISODateTime;
  replyText: string;
  readyToConfirm: boolean;
  // Full explicit selection to PUT. [] keeps profile fallback.
  preferences: MeetupPreferenceInput[];
  // Display values, including profile fallback.
  effectivePreferences: MeetupPreferenceInput[];
  budgetVnd: number | null;
  budgetAction: 'keep' | 'set' | 'clear';
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  travelLimitAction?: 'keep' | 'set' | 'clear';
  travelModeAction?: 'keep' | 'set' | 'clear';
  clarification:
    | 'none'
    | 'activity'
    | 'budget'
    | 'budget_scope'
    | 'travel_limit'
    | 'travel_mode'
    | 'unsupported';
  saved: false;
  availableTags: Array<{
    activityTagId: number;
    tagCode: string;
    displayName: string;
    parentActivityTagId?: number;
  }>;
  transcript?: string;
  fallbackReason?: string;
  // Present only for proposal. PUT only after explicit user review/confirmation.
  confirmation?: SetMeetupPreferencesRequest;
}

export interface MeetupPreferenceTagResponse extends UserPreferenceTagResponse {
  source: 'meetup_input' | 'profile_fallback';
  updatedAt: ISODateTime | null;
}

export interface MeetupMemberPreferenceResponse {
  meetupId: UUID;
  participantId: UUID;
  userId: UUID;
  budgetVnd: number | null;
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  hasExplicitMeetupPreference: boolean;
  tags: MeetupPreferenceTagResponse[];
}

export interface MeetupPreferenceSummaryResponse {
  meetupId: UUID;
  totalParticipants: number;
  participants: Array<{
    participantId: UUID;
    userId: UUID;
    status: ParticipantStatus;
    // Fields below are present only on the authenticated actor's row.
    budgetVnd?: number | null;
    maxTravelSeconds?: number | null;
    travelMode?: MeetupTravelMode | null;
    hasExplicitMeetupPreference?: boolean;
    source?: 'meetup_input' | 'profile_fallback';
    tags?: MeetupPreferenceTagResponse[];
  }>;
}

// ---------------------------------------------------------------------------
// Meetup invite links
// ---------------------------------------------------------------------------

export interface CreateMeetupInviteLinkRequest {
  expiresAt: ISODateTime;
  revokePrevious?: boolean;
}

export interface MeetupInviteLinkResponse {
  id: UUID;
  inviteUrl: string;
  expiresAt: ISODateTime;
  revokedAt: null;
}

export interface MeetupInvitePreviewResponse {
  title: string;
  /** Null until an official meeting time is set. The invite can still be valid. */
  scheduledAt: ISODateTime | null;
  /** Returned only when scheduledAt is null. */
  scheduleStatus?: 'PENDING';
  expiresAt: ISODateTime;
}

export interface AcceptMeetupInviteResponse {
  meetupId: UUID;
  status: 'accepted';
  alreadyMember: boolean;
}

// ---------------------------------------------------------------------------
// Recommendations / vote / feedback
// ---------------------------------------------------------------------------

export type OpeningFilter =
  'ANY' | 'OPEN_AT_REQUEST_TIME' | 'OPEN_AT_SCHEDULED_TIME';
export type ContextStatus = 'CURRENT_CONTEXT' | 'STALE_CONTEXT';
export type WeatherPolicy = 'OFF' | 'WARN_ONLY' | 'FILTER_OUTDOOR';

interface RecommendationRunRequestBase {
  requestId?: UUID;
  topK: number;
}

interface RecommendationRunFilters {
  openingFilter: OpeningFilter;
  /** Omit to use WARN_ONLY on a new run. Preserve omission on retry. */
  weatherPolicy?: WeatherPolicy;
  /** Fixed for medoid search, initial radius for adaptive group search. */
  radiusMeters: number;
}

export type LegacyRecommendationCategory =
  'restaurant' | 'cafe' | 'movie_theater' | 'park' | 'bar';

export interface LegacyRecommendationRunRequest extends RecommendationRunRequestBase {
  categoryMode?: never;
  filters: RecommendationRunFilters & {
    categories: LegacyRecommendationCategory[];
  };
}

export interface GroupPreferenceRecommendationRunRequest extends RecommendationRunRequestBase {
  categoryMode: 'group_preferences';
  filters: RecommendationRunFilters & { categories?: never };
}

/**
 * The two request shapes select where search groups come from.
 * Both request shapes use the current taxonomy after the groups are selected.
 */
export type CreateRecommendationRunRequest = (
  LegacyRecommendationRunRequest | GroupPreferenceRecommendationRunRequest
) &
  (MeetupPreferenceWriteScope &
    (
      | { refresh?: false; expectedScheduleRevision?: number }
      | {
          refresh: true;
          expectedScheduleRevision: number;
          expectedCollectionCycle: number;
          expectedPreferenceRound: number;
        }
    ));

export interface RecommendationRunHeaders {
  'Idempotency-Key'?: UUID;
}

export interface CandidateSearchResponse {
  meetupId: UUID;
  placeType: string;
  searchedAround: { latitude: number; longitude: number };
  candidates: Array<{
    providerPlaceId: string;
    name: string;
    categories: string[];
    latitude: number;
    longitude: number;
    formattedAddress?: string;
    rating?: number;
    openingHours?: { openNow?: boolean };
  }>;
}

export interface RecommendationExplanationResponse {
  summaryCode: string;
  facts: Array<{
    key: string;
    value: string | number;
    unit?: 'SECOND' | 'METER' | 'UTILITY_0_1' | 'PROBABILITY_0_1' | 'COUNT';
    source: 'ROUTES' | 'PLACES' | 'WEATHER' | 'ENGINE';
  }>;
  warnings: string[];
}

export interface RecommendationResultResponse {
  recommendationPlaceId?: UUID;
  voteCount?: number;
  rank: number;
  avgEtaSeconds: number;
  maxEtaSeconds: number;
  etaRangeSeconds: number;
  scheduledOpeningStatus: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  openingEvidence?: Record<string, unknown> | null;
  candidate: {
    canonicalCandidateKey: string;
    providerPlaceId: string;
    name: string;
    latitude: number;
    longitude: number;
  };
  memberEtas: Array<{ participantId: UUID; etaSeconds: number }>;
  /** Present when the server has a rain warning for this result. */
  weatherWarning?: {
    code: 'POSSIBLE_RAIN';
    forecastWindow: { startsAt: ISODateTime; endsAt: ISODateTime };
  };
  viewerFeature: null | {
    participantId: UUID;
    matchedTags: Array<{
      tagCode: string;
      level: PreferenceLevel;
      weight: number;
    }>;
    travelUtility: number;
    preferenceUtility: number;
    placeQualityUtility: number;
    memberUtility: number;
  };
  explanation: RecommendationExplanationResponse;
}

export interface RecommendationRunResponse {
  id: UUID;
  meetupId: UUID;
  requestId: UUID;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  preferenceRound: number | null;
  failureCode: string | null;
  /** Average-center policies only. Effective radius and count are present on completion. */
  searchRadius?: {
    searchPolicyVersion: string;
    initialSearchRadiusMeters: number;
    effectiveSearchRadiusMeters?: number;
    radiusExpansionCount?: number;
  };
  requestedAt: ISODateTime;
  scheduledAtSnapshot: ISODateTime;
  scheduleRevisionSnapshot?: number | null;
  collectionCycleSnapshot?: number | null;
  openingFilter: OpeningFilter;
  openingEvaluatorVersion: string;
  providerMappingVersion: string;
  featureSchemaVersion: string;
  routingPreferenceRequested: 'TRAFFIC_UNAWARE' | 'TRAFFIC_AWARE';
  routingPreferenceEffective: 'TRAFFIC_UNAWARE' | 'TRAFFIC_AWARE';
  /** Requested or default policy saved when the run was created. */
  weatherPolicyRequested: WeatherPolicy;
  /** Applied policy. FILTER_OUTDOOR can relax to WARN_ONLY. */
  weatherPolicyEffective: WeatherPolicy;
  contextStatus: ContextStatus;
  myVoteRecommendationPlaceId?: UUID | null;
  warnings: string[];
  /** One displayed result is valid. Existing vote and explicit finalization rules apply. */
  results: RecommendationResultResponse[];
}

export interface RecordRecommendationImpressionRequest {
  eventId: UUID;
  canonicalCandidateKey: string;
  rank: number;
  shownAt: ISODateTime;
}

export type RecommendationFeedbackEventType =
  | 'PLACE_VOTED'
  | 'VOTE_CHANGED'
  | 'MEETUP_PLACE_SELECTED'
  | 'NAVIGATION_OPENED'
  | 'FAVORITE_ADDED'
  | 'MEETUP_COMPLETED';

export interface RecordRecommendationFeedbackRequest {
  eventId: UUID;
  eventType: RecommendationFeedbackEventType;
  canonicalCandidateKey?: string;
  fromCanonicalCandidateKey?: string;
  occurredAt: ISODateTime;
}

export interface RecommendationEventReceiptResponse {
  eventId: UUID;
  idempotent: boolean;
}

export interface ReplayRecommendationRunResponse {
  runId: UUID;
  algorithmVersion: string;
  configVersion: string;
  featureSchemaVersion: string;
  randomSeed: string;
  fullRankFingerprint: string;
  replayConsistent: true;
  providerCalls: 0;
}

/** GET /meetups/:meetupId/recommendation-runs/:runId/ai-explanations */
export interface AiExplanationListResponse {
  runId: UUID;
  items: Array<{
    rank: number;
    canonicalCandidateKey: string;
    explanation: {
      text: string;
      factKeys: string[];
      source: 'ai' | 'rule_fallback';
    };
  }>;
}

export interface CastMeetupVoteRequest {
  recommendationPlaceId: UUID;
}
export interface CastMeetupVoteResponse {
  meetupId: UUID;
  runId: UUID;
  recommendationPlaceId: UUID;
  canonicalCandidateKey: string;
  voteCount: number;
  changed: boolean;
}

export interface FinalizeMeetupRequest {
  recommendationPlaceId?: UUID;
}
export interface FinalizeMeetupResponse {
  meetupId: UUID;
  runId: UUID;
  recommendationPlaceId: UUID;
  canonicalCandidateKey: string;
  chosenById: UUID;
  chosenAt: ISODateTime;
  voteCount: number;
}

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

export interface AddFavoritePlaceRequest {
  placeId: string;
}
export interface FavoritePlaceResponse {
  id: UUID;
  provider: string;
  providerPlaceId: string;
  canonicalCandidateKey: string;
  placeName: string;
  createdAt: ISODateTime;
}

// ---------------------------------------------------------------------------
// Meetup Moments (album / feed)
// ---------------------------------------------------------------------------

export type MomentAudience = 'members' | 'friends';
export type MomentPostStatus = 'published' | 'hidden';
export type MomentAttachmentKind = 'photo' | 'video';

export interface MomentCapabilitiesResponse {
  maxAttachments: number;
  maxPhotoBytes: number;
  maxVideoBytes: number;
  maxTotalBytes: number;
  maxVideoDurationSeconds: number;
  videoEnabled: boolean;
  supportedPhotoTypes: Array<'image/jpeg' | 'image/png' | 'image/webp'>;
  supportedVideoTypes: Array<'video/mp4' | 'video/webm'>;
  mediaUrlTtlSeconds: number;
}

/** Multipart POST /meetups/:meetupId/moments. Keep clientRequestId on retry. */
export interface CreateMomentRequest {
  clientRequestId: UUID;
  content?: string;
  audience?: MomentAudience;
  files?: File[];
}

export interface MomentAuthorResponse {
  id: UUID;
  displayName: string;
  avatarUrl: string | null;
}

export interface MomentAttachmentResponse {
  id: UUID;
  position: number;
  kind: MomentAttachmentKind;
  mimeType: string;
  bytes: number;
  durationSeconds: number | null;
  thumbnailAvailable: boolean;
}

export interface MomentPostResponse {
  id: UUID;
  author: MomentAuthorResponse | null;
  content: string | null;
  audience: MomentAudience;
  status: MomentPostStatus;
  createdAt: ISODateTime;
  likeCount: number;
  commentCount: number;
  likedByMe?: boolean;
  attachments: MomentAttachmentResponse[];
}

export interface MomentPageResponse {
  items: MomentPostResponse[];
  nextCursor: string | null;
}

export interface CreateMomentCommentRequest {
  content: string;
}

export interface MomentCommentResponse {
  isDeleted: false;
  id: UUID;
  postId: UUID;
  authorId: UUID;
  content: string;
  createdAt: ISODateTime;
  parentCommentId: UUID | null;
  likeCount: number;
  likedByMe: boolean;
  author: MomentAuthorResponse | null;
}

export interface DeletedMomentCommentResponse {
  id: UUID;
  postId: UUID;
  createdAt: ISODateTime;
  parentCommentId: null;
  isDeleted: true;
  authorId: null;
  author: null;
  content: null;
  likeCount: 0;
  likedByMe: false;
}

export interface UpdateMomentContentRequest {
  content: string;
}

export interface ChangeMomentStatusRequest {
  status: MomentPostStatus;
}

export interface MomentCommentLikeResponse {
  commentId: UUID;
  likeCount: number;
  likedByMe: boolean;
}

export interface MomentCommentNotificationData {
  type: 'moment.comment' | 'moment.comment_reply';
  postId: UUID;
  commentId: UUID;
  notificationId: UUID;
}

export interface MomentCommentPageResponse {
  items: Array<MomentCommentResponse | DeletedMomentCommentResponse>;
  /** Deleted parents of replies on this page, when their parent is outside items. Merge by id. */
  parentPlaceholders: DeletedMomentCommentResponse[];
  nextCursor: string | null;
}

export interface MomentMediaUrlResponse {
  url: string;
  expiresAt: ISODateTime;
}

export interface DeletedResponse {
  deleted: true;
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export interface ChatMessagePageParams {
  before?: ISODateTime;
  beforeId?: UUID;
  limit?: number;
}

/** Multipart/form-data for meetup/direct message endpoints. */
export interface SendChatMessageRequest {
  clientMessageId: UUID;
  text?: string;
  files?: File[];
}

export interface ChatAttachmentResponse {
  fileName: string;
  mimeType: string;
  bytes: number;
  downloadUrl: string;
  expiresAt: ISODateTime;
}

export interface MeetupChatMessageResponse {
  id: UUID;
  conversationId: UUID;
  meetupId: UUID;
  senderUserId: UUID;
  clientMessageId: UUID;
  textContent: string;
  sentAt: ISODateTime;
  attachments: ChatAttachmentResponse[];
}

export interface DirectChatMessageResponse {
  id: UUID;
  conversationId: UUID;
  senderUserId: UUID;
  recipientUserId: UUID;
  clientMessageId: UUID;
  textContent: string;
  sentAt: ISODateTime;
  attachments: ChatAttachmentResponse[];
}

// ---------------------------------------------------------------------------
// Notifications / admin / health

/** FCM data for schedule and chat in §9.5. Fetch current HTTP state on open. */
export type SchedulingAndChatPushData =
  | {
      type:
        'meetup.time_confirmed' | 'meetup.schedule_changed' | 'meetup.reminder';
      meetupId: UUID;
      notificationId: UUID;
    }
  | { type: 'meetup.cancelled'; meetupId: UUID }
  | { type: 'meetup.finalized'; meetupId: UUID; placeId?: UUID }
  | {
      type: 'chat.meetup_message';
      meetupId: UUID;
      conversationId: UUID;
      messageId: UUID;
      notificationId: UUID;
    }
  | {
      type: 'chat.direct_message';
      peerId: UUID;
      conversationId: UUID;
      messageId: UUID;
      notificationId: UUID;
    }
  | MomentCommentNotificationData;
// ---------------------------------------------------------------------------

export interface RegisterDeviceTokenRequest {
  token: string;
  platform: 'android' | 'ios';
}
export type UpdateDeviceTokenRequest = RegisterDeviceTokenRequest;
export interface DeviceTokenMutationResponse {
  id: UUID;
}

export interface AdminAccountLockRequest {
  /** Private admin note. Never returned to the affected user. */
  reason?: string;
  /** Optional user-facing explanation returned only in ACCOUNT_LOCKED details. */
  publicMessage?: string;
}
/** Exact extra account fields are not documented by the controller. */
export interface AdminAccountLockResponse {
  id: UUID;
  locked: boolean;
  [key: string]: unknown;
}

export interface HealthResponse {
  status: 'ok';
  timestamp: ISODateTime;
}
export interface ReadyResponse {
  status: 'ready';
  dependencies: { postgres: 'up'; redis: 'up'; outboxWorker: 'up' };
}
export interface NotReadyResponse {
  status: 'not_ready';
}

// ---------------------------------------------------------------------------
// Socket.IO / integration events
// ---------------------------------------------------------------------------

export interface RealtimeHandshakeAuth {
  token: string;
}
export interface PresenceHeartbeatAck {
  ok: true;
}
export interface MeetupJoinMessage {
  meetupId: UUID;
}
export interface MeetupJoinAck {
  meetupId: UUID;
  joined: true;
}
export interface LocationUpdateMessage extends PublishLocationRequest {}
export interface LocationUpdateAck {
  accepted: true;
}
export interface LocationUpdatedPayload {
  ownerId: UUID;
  meetupId: UUID;
  location: ProjectedLocationResponse;
}
/** GET /friends/live-locations; location is already projected for the viewer. */
export interface FriendLiveLocationItemResponse {
  ownerId: UUID;
  location: ProjectedLocationResponse;
}
/** GET /friends/live-locations */
export interface FriendLiveLocationsResponse {
  items: FriendLiveLocationItemResponse[];
}
/** Socket.IO server → client; emitted only to an authorized user room. */
export interface FriendLocationUpdatedPayload {
  ownerId: UUID;
  location: ProjectedLocationResponse;
}
/** Socket.IO server → client; client removes the owner's marker. */
export interface FriendLocationUnavailablePayload {
  ownerId: UUID;
  reason: 'privacy_revoked' | 'friendship_removed' | 'blocked' | 'expired';
}
export interface RealtimeError {
  code: 'UNAUTHORIZED' | 'FORBIDDEN' | 'INVALID_EVENT_PAYLOAD';
}

export type IntegrationEventName =
  | 'MeetupCreated.v1'
  | 'MeetupUpdated.v1'
  | 'MeetupTimeConfirmed.v1'
  | 'MeetupScheduleChanged.v1'
  | 'MeetupCancelled.v1'
  | 'MeetupFinished.v1'
  | 'MeetupMemberChanged.v1'
  | 'PreferenceUpdated.v1'
  | 'PreferenceCollectionChanged.v1'
  | 'LocationUpdated.v1'
  | 'RecommendationReady.v1'
  | 'VoteUpdated.v1'
  | 'MeetupFinalized.v1'
  | 'MeetupFinalized.v2'
  | 'MeetupInviteLinkAccepted.v1'
  | 'MeetupChatMessageCreated.v1'
  | 'DirectChatMessageCreated.v1'
  | 'MomentCommentCreated.v1';

export interface EventMetadata<T extends IntegrationEventName> {
  eventId: UUID;
  eventName: T;
  occurredAt: ISODateTime;
}
export interface MeetupCreatedV1 extends EventMetadata<'MeetupCreated.v1'> {
  meetupId: UUID;
  organizerId: UUID;
  inviteeIds: UUID[];
}
export interface MeetupLifecycleV1 extends EventMetadata<
  | 'MeetupUpdated.v1'
  | 'MeetupCancelled.v1'
  | 'MeetupFinished.v1'
  | 'PreferenceCollectionChanged.v1'
> {
  meetupId: UUID;
}
export interface MeetupScheduleEventV1 extends EventMetadata<
  'MeetupTimeConfirmed.v1' | 'MeetupScheduleChanged.v1'
> {
  meetupId: UUID;
  scheduledAt: ISODateTime;
  scheduleRevision: number;
}
export interface MeetupMemberChangedV1 extends EventMetadata<'MeetupMemberChanged.v1'> {
  meetupId: UUID;
  userId: UUID;
  membershipStatus: string;
}
export interface PreferenceUpdatedV1 extends EventMetadata<'PreferenceUpdated.v1'> {
  meetupId: UUID;
  participantId: UUID;
}
export interface LocationUpdatedV1 extends EventMetadata<'LocationUpdated.v1'> {
  ownerId: UUID;
  meetupId?: UUID;
  location: { visibility: 'exact' | 'approximate' | 'hidden' };
}
export interface RecommendationReadyV1 extends EventMetadata<'RecommendationReady.v1'> {
  meetupId: UUID;
  runId: UUID;
  placeIds: string[];
  strategy: 'exact' | 'batched' | 'clustered';
}
export interface VoteUpdatedV1 extends EventMetadata<'VoteUpdated.v1'> {
  meetupId: UUID;
  runId: UUID;
  placeId: UUID;
  voteCount: number;
}
export interface MeetupFinalizedV2 extends EventMetadata<'MeetupFinalized.v2'> {
  meetupId: UUID;
  placeSelectionMode: 'DIRECT';
  provider: 'GOOGLE_PLACES';
  providerPlaceId: string;
  scheduledAt: ISODateTime;
}

export interface MeetupFinalizedV1 extends EventMetadata<'MeetupFinalized.v1'> {
  meetupId: UUID;
  runId: UUID;
  placeId: UUID;
  canonicalCandidateKey: string;
  scheduledAt: ISODateTime;
}
export interface MeetupInviteLinkAcceptedV1 extends EventMetadata<'MeetupInviteLinkAccepted.v1'> {
  meetupId: UUID;
  participantId: UUID;
  inviteLinkId: UUID;
}
export interface MeetupChatMessageCreatedV1 extends EventMetadata<'MeetupChatMessageCreated.v1'> {
  conversationId: UUID;
  meetupId: UUID;
  messageId: UUID;
  senderUserId: UUID;
}
export interface DirectChatMessageCreatedV1 extends EventMetadata<'DirectChatMessageCreated.v1'> {
  conversationId: UUID;
  messageId: UUID;
  senderUserId: UUID;
  recipientUserId: UUID;
}
export interface MomentCommentCreatedV1 extends EventMetadata<'MomentCommentCreated.v1'> {
  postId: UUID;
  commentId: UUID;
  authorUserId: UUID;
  recipientUserId: UUID;
  parentCommentId?: UUID;
}

export type IntegrationEvent =
  | MeetupCreatedV1
  | MeetupLifecycleV1
  | MeetupScheduleEventV1
  | MeetupMemberChangedV1
  | PreferenceUpdatedV1
  | LocationUpdatedV1
  | RecommendationReadyV1
  | VoteUpdatedV1
  | MeetupFinalizedV1
  | MeetupFinalizedV2
  | MeetupInviteLinkAcceptedV1
  | MeetupChatMessageCreatedV1
  | DirectChatMessageCreatedV1
  | MomentCommentCreatedV1;
