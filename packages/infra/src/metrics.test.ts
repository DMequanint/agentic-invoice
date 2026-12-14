import { beforeEach, describe, expect, it } from "vitest";
import { MetricsRegistry, seriesKey } from "./metrics";

describe("MetricsRegistry", () => {
  let registry: MetricsRegistry;

  beforeEach(() => {
    registry = new MetricsRegistry();
  });

  it("aggregates counters by sorted labels", () => {
    registry.increment("http_requests_total", { method: "GET", status: 200 });
    registry.increment("http_requests_total", { status: 200, method: "GET" }, 2);
    registry.increment("http_requests_total", { method: "GET", status: 500 });
    const snapshot = registry.snapshot();
    expect(snapshot.counters['http_requests_total{method="GET",status="200"}']).toBe(3);
    expect(snapshot.counters['http_requests_total{method="GET",status="500"}']).toBe(1);
  });

  it("keeps the latest gauge value", () => {
    registry.gauge("queue_pending", 5);
    registry.gauge("queue_pending", 2);
    expect(registry.snapshot().gauges.queue_pending).toBe(2);
  });

  it("summarizes histograms", () => {
    for (const value of [10, 20, 30, 40]) registry.observe("latency_ms", value);
    const histogram = registry.snapshot().histograms.latency_ms;
    expect(histogram).toMatchObject({ count: 4, sum: 100, max: 40 });
    expect(histogram?.p50).toBe(20);
    expect(histogram?.p95).toBe(40);
  });

  it("sanitizes label values", () => {
    expect(seriesKey({ path: "a\nb\tc" })).toBe('path="a b c"');
    expect(seriesKey({ path: "x".repeat(200) })).toHaveLength("path=".length + 122);
  });

  it("caps series cardinality per metric", () => {
    for (let index = 0; index < 205; index += 1) registry.increment("series", { index });
    const snapshot = registry.snapshot();
    expect(Object.keys(snapshot.counters)).toHaveLength(200);
    expect(snapshot.droppedSeries).toBe(5);
  });

  it("omits undefined labels", () => {
    registry.increment("requests", { method: "GET", tenant: undefined });
    expect(registry.snapshot().counters['requests{method="GET"}']).toBe(1);
  });

  it("renders Prometheus exposition text", () => {
    registry.increment("http_requests_total", { method: "GET", path: '/a"b' });
    registry.gauge("queue_pending", 3);
    registry.observe("latency_ms", 10);
    registry.observe("latency_ms", 20);
    const text = registry.renderPrometheus();
    expect(text).toContain("# TYPE http_requests_total counter");
    expect(text).toContain('http_requests_total{method="GET",path="/a\\"b"} 1');
    expect(text).toContain("# TYPE queue_pending gauge");
    expect(text).toContain("queue_pending 3");
    expect(text).toContain("# TYPE latency_ms summary");
    expect(text).toContain('latency_ms{quantile="0.5"} 10');
    expect(text).toContain("latency_ms_count 2");
    expect(text).toContain("latency_ms_sum 30");
  });

  it("clears everything on reset", () => {
    registry.increment("counter");
    registry.gauge("gauge", 1);
    registry.observe("histogram", 1);
    registry.reset();
    const snapshot = registry.snapshot();
    expect(snapshot.counters).toEqual({});
    expect(snapshot.gauges).toEqual({});
    expect(snapshot.histograms).toEqual({});
    expect(snapshot.droppedSeries).toBe(0);
  });
});
