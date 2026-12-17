import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { MomentsService } from '../../application/moments.service';

@Injectable()
export class MomentsMediaCleanupWorker
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(MomentsMediaCleanupWorker.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly moments: MomentsService) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.runCleanup(), 30_000);
    this.timer.unref();
    void this.runCleanup();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async runCleanup(): Promise<void> {
    try {
      await this.moments.retryCleanup();
    } catch {
      this.logger.warn('Moment media cleanup retry failed');
    }
  }
}
