import { describe, expect, it } from "vitest";
import { openApiDocument } from "./openapi";

interface Operation {
  operationId: string;
  security: unknown;
  parameters?: Array<{ name: string; in: string }>;
  responses: Record<string, unknown>;
}

const document = openApiDocument();
const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
  Object.entries(methods as Record<string, Operation>).map(([method, operation]) => ({
    path,
    method,
    operation,
  })),
);

describe("OpenAPI document", () => {
  it("uses OpenAPI 3.1 with the v1 base path", () => {
    expect(document.openapi).toBe("3.1.0");
    expect(document.servers).toEqual([{ url: "/api/v1" }]);
  });

  it("documents every route family", () => {
    for (const path of [
      "/documents",
      "/invoices/{id}",
      "/cases",
      "/approvals/{id}/decision",
      "/suppliers",
      "/supplier-change-cases",
      "/subsidiaries",
      "/payment-proposals",
      "/email-intake",
      "/pilot-metrics",
    ]) {
      expect(document.paths[path]).toBeDefined();
    }
  });

  it("has unique operation ids and complete responses", () => {
    const ids = operations.map(({ operation }) => operation.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { operation } of operations) {
      expect(operation.responses["200"] ?? operation.responses["201"]).toBeDefined();
      expect(operation.responses["400"]).toBeDefined();
      expect(operation.responses["429"]).toBeDefined();
    }
  });

  it("declares every path parameter", () => {
    for (const { path, operation } of operations) {
      const placeholders = [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      const declared = (operation.parameters ?? [])
        .filter((parameter) => parameter.in === "path")
        .map((parameter) => parameter.name);
      expect(declared).toEqual(placeholders);
    }
  });

  it("requires the session cookie except for email intake", () => {
    const intake = operations.find(
      ({ path, method }) => path === "/email-intake" && method === "post",
    );
    expect(intake?.operation.security).toEqual([{ intakeToken: [] }]);
    const other = operations.find(({ path }) => path === "/cases");
    expect(other?.operation.security).toEqual([{ sessionCookie: [] }]);
  });
});
