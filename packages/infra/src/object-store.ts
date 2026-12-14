import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { type UUID, newUUID } from "@invoice/domain";
import { sha256 } from "./security";

export interface StoredObject {
  objectId: UUID;
  path: string;
  sizeBytes: number;
  sha256: string;
}

export interface ObjectStore {
  put(input: { tenantId: UUID; data: Buffer; filename: string }): StoredObject;
  get(tenantId: UUID, objectId: UUID): Buffer | null;
  exists(tenantId: UUID, objectId: UUID): boolean;
}

export interface AsyncObjectStore {
  put(input: { tenantId: UUID; data: Buffer; filename: string }): Promise<StoredObject>;
  get(tenantId: UUID, objectId: UUID): Promise<Buffer | null>;
  exists(tenantId: UUID, objectId: UUID): Promise<boolean>;
}

export class LocalObjectStore implements ObjectStore {
  constructor(private readonly root: string) {
    mkdirSync(this.root, { recursive: true });
  }

  private objectPath(tenantId: UUID, objectId: UUID): string {
    return join(this.root, "quarantine", tenantId, objectId);
  }

  put(input: { tenantId: UUID; data: Buffer; filename: string }): StoredObject {
    const objectId = newUUID();
    const directory = join(this.root, "quarantine", input.tenantId);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const path = this.objectPath(input.tenantId, objectId);
    writeFileSync(path, input.data, { mode: 0o600, flag: "wx" });
    return {
      objectId,
      path,
      sizeBytes: input.data.length,
      sha256: sha256(input.data),
    };
  }

  get(tenantId: UUID, objectId: UUID): Buffer | null {
    const path = this.objectPath(tenantId, objectId);
    return existsSync(path) ? readFileSync(path) : null;
  }

  exists(tenantId: UUID, objectId: UUID): boolean {
    return existsSync(this.objectPath(tenantId, objectId));
  }
}

export interface S3ObjectStoreOptions {
  bucket: string;
  client?: S3Client;
  region?: string;
  endpoint?: string;
  forcePathStyle?: boolean;
  credentials?: {
    accessKeyId: string;
    secretAccessKey: string;
  };
}

function isNotFound(error: unknown): boolean {
  const candidate = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.$metadata?.httpStatusCode === 404 ||
    candidate.name === "NotFound" ||
    candidate.name === "NoSuchKey"
  );
}

async function readS3Body(body: unknown): Promise<Buffer> {
  if (!body) throw new Error("Empty object body");
  if (Buffer.isBuffer(body)) return body;
  if (typeof body === "string") return Buffer.from(body);
  if (body instanceof Uint8Array) return Buffer.from(body);
  const stream = body as { transformToByteArray?: () => Promise<Uint8Array> };
  if (typeof stream.transformToByteArray === "function") {
    return Buffer.from(await stream.transformToByteArray());
  }
  throw new Error("Unsupported object body");
}

export class S3ObjectStore implements AsyncObjectStore {
  private readonly bucket: string;
  private readonly client: S3Client;

  constructor(options: S3ObjectStoreOptions) {
    this.bucket = options.bucket;
    this.client =
      options.client ??
      new S3Client({
        region: options.region ?? "us-east-1",
        endpoint: options.endpoint,
        forcePathStyle: options.forcePathStyle ?? false,
        credentials: options.credentials,
      });
  }

  private objectKey(tenantId: UUID, objectId: UUID): string {
    return `quarantine/${tenantId}/${objectId}`;
  }

  async put(input: { tenantId: UUID; data: Buffer; filename: string }): Promise<StoredObject> {
    const objectId = newUUID();
    const path = this.objectKey(input.tenantId, objectId);
    const sha256Value = sha256(input.data);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: path,
        Body: input.data,
        Metadata: {
          tenantId: input.tenantId,
          filename: input.filename,
        },
      }),
    );
    return {
      objectId,
      path,
      sizeBytes: input.data.length,
      sha256: sha256Value,
    };
  }

  async get(tenantId: UUID, objectId: UUID): Promise<Buffer | null> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(tenantId, objectId),
        }),
      );
      return await readS3Body(result.Body);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async exists(tenantId: UUID, objectId: UUID): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(tenantId, objectId),
        }),
      );
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }
}

export function createS3ObjectStoreFromEnv(): S3ObjectStore {
  const bucket = process.env.S3_BUCKET;
  if (!bucket) throw new Error("S3_BUCKET is required");
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  return new S3ObjectStore({
    bucket,
    region: process.env.S3_REGION ?? "us-east-1",
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
  });
}

export function defaultObjectStoreRoot(): string {
  return process.env.INVOICE_OBJECT_STORE_PATH ?? "data/objects";
}

let sharedStore: LocalObjectStore | undefined;

export function getObjectStore(root = defaultObjectStoreRoot()): LocalObjectStore {
  if (!sharedStore) sharedStore = new LocalObjectStore(root);
  return sharedStore;
}

export function resetObjectStoreForTests(): void {
  sharedStore = undefined;
}
