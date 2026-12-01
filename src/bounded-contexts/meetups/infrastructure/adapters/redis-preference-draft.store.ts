import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import type {
  PreferenceDraftSession,
  PreferenceDraftStore,
} from '../../application/ports/preference-draft-store.port';

const key = (id: string) => `meetup-preference:v2:{${id}}`;
const actorKey = (id: string) =>
  `meetup-preference:actor:v1:${createHash('sha256').update(id).digest('hex')}`;
const SAVE = `
if redis.call('GET', KEYS[2]) ~= ARGV[1] then return 0 end
if tonumber(ARGV[3]) <= 0 then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
return 1`;
const RENEW = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], 60000) end return 0`;
const AUDIO_LEASES = 'meetup-preference:audio:v1';
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;
const LIMIT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count`;
const SESSIONS = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[4]) then return 0 end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[3])
local latest = redis.call('ZREVRANGE', KEYS[1], 0, 0, 'WITHSCORES')
redis.call('PEXPIREAT', KEYS[1], tonumber(latest[2]))
return 1`;

@Injectable()
export class RedisPreferenceDraftStore implements PreferenceDraftStore {
  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  async load(id: string): Promise<PreferenceDraftSession | null> {
    const raw = await this.redis.get(key(id));
    return raw ? (JSON.parse(raw) as PreferenceDraftSession) : null;
  }
  async acquire(id: string): Promise<string | null> {
    const lease = randomUUID();
    return (await this.redis.setIfAbsent(`${key(id)}:lock`, lease, 60_000))
      ? lease
      : null;
  }
  async save(session: PreferenceDraftSession, lease: string): Promise<void> {
    const written = await this.redis.commandClient.eval(
      SAVE,
      2,
      key(session.id),
      `${key(session.id)}:lock`,
      lease,
      JSON.stringify(session),
      Math.max(0, session.expiresAt - Date.now()),
    );
    if (Number(written) !== 1)
      throw new Error('Preference draft lease expired');
  }
  async release(id: string, lease: string): Promise<void> {
    await this.redis.commandClient.eval(RELEASE, 1, `${key(id)}:lock`, lease);
  }
  async renew(id: string, lease: string): Promise<boolean> {
    return (
      Number(
        await this.redis.commandClient.eval(RENEW, 1, `${key(id)}:lock`, lease),
      ) === 1
    );
  }
  async acquireAudio(): Promise<string | null> {
    const lease = randomUUID();
    const now = Date.now();
    const acquired = await this.redis.commandClient.eval(
      SESSIONS,
      1,
      AUDIO_LEASES,
      now,
      now + 120_000,
      lease,
      8,
    );
    return Number(acquired) === 1 ? lease : null;
  }
  async releaseAudio(lease: string): Promise<void> {
    await this.redis.commandClient.zrem(AUDIO_LEASES, lease);
  }
  async allowRequest(actorId: string): Promise<boolean> {
    const identity = createHash('sha256').update(actorId).digest('hex');
    const minute = Math.floor(Date.now() / 60_000);
    const day = Math.floor(Date.now() / 86_400_000);
    const minuteCount = Number(
      await this.redis.commandClient.eval(
        LIMIT,
        1,
        `preference-rate:v2:${identity}:${minute}`,
        60,
      ),
    );
    if (
      minuteCount >
      (this.config.get<number>('aiPreference.requestsPerMinute') ?? 6)
    )
      return false;
    const dailyCount = Number(
      await this.redis.commandClient.eval(
        LIMIT,
        1,
        `preference-day:v2:${identity}:${day}`,
        86_400,
      ),
    );
    return (
      dailyCount <=
      (this.config.get<number>('aiPreference.requestsPerDay') ?? 60)
    );
  }
  async allowAdmission(actorId: string): Promise<boolean> {
    const identity = createHash('sha256').update(actorId).digest('hex');
    const window = Math.floor(Date.now() / 60_000);
    const count = Number(
      await this.redis.commandClient.eval(
        LIMIT,
        1,
        `preference-admission:v1:${identity}:${window}`,
        60,
      ),
    );
    return (
      count <=
      (this.config.get<number>('aiPreference.admissionPerMinute') ?? 30)
    );
  }
  async acquireActor(actorId: string): Promise<string | null> {
    const lease = randomUUID();
    return (await this.redis.setIfAbsent(actorKey(actorId), lease, 120_000))
      ? lease
      : null;
  }
  async releaseActor(actorId: string, lease: string): Promise<void> {
    await this.redis.commandClient.eval(RELEASE, 1, actorKey(actorId), lease);
  }
  async registerSession(
    actorId: string,
    sessionId: string,
    expiresAt: number,
  ): Promise<boolean> {
    const now = Date.now();
    return (
      Number(
        await this.redis.commandClient.eval(
          SESSIONS,
          1,
          `${actorKey(actorId)}:sessions`,
          now,
          expiresAt,
          sessionId,
          this.config.get<number>('aiPreference.maxActiveSessions') ?? 5,
        ),
      ) === 1
    );
  }
}
