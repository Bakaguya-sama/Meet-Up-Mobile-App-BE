import type { Server } from 'node:http';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.use(json({ limit: '4mb' }));
  app.use(urlencoded({ limit: '4mb', extended: true }));

  const config = app.get(ConfigService);
  const port = config.getOrThrow<number>('app.port');

  configureApp(app);
  const server = (await app.listen(port)) as Server;
  // Exceed Node's 5s default so Android OkHttp pooled connections don't hit EOF/reset mid-reuse.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

void bootstrap();
