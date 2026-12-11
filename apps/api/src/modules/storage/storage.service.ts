import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash, randomBytes } from 'crypto';
import { createReadStream, existsSync, mkdirSync, promises as fs } from 'fs';
import path from 'path';

type UploadGrant = {
  url: string;
  key: string;
  expiresIn: number;
  mode: 's3' | 'direct';
  uploadToken?: string;
};

@Injectable()
export class StorageService {
  private client: S3Client | null = null;
  private bucket: string;
  private expires: number;
  private driver: 'local' | 's3';
  private localRoot: string;
  private apiPublicUrl: string;
  private uploadTokens = new Map<string, { key: string; expiresAt: number }>();

  constructor(private config: ConfigService) {
    this.driver = (config.get('STORAGE_DRIVER') || 'local') as 'local' | 's3';
    this.bucket = config.get<string>('S3_BUCKET', 'pms-screenshots');
    this.expires = Number(config.get('SCREENSHOT_URL_EXPIRES_SECONDS', 300));
    this.localRoot = path.resolve(
      process.cwd(),
      config.get('LOCAL_STORAGE_PATH', '.storage'),
    );
    this.apiPublicUrl = config.get(
      'API_PUBLIC_URL',
      `http://localhost:${config.get('API_PORT', 4000)}/${config.get('API_PREFIX', 'api/v1')}`,
    );

    if (this.driver === 'local' && !existsSync(this.localRoot)) {
      mkdirSync(this.localRoot, { recursive: true });
    }

    if (this.driver === 's3') {
      this.client = new S3Client({
        region: config.get('S3_REGION', 'us-east-1'),
        endpoint: config.get<string>('S3_ENDPOINT'),
        forcePathStyle: config.get('S3_FORCE_PATH_STYLE', 'true') === 'true',
        credentials: {
          accessKeyId: config.getOrThrow('S3_ACCESS_KEY'),
          secretAccessKey: config.getOrThrow('S3_SECRET_KEY'),
        },
      });
    }
  }

  async getUploadUrl(key: string, contentType: string): Promise<UploadGrant> {
    if (this.driver === 'local') {
      const uploadToken = randomBytes(24).toString('hex');
      this.uploadTokens.set(uploadToken, {
        key,
        expiresAt: Date.now() + this.expires * 1000,
      });
      return {
        url: `${this.apiPublicUrl}/agent/screenshots/direct-upload`,
        key,
        expiresIn: this.expires,
        mode: 'direct',
        uploadToken,
      };
    }

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    const url = await getSignedUrl(this.client!, command, { expiresIn: this.expires });
    return { url, key, expiresIn: this.expires, mode: 's3' };
  }

  async saveDirectUpload(uploadToken: string, body: Buffer, contentType: string) {
    const grant = this.uploadTokens.get(uploadToken);
    if (!grant || grant.expiresAt < Date.now()) {
      throw new Error('Invalid or expired upload token');
    }
    this.uploadTokens.delete(uploadToken);
    return this.putObject(grant.key, body, contentType);
  }

  async putObject(key: string, body: Buffer, contentType: string) {
    if (this.driver === 'local') {
      const fullPath = path.join(this.localRoot, key);
      mkdirSync(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, body);
      return {
        key,
        sizeBytes: body.length,
        contentType,
        checksum: createHash('sha256').update(body).digest('hex'),
      };
    }

    await this.client!.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
    return {
      key,
      sizeBytes: body.length,
      contentType,
      checksum: createHash('sha256').update(body).digest('hex'),
    };
  }

  async getDownloadUrl(key: string) {
    if (this.driver === 'local') {
      const downloadToken = randomBytes(24).toString('hex');
      this.uploadTokens.set(`dl:${downloadToken}`, {
        key,
        expiresAt: Date.now() + this.expires * 1000,
      });
      return {
        url: `${this.apiPublicUrl}/monitoring/screenshots/file?token=${downloadToken}`,
        expiresIn: this.expires,
      };
    }

    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    const url = await getSignedUrl(this.client!, command, { expiresIn: this.expires });
    return { url, expiresIn: this.expires };
  }

  resolveLocalDownload(token: string) {
    const grant = this.uploadTokens.get(`dl:${token}`);
    if (!grant || grant.expiresAt < Date.now()) return null;
    this.uploadTokens.delete(`dl:${token}`);
    return this.openLocalFile(grant.key);
  }

  openLocalFile(key: string) {
    const fullPath = path.join(this.localRoot, key);
    if (!existsSync(fullPath)) return null;
    return { path: fullPath, stream: createReadStream(fullPath) };
  }

  getDriver() {
    return this.driver;
  }

  async deleteObject(key: string) {
    if (this.driver === 'local') {
      const fullPath = path.join(this.localRoot, key);
      if (existsSync(fullPath)) await fs.unlink(fullPath);
      return;
    }
    await this.client!.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
