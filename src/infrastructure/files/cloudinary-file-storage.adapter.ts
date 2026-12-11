import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { extname } from 'node:path';
import type { FileStoragePort, StoredFile } from './file-storage.port';

@Injectable()
export class CloudinaryFileStorageAdapter implements FileStoragePort {
  private readonly enabled: boolean;
  private readonly rootFolder: string;

  constructor(config: ConfigService) {
    this.enabled = config.get<boolean>('cloudinary.enabled') ?? false;
    this.rootFolder = config
      .getOrThrow<string>('files.rootFolder')
      .replace(/^\/+|\/+$/g, '');
    if (this.enabled)
      cloudinary.config({
        cloud_name: config.getOrThrow<string>('cloudinary.cloudName'),
        api_key: config.getOrThrow<string>('cloudinary.apiKey'),
        api_secret: config.getOrThrow<string>('cloudinary.apiSecret'),
        secure: true,
      });
  }
  async upload(input: {
    buffer: Buffer;
    fileName: string;
    resourceType: 'image' | 'video' | 'raw';
    key: string;
    deliveryType?: 'authenticated' | 'upload';
  }): Promise<StoredFile> {
    this.assertEnabled();
    const semanticKey =
      input.resourceType === 'raw'
        ? `${input.key}${extname(input.fileName).toLowerCase()}`
        : input.key;
    const publicId = `${this.rootFolder}/${semanticKey.replace(/^\/+/, '')}`;
    const response = await new Promise<{
      public_id: string;
      format: string;
      bytes: number;
      secure_url: string;
      duration?: number;
      eager?: Array<{ secure_url?: string; format?: string; status?: string }>;
    }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          public_id: publicId,
          resource_type: input.resourceType,
          type: input.deliveryType ?? 'authenticated',
          filename_override: input.fileName,
          use_filename: false,
          unique_filename: false,
          overwrite: true,
          ...(input.resourceType === 'video' && {
            eager: [
              {
                start_offset: '0',
                width: 640,
                height: 360,
                crop: 'fill',
                format: 'jpg',
              },
            ],
            eager_async: false,
          }),
        },
        (error, value) =>
          error
            ? reject(new Error('Cloudinary upload failed'))
            : value
              ? resolve(value)
              : reject(new Error('Cloudinary returned no asset')),
      );
      stream.end(input.buffer);
    });
    return {
      provider: 'cloudinary',
      key: response.public_id,
      resourceType: input.resourceType,
      format: response.format,
      bytes: response.bytes,
      deliveryType: input.deliveryType ?? 'authenticated',
      ...(input.deliveryType === 'upload' && { secureUrl: response.secure_url }),
      ...(response.duration !== undefined && {
        durationSeconds: response.duration,
      }),
      ...(input.resourceType === 'video' && {
        thumbnailUrl:
          response.eager?.find(
            (item) => item.format === 'jpg' && item.secure_url,
          )?.secure_url ?? null,
      }),
    };
  }
  async createPrivateDownloadUrl(
    input: StoredFile,
    expiresAt: Date,
  ): Promise<string> {
    this.assertEnabled();
    return cloudinary.utils.private_download_url(input.key, input.format, {
      resource_type: input.resourceType,
      type: input.deliveryType ?? 'authenticated',
      expires_at: Math.floor(expiresAt.getTime() / 1000),
      attachment: input.resourceType === 'raw',
    });
  }
  async delete(input: StoredFile): Promise<void> {
    if (this.enabled)
      await cloudinary.uploader.destroy(input.key, {
        resource_type: input.resourceType,
        type: input.deliveryType ?? 'authenticated',
        invalidate: true,
      });
  }
  private assertEnabled(): void {
    if (!this.enabled)
      throw new ServiceUnavailableException('File storage is not configured');
  }
}
