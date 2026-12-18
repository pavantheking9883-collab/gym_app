import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { extname } from 'node:path';

export interface PresignedUploadRequest {
  gymId: string;
  objectKey: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface MediaStorageProvider {
  createPresignedUploadUrl(req: PresignedUploadRequest): Promise<string>;
  createPresignedDownloadUrl(objectKey: string, expiresInSec?: number): Promise<string>;
  deleteObject(objectKey: string): Promise<void>;
}

const ALLOWED_MIME_EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
  'video/mp4': ['.mp4'],
  'audio/mpeg': ['.mp3'],
};

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

@Injectable()
export class S3StorageService implements MediaStorageProvider {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService) {
    this.bucket = this.configService.getOrThrow<string>('S3_BUCKET');
    const endpoint = this.configService.get<string>('S3_ENDPOINT');

    this.s3 = new S3Client({
      region: this.configService.get<string>('S3_REGION', 'ap-south-1'),
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle: this.configService.get<boolean>('S3_FORCE_PATH_STYLE', true),
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>('S3_ACCESS_KEY'),
        secretAccessKey: this.configService.getOrThrow<string>('S3_SECRET_KEY'),
      },
    });
  }

  validateUploadRequest(req: PresignedUploadRequest): void {
    if (req.sizeBytes <= 0 || req.sizeBytes > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('File size exceeds allowed bounds (1B – 100MB)');
    }

    const allowedExts = ALLOWED_MIME_EXTENSIONS[req.mimeType];
    if (!allowedExts) {
      throw new BadRequestException(`Unsupported MIME type: ${req.mimeType}`);
    }

    const ext = extname(req.filename).toLowerCase();
    if (!allowedExts.includes(ext)) {
      throw new BadRequestException(`File extension ${ext} does not match MIME ${req.mimeType}`);
    }

    if (!req.objectKey.startsWith(`quarantine/${req.gymId}/`)) {
      throw new BadRequestException('Uploads must target tenant quarantine prefix');
    }
  }

  async createPresignedUploadUrl(req: PresignedUploadRequest): Promise<string> {
    this.validateUploadRequest(req);
    const cmd = new PutObjectCommand({
      Bucket: this.bucket,
      Key: req.objectKey,
      ContentType: req.mimeType,
      ContentLength: req.sizeBytes,
      ACL: 'private',
    });
    return getSignedUrl(this.s3, cmd, { expiresIn: 300 });
  }

  async createPresignedDownloadUrl(objectKey: string, expiresInSec = 180): Promise<string> {
    const safeTtl = Math.min(Math.max(expiresInSec, 30), 600);
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
    });
    return getSignedUrl(this.s3, cmd, { expiresIn: safeTtl });
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.s3.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
      }),
    );
  }
}
