import { afterEach, describe, expect, it } from "vitest";
import {
  LocalObjectStore,
  S3ObjectStore,
  createObjectStoreFromEnv,
  resetObjectStoreForTests,
} from "./object-store";

afterEach(() => {
  delete process.env.S3_BUCKET;
  delete process.env.S3_ENDPOINT;
  resetObjectStoreForTests();
});

describe("createObjectStoreFromEnv", () => {
  it("selects the S3 store when a bucket is configured", () => {
    process.env.S3_BUCKET = "invoices";
    expect(createObjectStoreFromEnv()).toBeInstanceOf(S3ObjectStore);
  });

  it("falls back to the local filesystem store", () => {
    expect(createObjectStoreFromEnv()).toBeInstanceOf(LocalObjectStore);
  });
});
