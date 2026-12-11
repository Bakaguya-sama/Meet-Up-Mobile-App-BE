import { BadRequestException } from '@nestjs/common';
import { MediaUploadService } from './media-upload.service';
import type { FileStoragePort } from '../../../infrastructure/files/file-storage.port';

describe('MediaUploadService', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=',
    'base64',
  );
  let storage: jest.Mocked<FileStoragePort>;
  let service: MediaUploadService;

  beforeEach(() => {
    storage = {
      upload: jest.fn().mockResolvedValue({
        provider: 'cloudinary',
        key: 'mobile-meetup/uploads/images/user-1/asset-1',
        resourceType: 'image',
        format: 'png',
        bytes: png.length,
        deliveryType: 'upload',
        secureUrl: 'https://res.cloudinary.com/example/image/upload/asset.png',
      }),
      createPrivateDownloadUrl: jest.fn(),
      delete: jest.fn(),
    };
    service = new MediaUploadService(storage);
  });

  it('uploads a validated image and returns its stable Cloudinary URL', async () => {
    const result = await service.uploadImage('user-1', {
      buffer: png,
      fileName: 'avatar.png',
      mimeType: 'image/png',
      size: png.length,
    });

    expect(result.url).toBe(
      'https://res.cloudinary.com/example/image/upload/asset.png',
    );
    expect(storage.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        resourceType: 'image',
        deliveryType: 'upload',
        key: expect.stringMatching(/^uploads\/images\/user-1\//),
      }),
    );
  });

  it('rejects an image whose declared MIME type does not match its extension', async () => {
    await expect(
      service.uploadImage('user-1', {
        buffer: png,
        fileName: 'avatar.jpg',
        mimeType: 'image/jpeg',
        size: png.length,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('rejects content that does not match the declared image type', async () => {
    const invalid = Buffer.from('not an image');
    await expect(
      service.uploadImage('user-1', {
        buffer: invalid,
        fileName: 'avatar.png',
        mimeType: 'image/png',
        size: invalid.length,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(storage.upload).not.toHaveBeenCalled();
  });
});
