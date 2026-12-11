export type FileResourceType = 'image' | 'raw';

export interface StoredFile {
  provider: 'cloudinary';
  key: string;
  resourceType: FileResourceType;
  format: string;
  bytes: number;
  deliveryType?: 'authenticated' | 'upload';
  secureUrl?: string;
}

export interface FileStoragePort {
  upload(input: {
    buffer: Buffer;
    fileName: string;
    resourceType: FileResourceType;
    key: string;
    deliveryType?: 'authenticated' | 'upload';
  }): Promise<StoredFile>;
  createPrivateDownloadUrl(input: StoredFile, expiresAt: Date): Promise<string>;
  delete(input: StoredFile): Promise<void>;
}

export const FILE_STORAGE = Symbol('FILE_STORAGE');
