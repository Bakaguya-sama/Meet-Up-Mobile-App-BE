export type MomentResourceType = 'image' | 'video' | 'raw';

export interface MomentStoredFile {
  provider: 'cloudinary';
  key: string;
  resourceType: MomentResourceType;
  format: string;
  bytes: number;
  deliveryType?: 'authenticated' | 'upload';
  secureUrl?: string;
  durationSeconds?: number | null;
  thumbnailUrl?: string | null;
}

export interface MomentMediaStoragePort {
  upload(input: {
    buffer: Buffer;
    fileName: string;
    resourceType: MomentResourceType;
    key: string;
    deliveryType?: 'authenticated' | 'upload';
  }): Promise<MomentStoredFile>;
  createPrivateDownloadUrl(
    input: MomentStoredFile,
    expiresAt: Date,
  ): Promise<string>;
  delete(input: MomentStoredFile): Promise<void>;
}

export const MOMENT_MEDIA_STORAGE = Symbol('MOMENT_MEDIA_STORAGE');
