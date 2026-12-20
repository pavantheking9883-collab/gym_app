import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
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

export interface StoredObjectMetadata {
  contentLength: number;
  contentType: string | null;
}

export interface MediaStorageProvider {
  createPresignedUploadUrl(req: PresignedUploadRequest): Promise<string>;
  createPresignedDownloadUrl(objectKey: string, expiresInSec?: number): Promise<string>;
  headObject(objectKey: string): Promise<StoredObjectMetadata>;
  copyObject(sourceKey: string, destinationKey: string): Promise<void>;
  deleteObject(objectKey: string): Promise<void>;
}

export const MEDIA_STORAGE_PROVIDER_TOKEN = Symbol('MEDIA_STORAGE_PROVIDER');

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
  private s3Client: S3Client | null = null;
  private bucketName: string | null = null;

  constructor(private readonly configService: ConfigService) {}

  private getClientAndBucket(): { s3: S3Client; bucket: string } {
    if (this.s3Client && this.bucketName) {
      return { s3: this.s3Client, bucket: this.bucketName };
    }

    const bucket = this.configService.getOrThrow<string>('S3_BUCKET');
    const endpoint = this.configService.get<string>('S3_ENDPOINT');
    const s3 = new S3Client({
      region: this.configService.get<string>('S3_REGION', 'ap-south-1'),
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle: this.configService.get<boolean>('S3_FORCE_PATH_STYLE', true),
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>('S3_ACCESS_KEY'),
        secretAccessKey: this.configService.getOrThrow<string>('S3_SECRET_KEY'),
      },
    });

    this.s3Client = s3;
    this.bucketName = bucket;
    return { s3, bucket };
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
    const { s3, bucket } = this.getClientAndBucket();
    const cmd = new PutObjectCommand({
      Bucket: bucket,
      Key: req.objectKey,
      ContentType: req.mimeType,
      ContentLength: req.sizeBytes,
      ACL: 'private',
    });
    return getSignedUrl(s3, cmd, { expiresIn: 300 });
  }

  async createPresignedDownloadUrl(objectKey: string, expiresInSec = 180): Promise<string> {
    const safeTtl = Math.min(Math.max(expiresInSec, 30), 600);
    const { s3, bucket } = this.getClientAndBucket();
    const cmd = new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
    });
    return getSignedUrl(s3, cmd, { expiresIn: safeTtl });
  }

  async headObject(objectKey: string): Promise<StoredObjectMetadata> {
    const { s3, bucket } = this.getClientAndBucket();
    const res = await s3.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      }),
    );
    return {
      contentLength: typeof res.ContentLength === 'number' ? res.ContentLength : 0,
      contentType: res.ContentType ?? null,
    };
  }

  async copyObject(sourceKey: string, destinationKey: string): Promise<void> {
    const { s3, bucket } = this.getClientAndBucket();
    const encodedSource = sourceKey
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    await s3.send(
      new CopyObjectCommand({
        Bucket: bucket,
        CopySource: `${bucket}/${encodedSource}`,
        Key: destinationKey,
        ACL: 'private',
      }),
    );
  }

  async deleteObject(objectKey: string): Promise<void> {
    const { s3, bucket } = this.getClientAndBucket();
    await s3.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      }),
    );
  }
}
