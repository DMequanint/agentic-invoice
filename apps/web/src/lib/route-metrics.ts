import { metrics } from "@invoice/infra";

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_SEGMENT = /^\d+$/;
const MAX_PATH_LENGTH = 160;

export function routeTemplate(pathname: string): string {
  const segments = pathname
    .split("/")
    .filter((segment) => segment !== "")
    .map((segment) => {
      if (UUID_SEGMENT.test(segment)) return ":id";
      if (NUMERIC_SEGMENT.test(segment)) return ":n";
      return segment;
    });
  const template = `/${segments.join("/")}`;
  return template.length > MAX_PATH_LENGTH ? template.slice(0, MAX_PATH_LENGTH) : template;
}

export function recordHttpRequest(
  method: string,
  pathname: string,
  status: number,
  durationMs: number,
): void {
  const path = routeTemplate(pathname);
  const normalizedMethod = method.toUpperCase();
  metrics.increment("http_requests_total", { method: normalizedMethod, path, status });
  metrics.observe("http_request_duration_ms", durationMs, {
    method: normalizedMethod,
    path,
  });
  if (status >= 500) {
    metrics.increment("http_server_errors_total", { method: normalizedMethod, path });
  }
}
