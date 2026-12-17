import {
    Injectable,
    InternalServerErrorException,
    Logger,
    OnModuleInit,
} from '@nestjs/common';
import {
    CreateBucketCommand,
    DeleteObjectCommand,
    HeadBucketCommand,
    HeadObjectCommand,
    PutBucketPolicyCommand,
    PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import {
    isCloudflareR2Endpoint,
    isLoopbackEndpoint,
    keyFromStoredUrl,
    privateKeyFromStoredUrl,
    privateStorageBucket,
    publicEndpoint,
    s3Client,
    storageBucket,
    storageEndpoint,
    storedPrivateUrl,
    storedUrl,
} from './media-url';

const UPLOAD_URL_TTL_SECONDS = 600;

type S3ErrorShape = {
    name?: string;
    Code?: string;
    code?: string;
    message?: string;
    $metadata?: {
        httpStatusCode?: number;
    };
};

function getS3ErrorInfo(error: unknown): {
    status?: number;
    code: string;
    message: string;
} {
    if (!error || typeof error !== 'object') {
        return { code: '', message: String(error ?? '') };
    }

    const err = error as S3ErrorShape;
    return {
        status: err.$metadata?.httpStatusCode,
        code: err.Code ?? err.code ?? err.name ?? '',
        message: err.message ?? '',
    };
}

function isAccessDeniedError(error: unknown): boolean {
    const { status, code, message } = getS3ErrorInfo(error);
    return (
        status === 403 ||
        ['AccessDenied', 'Forbidden', 'UnauthorizedAccess', '403'].includes(code) ||
        /access\s*denied|forbidden/i.test(message)
    );
}

function isNotFoundError(error: unknown): boolean {
    const { status, code } = getS3ErrorInfo(error);
    return (
        status === 404 ||
        ['NotFound', 'NoSuchBucket', '404'].includes(code)
    );
}

function isBucketAlreadyExistsError(error: unknown): boolean {
    const { status, code } = getS3ErrorInfo(error);
    return (
        status === 409 ||
        ['BucketAlreadyOwnedByYou', 'BucketAlreadyExists'].includes(code)
    );
}

function isNotImplementedError(error: unknown): boolean {
    const { status, code } = getS3ErrorInfo(error);
    return status === 501 || code === 'NotImplemented';
}

// Kho tệp theo chuẩn S3: MinIO trong Docker khi phát triển, S3/R2/... khi triển khai (chỉ đổi biến môi trường).
@Injectable()
export class StorageService implements OnModuleInit {
    private readonly logger = new Logger(StorageService.name);
    private readonly endpoint = storageEndpoint();
    private readonly bucket = storageBucket();
    private readonly privateBucket = privateStorageBucket();
    private readonly client = s3Client(this.endpoint);

    // Tạo bucket đọc công khai và bucket riêng tư nếu chưa có. Kho tệp chưa bật thì API vẫn chạy,
    // chỉ việc tải tệp báo lỗi. Với R2 API Token chỉ có quyền Object Read & Write, bỏ qua AccessDenied
    // khi kiểm tra/tạo bucket vì bucket đã được tạo sẵn trên dashboard.
    async onModuleInit(): Promise<void> {
        await this.ensureBucket(this.privateBucket, false);
        await this.ensureBucket(this.bucket, true);
    }

    private async ensureBucket(bucketName: string, isPublic: boolean): Promise<void> {
        try {
            await this.client.send(new HeadBucketCommand({ Bucket: bucketName }));
            return;
        } catch (error) {
            if (isAccessDeniedError(error)) {
                this.logger.warn(
                    `Skipping startup bucket check for "${bucketName}" (AccessDenied — assuming bucket already exists for object-scoped credentials).`,
                );
                return;
            }

            if (!isNotFoundError(error)) {
                const hint = isLoopbackEndpoint(this.endpoint)
                    ? ' Start it with "docker compose up -d" at the repository root.'
                    : '';
                this.logger.warn(
                    `Storage check for "${bucketName}" failed (${(error as Error).message}).${hint}`,
                );
                return;
            }
        }

        try {
            await this.client.send(new CreateBucketCommand({ Bucket: bucketName }));

            if (isPublic && !isCloudflareR2Endpoint(this.endpoint)) {
                try {
                    await this.client.send(
                        new PutBucketPolicyCommand({
                            Bucket: bucketName,
                            Policy: JSON.stringify({
                                Version: '2012-10-17',
                                Statement: [
                                    {
                                        Effect: 'Allow',
                                        Principal: '*',
                                        Action: ['s3:GetObject'],
                                        Resource: [`arn:aws:s3:::${bucketName}/*`],
                                    },
                                ],
                            }),
                        }),
                    );
                } catch (policyError) {
                    if (
                        isAccessDeniedError(policyError) ||
                        isNotImplementedError(policyError)
                    ) {
                        this.logger.warn(
                            `Skipping bucket policy for "${bucketName}" (${(policyError as Error).message}).`,
                        );
                    } else {
                        this.logger.warn(
                            `Failed to set public policy for "${bucketName}" (${(policyError as Error).message}).`,
                        );
                    }
                }
            }

            this.logger.log(
                `Created ${isPublic ? 'public' : 'private'} bucket "${bucketName}"`,
            );
        } catch (createError) {
            if (isAccessDeniedError(createError)) {
                this.logger.warn(
                    `Skipping bucket creation for "${bucketName}" (AccessDenied — assuming bucket already exists for object-scoped credentials).`,
                );
                return;
            }

            if (isBucketAlreadyExistsError(createError)) {
                return;
            }

            const hint = isLoopbackEndpoint(this.endpoint)
                ? ' Start it with "docker compose up -d" at the repository root.'
                : '';
            this.logger.warn(
                `Storage is not reachable (${(createError as Error).message}).${hint}`,
            );
        }
    }

    // Trả về giá trị để lưu vào database ("s3:<key>", hoặc "s3p:<key>" khi riêng tư), không phải URL đầy đủ.
    async upload(
        file: Express.Multer.File,
        storagePath: string,
        options: { private?: boolean } = {},
    ): Promise<string> {
        try {
            await this.client.send(
                new PutObjectCommand({
                    Bucket: options.private ? this.privateBucket : this.bucket,
                    Key: storagePath,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                }),
            );
        } catch (error) {
            throw new InternalServerErrorException(
                `Storage upload failed: ${(error as Error).message}`,
            );
        }

        return options.private ? storedPrivateUrl(storagePath) : storedUrl(storagePath);
    }

    // URL có chữ ký để điện thoại PUT tệp thẳng vào kho, không đi qua API.
    // Chữ ký gắn với host, nên phải ký đúng địa chỉ mà client sẽ gọi.
    // Chỉ dùng cho tệp bài viết và tin, nên luôn vào bucket riêng tư (lưu "s3p:<key>", đọc bằng URL có chữ ký).
    async createUploadUrl(
        storagePath: string,
        contentType: string,
        requestHost?: string,
    ): Promise<string> {
        return getSignedUrl(
            s3Client(publicEndpoint(requestHost)),
            new PutObjectCommand({
                Bucket: this.privateBucket,
                Key: storagePath,
                ContentType: contentType,
            }),
            { expiresIn: UPLOAD_URL_TTL_SECONDS },
        );
    }

    // Kích thước và loại tệp thật của tệp tải lên qua createUploadUrl (bucket riêng tư); null khi không có.
    async head(
        storagePath: string,
    ): Promise<{ size: number; contentType: string } | null> {
        try {
            const object = await this.client.send(
                new HeadObjectCommand({ Bucket: this.privateBucket, Key: storagePath }),
            );

            return {
                size: object.ContentLength ?? 0,
                contentType: object.ContentType ?? '',
            };
        } catch {
            return null;
        }
    }

    // Xóa theo giá trị đã lưu; bỏ qua URL ngoài kho (ảnh Google, ảnh cũ trên Supabase) và lỗi storage.
    async removeByUrls(urls: (string | null | undefined)[]): Promise<void> {
        const removals = urls.flatMap((url) => {
            const key = keyFromStoredUrl(url);
            const privateKey = privateKeyFromStoredUrl(url);

            if (key) {
                return [this.remove(key)];
            }

            return privateKey ? [this.remove(privateKey, this.privateBucket)] : [];
        });

        await Promise.allSettled(removals);
    }

    async remove(storagePath: string, bucket = this.bucket): Promise<void> {
        try {
            await this.client.send(
                new DeleteObjectCommand({ Bucket: bucket, Key: storagePath }),
            );
        } catch (error) {
            throw new InternalServerErrorException(
                `Storage delete failed: ${(error as Error).message}`,
            );
        }
    }
}
