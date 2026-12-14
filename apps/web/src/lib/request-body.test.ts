import { describe, expect, it } from "vitest";
import { MAX_JSON_BODY_BYTES, readJsonObject } from "./request-body";

const encoder = new TextEncoder();

function streamRequest(chunks: string[], headers: Record<string, string> = {}): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Request("http://localhost/test", {
    method: "POST",
    headers,
    body: stream,
    duplex: "half",
  } as RequestInit);
}

describe("readJsonObject", () => {
  it("parses a JSON object", async () => {
    const request = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ hello: "world", count: 2 }),
    });
    await expect(readJsonObject(request, "de")).resolves.toEqual({ hello: "world", count: 2 });
  });

  it("rejects a declared content-length above the limit without reading the body", async () => {
    const request = streamRequest(["{}"], {
      "content-length": String(MAX_JSON_BODY_BYTES + 1),
    });
    await expect(readJsonObject(request, "de")).rejects.toMatchObject({
      code: "FILE_TOO_LARGE",
      status: 413,
    });
  });

  it("enforces the limit on streamed bytes when content-length is absent", async () => {
    const request = streamRequest(["0123456789", "0123456789", "0123456789"]);
    await expect(readJsonObject(request, "de", 16)).rejects.toMatchObject({
      code: "FILE_TOO_LARGE",
      status: 413,
    });
  });

  it("accepts a body exactly at the limit", async () => {
    const body = JSON.stringify({ a: 1 });
    const request = streamRequest([body]);
    await expect(readJsonObject(request, "en", body.length)).resolves.toEqual({ a: 1 });
  });

  it("rejects malformed JSON", async () => {
    const request = new Request("http://localhost/test", { method: "POST", body: "{not json" });
    await expect(readJsonObject(request, "de")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      status: 400,
    });
  });

  it("rejects non-object JSON values", async () => {
    for (const body of ["[]", "null", '"text"', "42"]) {
      const request = new Request("http://localhost/test", { method: "POST", body });
      await expect(readJsonObject(request, "de")).rejects.toMatchObject({
        code: "BAD_REQUEST",
        status: 400,
      });
    }
  });

  it("rejects invalid UTF-8", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([0xff, 0xfe, 0x7b]));
        controller.close();
      },
    });
    const request = new Request("http://localhost/test", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    await expect(readJsonObject(request, "de")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      status: 400,
    });
  });
});
