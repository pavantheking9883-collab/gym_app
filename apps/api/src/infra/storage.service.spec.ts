import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { S3StorageService } from './storage.service';

const mockConfig = {
  getOrThrow: (k: string) =>
    ({
      S3_BUCKET: 'gym-private-assets',
      S3_ACCESS_KEY: 'key',
      S3_SECRET_KEY: 'secret',
    })[k] ?? '',
  get: (_k: string, def?: unknown) => def,
} as unknown as ConfigService;

describe('S3StorageService security validation', () => {
  const service = new S3StorageService(mockConfig);

  it('accepts valid tenant-quarantined image upload', () => {
    expect(() =>
      service.validateUploadRequest({
        gymId: 'gym-1',
        objectKey: 'quarantine/gym-1/avatar.jpg',
        filename: 'avatar.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
      }),
    ).not.toThrow();
  });

  it('rejects mismatched extension or disallowed MIME type', () => {
    expect(() =>
      service.validateUploadRequest({
        gymId: 'gym-1',
        objectKey: 'quarantine/gym-1/evil.svg',
        filename: 'evil.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 1024,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects uploads outside tenant quarantine prefix', () => {
    expect(() =>
      service.validateUploadRequest({
        gymId: 'gym-1',
        objectKey: 'public/avatar.png',
        filename: 'avatar.png',
        mimeType: 'image/png',
        sizeBytes: 1024,
      }),
    ).toThrow(BadRequestException);
  });
});
