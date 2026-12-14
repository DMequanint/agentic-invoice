import { trace } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { afterEach, describe, expect, it } from "vitest";
import { withSpan } from "./tracing";

let provider: BasicTracerProvider | undefined;

function installExporter(): InMemorySpanExporter {
  const exporter = new InMemorySpanExporter();
  provider = new BasicTracerProvider({
    spanProcessors: [new SimpleSpanProcessor(exporter)],
  });
  trace.setGlobalTracerProvider(provider);
  return exporter;
}

afterEach(async () => {
  await provider?.shutdown();
  provider = undefined;
  trace.disable();
});

describe("withSpan", () => {
  it("returns the work result without an exporter configured", async () => {
    await expect(withSpan("noop", {}, async () => 42)).resolves.toBe(42);
  });

  it("records a finished span with attributes", async () => {
    const exporter = installExporter();
    await withSpan("test.span", { "test.attribute": "value" }, async () => "ok");
    const spans = exporter.getFinishedSpans();
    expect(spans).toHaveLength(1);
    expect(spans[0]!.name).toBe("test.span");
    expect(spans[0]!.attributes["test.attribute"]).toBe("value");
  });

  it("records errors and rethrows", async () => {
    const exporter = installExporter();
    await expect(
      withSpan("test.error", {}, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const spans = exporter.getFinishedSpans();
    expect(spans[0]!.status.code).toBe(2);
    expect(spans[0]!.events.some((event) => event.name === "exception")).toBe(true);
  });
});
