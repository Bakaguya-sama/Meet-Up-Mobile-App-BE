import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import {
  FILE_STORAGE,
  type FileStoragePort,
} from '../../../infrastructure/files/file-storage.port';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGES: Record<string, { mimeType: string; format: string }> = {
  '.jpg': { mimeType: 'image/jpeg', format: 'jpg' },
  '.jpeg': { mimeType: 'image/jpeg', format: 'jpg' },
  '.png': { mimeType: 'image/png', format: 'png' },
  '.webp': { mimeType: 'image/webp', format: 'webp' },
};

export interface IncomingMediaImage {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  size: number;
}

@Injectable()
export class MediaUploadService {
  constructor(@Inject(FILE_STORAGE) private readonly storage: FileStoragePort) {}

  async uploadImage(actorId: string, file?: IncomingMediaImage) {
    if (!file?.buffer?.length || file.size !== file.buffer.length)
      throw new BadRequestException('An image file is required');
    if (file.size > MAX_IMAGE_BYTES)
      throw new BadRequestException('Image must be 5 MB or smaller');

    const extension = extname(file.fileName).toLowerCase();
    const allowed = ALLOWED_IMAGES[extension];
    if (!allowed || file.mimeType !== allowed.mimeType)
      throw new BadRequestException('Only JPEG, PNG, and WebP images are allowed');

    const detected = await fileTypeFromBuffer(file.buffer);
    if (!detected || detected.mime !== allowed.mimeType)
      throw new BadRequestException('Image content does not match its file type');

    const stored = await this.storage.upload({
      buffer: file.buffer,
      fileName: `image.${allowed.format}`,
      resourceType: 'image',
      key: `uploads/images/${actorId}/${randomUUID()}`,
      deliveryType: 'upload',
    });
    if (!stored.secureUrl || stored.deliveryType !== 'upload')
      throw new ServiceUnavailableException('Image URL could not be created');

    return {
      url: stored.secureUrl,
      assetId: stored.key,
      mimeType: allowed.mimeType,
      format: stored.format,
      bytes: stored.bytes,
    };
  }
}
