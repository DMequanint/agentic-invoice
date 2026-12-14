import { createServer, type Server, type ServerResponse } from "node:http";
import { bearerTokenMatches, logger, metrics } from "@invoice/infra";
import type { ServiceContext } from "@invoice/services";

export interface WorkerOpsServerOptions {
  port: number;
  context: ServiceContext;
  pollIntervalMs: number;
}

export interface WorkerOpsServer {
  server: Server;
  markLoop: () => void;
  listening: Promise<number>;
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

function queueCounts(context: ServiceContext): Record<string, number> {
  try {
    return context.repos.jobs.countByStatus();
  } catch {
    return {};
  }
}

export function startWorkerOpsServer(options: WorkerOpsServerOptions): WorkerOpsServer {
  let lastLoopAt = Date.now();
  const staleAfterMs = Math.max(60_000, options.pollIntervalMs * 10);

  const server = createServer((request, response) => {
    if (request.method !== "GET") {
      response.writeHead(405, { allow: "GET" });
      response.end();
      return;
    }
    const path = new URL(request.url ?? "/", "http://localhost").pathname;

    if (path === "/health") {
      const stale = Date.now() - lastLoopAt > staleAfterMs;
      sendJson(response, stale ? 503 : 200, {
        status: stale ? "stale" : "ok",
        role: "worker",
        lastLoopAt: new Date(lastLoopAt).toISOString(),
        queue: queueCounts(options.context),
      });
      return;
    }

    if (path === "/metrics") {
      const token = process.env.METRICS_TOKEN;
      if (!token) {
        sendJson(response, 404, { error: { code: "NOT_FOUND" } });
        return;
      }
      if (!bearerTokenMatches(request.headers.authorization ?? null, token)) {
        sendJson(response, 401, { error: { code: "UNAUTHORIZED" } });
        return;
      }
      const queue = queueCounts(options.context);
      metrics.gauge("worker_queue_pending", queue.pending ?? 0);
      const memory = process.memoryUsage();
      metrics.gauge("process_uptime_seconds", Math.round(process.uptime()));
      metrics.gauge("process_rss_bytes", memory.rss);
      metrics.gauge("process_heap_used_bytes", memory.heapUsed);
      if (
        new URL(request.url ?? "/", "http://localhost").searchParams.get("format") === "prometheus"
      ) {
        response.writeHead(200, {
          "content-type": "text/plain; version=0.0.4; charset=utf-8",
          "cache-control": "no-store",
        });
        response.end(metrics.renderPrometheus());
        return;
      }
      sendJson(response, 200, {
        ...metrics.snapshot(),
        queue,
        process: {
          role: "worker",
          uptimeSeconds: Math.round(process.uptime()),
          nodeVersion: process.version,
          rssBytes: memory.rss,
          heapUsedBytes: memory.heapUsed,
        },
      });
      return;
    }

    sendJson(response, 404, { error: { code: "NOT_FOUND" } });
  });

  const listening = new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : options.port;
      logger.info("worker.ops_server_started", { port });
      resolve(port);
    });
  });

  return {
    server,
    markLoop: () => {
      lastLoopAt = Date.now();
    },
    listening,
  };
}
