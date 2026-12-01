import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PLACE_SEARCH } from '../../src/bounded-contexts/recommendations/application/ports/place-search.port';
import { ROUTE_MATRIX } from '../../src/bounded-contexts/recommendations/application/ports/route-matrix.port';
import { RecommendationsModule } from '../../src/bounded-contexts/recommendations/recommendations.module';
import { configureApp } from '../../src/configure-app';
import { configuration } from '../../src/infrastructure/config/configuration';
import { validateEnvironment } from '../../src/infrastructure/config/environment.validation';
import { DatabaseModule } from '../../src/infrastructure/database/typeorm/database.module';
import { RedisModule } from '../../src/infrastructure/redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnvironment,
    }),
    DatabaseModule,
    RedisModule,
    RecommendationsModule,
  ],
})
class CrashTestModule {}

async function start(): Promise<void> {
  const fixture = await Test.createTestingModule({ imports: [CrashTestModule] })
    .overrideProvider(PLACE_SEARCH)
    .useValue({
      searchPage: () => {
        process.send?.({ phase: 'provider' });
        return new Promise(() => {});
      },
    })
    .overrideProvider(ROUTE_MATRIX)
    .useValue({
      calculateBatch: () => {
        throw new Error('Unexpected Routes call');
      },
    })
    .compile();
  const app = fixture.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  process.send?.({ port: app.getHttpServer().address().port });
}

void start().catch((error: unknown) => {
  process.stderr.write(String(error));
  process.exitCode = 1;
  process.disconnect?.();
});
