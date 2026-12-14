import { beforeEach, describe, expect, it } from "vitest";
import { metrics } from "@invoice/infra";
import { recordHttpRequest, routeTemplate } from "./route-metrics";

describe("routeTemplate", () => {
  it("replaces dynamic path segments", () => {
    expect(routeTemplate("/api/v1/cases/123e4567-e89b-12d3-a456-426614174000/comments")).toBe(
      "/api/v1/cases/:id/comments",
    );
    expect(routeTemplate("/api/v1/documents/42")).toBe("/api/v1/documents/:n");
    expect(routeTemplate("/api/health")).toBe("/api/health");
    expect(routeTemplate("/")).toBe("/");
  });

  it("truncates very long paths", () => {
    const template = routeTemplate(`/${"segment/".repeat(40)}`);
    expect(template.length).toBe(160);
  });
});

describe("recordHttpRequest", () => {
  beforeEach(() => {
    metrics.reset();
  });

  it("records request counters, latency, and server errors", () => {
    recordHttpRequest("get", "/api/v1/cases", 200, 12);
    recordHttpRequest("GET", "/api/v1/cases", 500, 30);
    const snapshot = metrics.snapshot();
    expect(
      snapshot.counters['http_requests_total{method="GET",path="/api/v1/cases",status="200"}'],
    ).toBe(1);
    expect(
      snapshot.counters['http_requests_total{method="GET",path="/api/v1/cases",status="500"}'],
    ).toBe(1);
    expect(snapshot.counters['http_server_errors_total{method="GET",path="/api/v1/cases"}']).toBe(
      1,
    );
    expect(
      snapshot.histograms['http_request_duration_ms{method="GET",path="/api/v1/cases"}']?.count,
    ).toBe(2);
  });
});
