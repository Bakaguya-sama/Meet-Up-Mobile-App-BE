import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisService } from '../src/infrastructure/redis/redis.service';
import { RedisPreferenceDraftStore } from '../src/bounded-contexts/meetups/infrastructure/adapters/redis-preference-draft.store';

const redisUrl = process.env.PREFERENCE_TEST_REDIS_URL;
const integration = redisUrl ? describe : describe.skip;
integration(
  'preference admission against explicitly configured test Redis',
  () => {
    let client: Redis;
    let store: RedisPreferenceDraftStore;
    beforeAll(() => {
      client = new Redis(redisUrl!, { maxRetriesPerRequest: 1 });
      store = new RedisPreferenceDraftStore(
        new RedisService(client),
        new ConfigService({ aiPreference: { maxActiveSessions: 2 } }),
      );
    });
    afterAll(async () => {
      if (client) await client.quit();
    });
    it('serializes concurrent actor requests and releases only the matching lease', async () => {
      const actor = randomUUID();
      const leases = await Promise.all(
        Array.from({ length: 10 }, () => store.acquireActor(actor)),
      );
      const acquired = leases.filter(
        (lease): lease is string => lease !== null,
      );
      expect(acquired).toHaveLength(1);
      await store.releaseActor(actor, 'wrong');
      expect(await store.acquireActor(actor)).toBeNull();
      await store.releaseActor(actor, acquired[0]);
      const next = await store.acquireActor(actor);
      expect(next).toBeTruthy();
      await store.releaseActor(actor, next!);
    });
    it('limits live sessions', async () => {
      const actor = randomUUID();
      const expiry = Date.now() + 10000;
      expect(await store.registerSession(actor, randomUUID(), expiry)).toBe(
        true,
      );
      expect(await store.registerSession(actor, randomUUID(), expiry)).toBe(
        true,
      );
      expect(await store.registerSession(actor, randomUUID(), expiry)).toBe(
        false,
      );
    });
    it('admits only eight concurrent audio parses across actors and reopens a released slot', async () => {
      const slots = await Promise.all(
        Array.from({ length: 12 }, () => store.acquireAudio()),
      );
      const active = slots.filter((slot): slot is string => slot !== null);
      try {
        expect(active).toHaveLength(8);
        await store.releaseAudio(active.pop()!);
        const replacement = await store.acquireAudio();
        if (replacement) active.push(replacement);
        expect(replacement).toBeTruthy();
      } finally {
        await Promise.all(active.map((slot) => store.releaseAudio(slot)));
      }
    });
    it('recovers after real Redis expiry and fences a former lease holder', async () => {
      const actor = randomUUID();
      const draft = randomUUID();
      const lease = await store.acquire(draft);
      expect(lease).toBeTruthy();
      const lockKey = `meetup-preference:v2:{${draft}}:lock`;
      await client.pexpire(lockKey, 1);
      for (
        let attempt = 0;
        attempt < 30 && (await client.exists(lockKey));
        attempt++
      ) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const replacement = await store.acquire(draft);
      expect(replacement).toBeTruthy();
      await store.release(draft, lease!);
      expect(await store.acquire(draft)).toBeNull();
      await store.release(draft, replacement!);
      const expiry = Date.now() + 100;
      expect(await store.registerSession(actor, randomUUID(), expiry)).toBe(
        true,
      );
      expect(await store.registerSession(actor, randomUUID(), expiry)).toBe(
        true,
      );
      expect(await store.registerSession(actor, randomUUID(), expiry)).toBe(
        false,
      );
      for (let attempt = 0; attempt < 60 && Date.now() <= expiry; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(
        await store.registerSession(actor, randomUUID(), Date.now() + 5_000),
      ).toBe(true);
    });
  },
);
