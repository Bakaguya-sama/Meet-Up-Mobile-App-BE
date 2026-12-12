import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import type { LoginWithGoogleInput } from '../../application/use-cases/login-with-google.use-case';

@Injectable()
export class GoogleIdTokenVerifier {
  private readonly client = new OAuth2Client();
  private readonly audiences: string[];

  constructor(config: ConfigService) {
    const webClientId = config.get<string>('auth.google.clientID');
    const mobileClientIds =
      config.get<string[]>('auth.google.mobileClientIds') ?? [];
    this.audiences = [
      ...new Set([webClientId, ...mobileClientIds].filter(Boolean)),
    ] as string[];
  }

  async verify(idToken: string): Promise<LoginWithGoogleInput> {
    if (!this.audiences.length)
      throw new ServiceUnavailableException(
        'Google ID-token login is not configured',
      );

    let payload;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.audiences,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Invalid Google ID token');
    }

    if (!payload?.sub || !payload.email || payload.email_verified !== true)
      throw new UnauthorizedException(
        'Google ID token must contain a verified email',
      );

    return {
      providerAccountId: payload.sub,
      email: payload.email,
      emailVerified: true,
      displayName:
        payload.name?.trim() ||
        [payload.given_name, payload.family_name].filter(Boolean).join(' ') ||
        payload.email,
      avatarUrl: payload.picture,
    };
  }
}
