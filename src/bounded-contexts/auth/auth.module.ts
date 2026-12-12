import { forwardRef, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './presentation/http/auth.controller';
import { AccessTokenGuard } from '../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../presentation/http/guards/roles.guard';
import { AccessTokenStrategy } from '../../infrastructure/jwt/access-token.strategy';
import { JwtTokens } from '../../infrastructure/jwt/jwt-tokens.service';
import { JwtInfrastructureModule } from '../../infrastructure/jwt/jwt-infrastructure.module';
import { ACCESS_TOKEN_VALIDATOR } from '../../shared-kernel/application/access-token-validator.port';
import { GoogleStrategy } from './infrastructure/adapters/google.strategy';
import { GoogleIdTokenVerifier } from './infrastructure/adapters/google-id-token-verifier.service';
import { AUTH_TOKENS } from './application/ports/auth-tokens.port';
import type { AuthTokens } from './application/ports/auth-tokens.port';
import { AUTH_UNIT_OF_WORK } from './application/ports/auth-unit-of-work.port';
import type { AuthUnitOfWork } from './application/ports/auth-unit-of-work.port';
import { PASSWORD_HASHER } from './application/ports/password-hasher.port';
import type { PasswordHasher } from './application/ports/password-hasher.port';
import { AuthenticateAccessUseCase } from './application/use-cases/authenticate-access.use-case';
import { LoginAccountUseCase } from './application/use-cases/login-account.use-case';
import { LoginWithGoogleUseCase } from './application/use-cases/login-with-google.use-case';
import { LogoutAccountUseCase } from './application/use-cases/logout-account.use-case';
import { RefreshTokenUseCase } from './application/use-cases/refresh-token.use-case';
import { RegisterAccountUseCase } from './application/use-cases/register-account.use-case';
import { UpdateProfileUseCase } from './application/use-cases/update-profile.use-case';
import { SaveUserPreferenceUseCase } from './application/use-cases/save-user-preference.use-case';
import { GetUserPreferenceUseCase } from './application/use-cases/get-user-preference.use-case';
import { GetActivityTagsUseCase } from './application/use-cases/get-activity-tags.use-case';
import { IssueSession } from './application/services/issue-session.service';
import { Argon2PasswordHasher } from './infrastructure/adapters/argon2-password-hasher';
import { authEntities } from './infrastructure/persistence/typeorm/entities/auth.entities';
import { TypeOrmAuthUnitOfWork } from './infrastructure/persistence/typeorm/typeorm-auth-unit-of-work';
import { UserDirectory } from './application/public/user-directory';
import { TypeOrmUserDirectory } from './infrastructure/persistence/typeorm/typeorm-user-directory';
import { PRIVACY_SETTINGS_STORE } from './application/ports/persistence/privacy-settings-store.port';
import type { PrivacySettingsStorePort } from './application/ports/persistence/privacy-settings-store.port';
import { LocationPrivacyReader } from './application/public/location-privacy-reader';
import { GetPrivacySettingsUseCase } from './application/use-cases/get-privacy-settings.use-case';
import { SavePrivacySettingsUseCase } from './application/use-cases/save-privacy-settings.use-case';
import { RemoveSelectedFriendUseCase } from './application/use-cases/remove-selected-friend.use-case';
import { TypeOrmPrivacySettingsRepository } from './infrastructure/persistence/typeorm/typeorm-privacy-settings-repository';
import { PrivacyController } from './presentation/http/privacy.controller';
import { PrivacySelectedFriendPurge } from './application/public/privacy-selected-friend-purge';
import { PrivacyPurgeAdapter } from './infrastructure/adapters/privacy-purge.adapter';
import { ProfilePreferenceReader } from './application/public/profile-preference-reader';
import { TypeOrmProfilePreferenceReader } from './infrastructure/adapters/profile-preference-reader.adapter';
import { GetPublicHandleUseCase } from './application/use-cases/get-public-handle.use-case';
import { RotatePublicHandleUseCase } from './application/use-cases/rotate-public-handle.use-case';
import { DisablePublicHandleUseCase } from './application/use-cases/disable-public-handle.use-case';
import { ManageAccountLockUseCase } from './application/use-cases/manage-account-lock.use-case';
import { ACCOUNT_LOCK_ADMINISTRATION } from './application/public/account-lock-administration';
import { FriendsModule } from '../friends/friends.module';
import { FriendshipReader } from '../friends/application/public/friendship-reader';
import {
  FRIEND_LIVE_LOCATION_REVOKER,
  type FriendLiveLocationRevokerPort,
} from '../../shared-kernel/application/friend-live-location-revoker.port';

@Module({
  imports: [
    TypeOrmModule.forFeature(authEntities),
    forwardRef(() => FriendsModule),
    JwtInfrastructureModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 10 }]),
  ],
  controllers: [AuthController, PrivacyController],
  providers: [
    {
      provide: PRIVACY_SETTINGS_STORE,
      useClass: TypeOrmPrivacySettingsRepository,
    },
    {
      provide: GetPrivacySettingsUseCase,
      useFactory: (store: PrivacySettingsStorePort, users: UserDirectory) =>
        new GetPrivacySettingsUseCase(store, users),
      inject: [PRIVACY_SETTINGS_STORE, UserDirectory],
    },
    { provide: LocationPrivacyReader, useExisting: GetPrivacySettingsUseCase },
    {
      provide: SavePrivacySettingsUseCase,
      useFactory: (
        store: PrivacySettingsStorePort,
        users: UserDirectory,
        getSettings: GetPrivacySettingsUseCase,
        friendships: FriendshipReader,
        revoker: FriendLiveLocationRevokerPort,
      ) =>
        new SavePrivacySettingsUseCase(
          store,
          users,
          getSettings,
          friendships,
          revoker,
        ),
      inject: [
        PRIVACY_SETTINGS_STORE,
        UserDirectory,
        GetPrivacySettingsUseCase,
        FriendshipReader,
        FRIEND_LIVE_LOCATION_REVOKER,
      ],
    },
    {
      provide: RemoveSelectedFriendUseCase,
      useFactory: (store: PrivacySettingsStorePort) =>
        new RemoveSelectedFriendUseCase(store),
      inject: [PRIVACY_SETTINGS_STORE],
    },
    {
      provide: PrivacySelectedFriendPurge,
      useClass: PrivacyPurgeAdapter,
    },
    { provide: UserDirectory, useClass: TypeOrmUserDirectory },
    { provide: AUTH_UNIT_OF_WORK, useClass: TypeOrmAuthUnitOfWork },
    {
      provide: ManageAccountLockUseCase,
      useFactory: (uow: AuthUnitOfWork) => new ManageAccountLockUseCase(uow),
      inject: [AUTH_UNIT_OF_WORK],
    },
    {
      provide: ACCOUNT_LOCK_ADMINISTRATION,
      useExisting: ManageAccountLockUseCase,
    },
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: AUTH_TOKENS, useClass: JwtTokens },
    {
      provide: IssueSession,
      useFactory: (tokens: AuthTokens) => new IssueSession(tokens),
      inject: [AUTH_TOKENS],
    },
    {
      provide: RegisterAccountUseCase,
      useFactory: (
        uow: AuthUnitOfWork,
        passwords: PasswordHasher,
        tokens: AuthTokens,
        sessions: IssueSession,
      ) => new RegisterAccountUseCase(uow, passwords, tokens, sessions),
      inject: [AUTH_UNIT_OF_WORK, PASSWORD_HASHER, AUTH_TOKENS, IssueSession],
    },
    {
      provide: LoginAccountUseCase,
      useFactory: (
        uow: AuthUnitOfWork,
        passwords: PasswordHasher,
        sessions: IssueSession,
      ) => new LoginAccountUseCase(uow, passwords, sessions),
      inject: [AUTH_UNIT_OF_WORK, PASSWORD_HASHER, IssueSession],
    },
    {
      provide: LoginWithGoogleUseCase,
      useFactory: (
        uow: AuthUnitOfWork,
        tokens: AuthTokens,
        sessions: IssueSession,
      ) => new LoginWithGoogleUseCase(uow, tokens, sessions),
      inject: [AUTH_UNIT_OF_WORK, AUTH_TOKENS, IssueSession],
    },
    {
      provide: RefreshTokenUseCase,
      useFactory: (
        uow: AuthUnitOfWork,
        tokens: AuthTokens,
        sessions: IssueSession,
      ) => new RefreshTokenUseCase(uow, tokens, sessions),
      inject: [AUTH_UNIT_OF_WORK, AUTH_TOKENS, IssueSession],
    },
    {
      provide: LogoutAccountUseCase,
      useFactory: (uow: AuthUnitOfWork, tokens: AuthTokens) =>
        new LogoutAccountUseCase(uow, tokens),
      inject: [AUTH_UNIT_OF_WORK, AUTH_TOKENS],
    },
    {
      provide: AuthenticateAccessUseCase,
      useFactory: (uow: AuthUnitOfWork) => new AuthenticateAccessUseCase(uow),
      inject: [AUTH_UNIT_OF_WORK],
    },
    { provide: ACCESS_TOKEN_VALIDATOR, useExisting: AuthenticateAccessUseCase },
    {
      provide: SaveUserPreferenceUseCase,
      useFactory: (uow: AuthUnitOfWork) => new SaveUserPreferenceUseCase(uow),
      inject: [AUTH_UNIT_OF_WORK],
    },
    {
      provide: GetUserPreferenceUseCase,
      useFactory: (uow: AuthUnitOfWork) => new GetUserPreferenceUseCase(uow),
      inject: [AUTH_UNIT_OF_WORK],
    },
    {
      provide: GetActivityTagsUseCase,
      useFactory: (uow: AuthUnitOfWork) => new GetActivityTagsUseCase(uow),
      inject: [AUTH_UNIT_OF_WORK],
    },
    {
      provide: UpdateProfileUseCase,
      useFactory: (uow: AuthUnitOfWork) => new UpdateProfileUseCase(uow),
      inject: [AUTH_UNIT_OF_WORK],
    },
    ...[
      GetPublicHandleUseCase,
      RotatePublicHandleUseCase,
      DisablePublicHandleUseCase,
    ].map((useCase) => ({
      provide: useCase,
      useFactory: (uow: AuthUnitOfWork) => new useCase(uow),
      inject: [AUTH_UNIT_OF_WORK],
    })),
    {
      provide: ProfilePreferenceReader,
      useClass: TypeOrmProfilePreferenceReader,
    },
    AccessTokenStrategy,
    GoogleStrategy,
    GoogleIdTokenVerifier,
    AccessTokenGuard,
    RolesGuard,
  ],
  exports: [
    ACCESS_TOKEN_VALIDATOR,
    LocationPrivacyReader,
    ProfilePreferenceReader,
    UserDirectory,
    AccessTokenGuard,
    RolesGuard,
    UpdateProfileUseCase,
    GetPublicHandleUseCase,
    RotatePublicHandleUseCase,
    DisablePublicHandleUseCase,
    SaveUserPreferenceUseCase,
    GetUserPreferenceUseCase,
    GetActivityTagsUseCase,
    PrivacySelectedFriendPurge,
    ACCOUNT_LOCK_ADMINISTRATION,
  ],
})
export class AuthModule {}
