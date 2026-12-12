export const configuration = () => ({
  app: {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3000),
    apiPrefix: process.env.API_PREFIX ?? 'api/v1',
    swaggerEnabled: process.env.SWAGGER_ENABLED !== 'false',
    publicAppBaseUrl:
      process.env.PUBLIC_APP_BASE_URL ??
      (process.env.NODE_ENV === 'test'
        ? 'https://app.example.invalid'
        : undefined),
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  redis: {
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  },
  meetupInvites: {
    rateLimit: Number(process.env.MEETUP_INVITE_RATE_LIMIT),
  },
  friendQr: {
    sessionTtlSeconds: Number(process.env.FRIEND_QR_SESSION_TTL_SECONDS),
    rateLimit: Number(process.env.FRIEND_QR_RATE_LIMIT),
  },
  googleMaps: {
    apiKey: process.env.GOOGLE_MAPS_API_KEY ?? '',
  },
  aiExplanation: {
    enabled: process.env.AI_EXPLANATION_ENABLED === 'true',
    geminiApiKey: process.env.GEMINI_API_KEY ?? '',
    model: 'gemini-2.5-flash-lite',
    timeoutMs: 5_000,
    retryAttempts: 1,
    cacheTtlSeconds: 86_400,
    promptVersion: process.env.AI_EXPLANATION_PROMPT_VERSION ?? 'v1',
  },
  aiPreference: {
    maxActiveSessions: Number(
      process.env.MEETUP_PREFERENCE_AI_MAX_ACTIVE_SESSIONS ?? 5,
    ),
    admissionPerMinute: Number(
      process.env.MEETUP_PREFERENCE_AI_ADMISSION_PER_MINUTE ?? 30,
    ),
    enabled: process.env.MEETUP_PREFERENCE_AI_ENABLED === 'true',
    geminiApiKey: process.env.GEMINI_API_KEY ?? '',
    model: process.env.MEETUP_PREFERENCE_AI_MODEL ?? 'gemini-2.5-flash-lite',
    timeoutMs: Number(process.env.MEETUP_PREFERENCE_AI_TIMEOUT_MS ?? 8000),
    sessionTtlSeconds: Number(
      process.env.MEETUP_PREFERENCE_AI_SESSION_TTL_SECONDS ?? 900,
    ),
    requestsPerMinute: Number(
      process.env.MEETUP_PREFERENCE_AI_REQUESTS_PER_MINUTE ?? 6,
    ),
    requestsPerDay: Number(
      process.env.MEETUP_PREFERENCE_AI_REQUESTS_PER_DAY ?? 60,
    ),
  },
  nearby: {
    radiusMeters: Number(process.env.NEARBY_RADIUS_METERS ?? 3_000),
  },
  routes: {
    routingPreference:
      process.env.ROUTES_ROUTING_PREFERENCE ?? 'TRAFFIC_UNAWARE',
  },
  recommendationWeatherWarnings:
    process.env.RECOMMENDATION_WEATHER_WARNINGS_ENABLED === 'true',
  recommendationPlaceSuitability:
    process.env.RECOMMENDATION_PLACE_SUITABILITY_SHADOW_ENABLED === 'true',
  recommendationSearchPolicy:
    process.env.RECOMMENDATION_SEARCH_POLICY ?? 'medoid-fixed',
  recommendationE1: {
    travelShadow:
      process.env.RECOMMENDATION_E1_TRAVEL_SHADOW_ENABLED === 'true',
  },
  recommendationProviderBudget:
    process.env.RECOMMENDATION_PROVIDER_BUDGET_ENABLED === 'true'
      ? {
          placesAttempts: Number(
            process.env.RECOMMENDATION_PLACES_HTTP_ATTEMPTS,
          ),
          routesAttempts: Number(
            process.env.RECOMMENDATION_ROUTES_HTTP_ATTEMPTS,
          ),
          routeElements: Number(
            process.env.RECOMMENDATION_ROUTES_TOTAL_ELEMENTS,
          ),
          concurrency: Number(process.env.RECOMMENDATION_PROVIDER_CONCURRENCY),
          deadlineMs: Number(process.env.RECOMMENDATION_PROVIDER_DEADLINE_MS),
        }
      : null,
  recommendationRetention: {
    enabled: process.env.RECOMMENDATION_RETENTION_ENABLED === 'true',
  },
  firebase: {
    enabled: process.env.FIREBASE_ENABLED === 'true',
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY,
  },
  cloudinary: {
    enabled: process.env.CLOUDINARY_ENABLED === 'true',
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  files: {
    rootFolder: process.env.FILE_STORAGE_ROOT_FOLDER ?? 'mobile-meetup',
  },
  moments: {
    videoEnabled: process.env.MOMENTS_VIDEO_ENABLED === 'true',
  },
  chat: {
    mediaFolder: process.env.CHAT_MEDIA_FOLDER ?? 'chat',
  },
  deviceTokens: {
    encryptionKey: process.env.DEVICE_TOKEN_ENCRYPTION_KEY,
  },
  auth: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessTtlSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900),
    refreshTtlSeconds: Number(process.env.JWT_REFRESH_TTL_SECONDS ?? 2592000),
    issuer: process.env.JWT_ISSUER ?? 'meetup-api',
    audience: process.env.JWT_AUDIENCE ?? 'meetup-mobile',
    google: {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL,
      mobileClientIds: (process.env.GOOGLE_MOBILE_CLIENT_IDS ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    },
  },
});
