import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import { GoogleIdTokenVerifier } from './google-id-token-verifier.service';

describe('GoogleIdTokenVerifier', () => {
  const verifyIdToken = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');
  const makeVerifier = (
    mobileClientIds = 'android-client, ios-client',
    webClientId = 'web-client',
  ) => {
    const values: Record<string, unknown> = {
      'auth.google.clientID': webClientId,
      'auth.google.mobileClientIds': mobileClientIds
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    };
    return new GoogleIdTokenVerifier({
      get: (key: string) => values[key],
    } as ConfigService);
  };

  beforeEach(() => verifyIdToken.mockReset());

  it('verifies against configured web and native audiences and returns a trusted identity', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-subject',
        email: 'person@example.com',
        email_verified: true,
        name: ' Person Name ',
        picture: 'https://example.com/avatar.png',
      }),
    } as never);
    const verifier = makeVerifier();

    await expect(verifier.verify('signed-google-token')).resolves.toEqual({
      providerAccountId: 'google-subject',
      email: 'person@example.com',
      emailVerified: true,
      displayName: 'Person Name',
      avatarUrl: 'https://example.com/avatar.png',
    });
    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: 'signed-google-token',
      audience: ['web-client', 'android-client', 'ios-client'],
    });
  });

  it('rejects tokens without a verified email', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-subject',
        email: 'person@example.com',
      }),
    } as never);
    await expect(makeVerifier().verify('token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('fails clearly when no OAuth audiences are configured', async () => {
    await expect(makeVerifier('', '').verify('token')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(verifyIdToken).not.toHaveBeenCalled();
  });
});
