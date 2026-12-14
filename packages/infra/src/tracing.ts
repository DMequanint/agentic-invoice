import { SpanStatusCode, trace, type Attributes, type Span } from "@opentelemetry/api";

export const TRACER_NAME = "agentic-invoice";

let shutdownTracing: (() => Promise<void>) | undefined;

export interface TracingOptions {
  serviceName: string;
  endpoint?: string;
}

function tracesEndpoint(endpoint: string): string {
  const trimmed = endpoint.replace(/\/+$/, "");
  return trimmed.endsWith("/v1/traces") ? trimmed : `${trimmed}/v1/traces`;
}

export async function startTracing(options: TracingOptions): Promise<boolean> {
  if (shutdownTracing) return true;
  const endpoint = options.endpoint ?? process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) return false;
  process.env.OTEL_SERVICE_NAME ??= options.serviceName;
  const [{ NodeSDK }, { OTLPTraceExporter }] = await Promise.all([
    import("@opentelemetry/sdk-node"),
    import("@opentelemetry/exporter-trace-otlp-http"),
  ]);
  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({ url: tracesEndpoint(endpoint) }),
  });
  sdk.start();
  shutdownTracing = () => sdk.shutdown();
  return true;
}

export async function stopTracing(): Promise<void> {
  if (!shutdownTracing) return;
  const shutdown = shutdownTracing;
  shutdownTracing = undefined;
  await shutdown();
}

export async function withSpan<T>(
  name: string,
  attributes: Attributes,
  work: (span: Span) => T | Promise<T>,
): Promise<T> {
  const tracer = trace.getTracer(TRACER_NAME);
  return tracer.startActiveSpan(name, async (span) => {
    span.setAttributes(attributes);
    try {
      const result = await work(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      if (error instanceof Error) span.recordException(error);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      span.end();
    }
  });
}
