import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newUUID } from "@invoice/domain";
import S3rver from "s3rver";
import { S3ObjectStore } from "./object-store";
import { sha256 } from "./security";

const bucket = "invoice-test";

describe("S3ObjectStore against an S3 server", () => {
  let instance: S3rver;
  let client: S3Client;
  let store: S3ObjectStore;
  let dataDir: string;

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), "s3rver-"));
    instance = new S3rver({ address: "127.0.0.1", port: 0, silent: true, directory: dataDir });
    const info = await instance.run();
    client = new S3Client({
      region: "us-east-1",
      endpoint: `http://${info.address}:${info.port}`,
      forcePathStyle: true,
      credentials: { accessKeyId: "S3RVER", secretAccessKey: "S3RVER" },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    store = new S3ObjectStore({ bucket, client });
  });

  afterAll(async () => {
    client?.destroy();
    await new Promise<void>((resolve) => instance?.close(() => resolve()));
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("stores, reads, and checks objects through the S3 API", async () => {
    const tenantId = newUUID();
    const data = Buffer.from("hello s3");
    const stored = await store.put({ tenantId, data, filename: "invoice.xml" });
    expect(stored.sha256).toBe(sha256(data));
    expect(stored.sizeBytes).toBe(data.length);
    expect(await store.exists(tenantId, stored.objectId)).toBe(true);
    expect((await store.get(tenantId, stored.objectId))?.toString("utf8")).toBe("hello s3");
  });

  it("isolates tenants and reports missing objects", async () => {
    const tenantA = newUUID();
    const tenantB = newUUID();
    const stored = await store.put({
      tenantId: tenantA,
      data: Buffer.from("tenant a"),
      filename: "a.xml",
    });
    expect(await store.get(tenantB, stored.objectId)).toBeNull();
    expect(await store.exists(tenantB, stored.objectId)).toBe(false);
  });
});
