import type { LocationPort } from '../ports/location.port';
import type { ReadLocationAccess } from '../services/location-access.service';
import { LocationAccessService } from '../services/location-access.service';

export class GetLatestLocationQuery {
  constructor(
    private readonly access: LocationAccessService,
    private readonly locations: LocationPort,
  ) {}

  async execute(input: ReadLocationAccess) {
    const sample =
      input.scope === 'meetup' && input.meetupId
        ? ((await this.locations.get(input.ownerId, input.meetupId)) ??
          (await this.locations.get(input.ownerId)))
        : await this.locations.get(input.ownerId, undefined);
    if (!sample) return null;
    return this.access.projectForViewer(input, sample);
  }
}
