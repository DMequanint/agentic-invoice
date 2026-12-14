import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServiceContext } from "@invoice/services";
import { startWorkerOpsServer, type WorkerOpsServer } from "./ops-server";

const context = {
  repos: { jobs: { countByStatus: () => ({ pending: 2, dead_letter: 1 }) } },
} as unknown as ServiceContext;

let running: WorkerOpsServer | undefined;

afterEach(async () => {
  vi.unstubAllEnvs();
  if (running) {
    await new Promise((resolve) => running?.server.close(resolve));
    running = undefined;
  }
});

async function start(): Promise<string> {
  running = startWorkerOpsServer({ port: 0, context, pollIntervalMs: 1000 });
  const port = await running.listening;
  return `http://127.0.0.1:${port}`;
}

describe("worker ops server", () => {
  it("reports liveness and queue state", async () => {
    const base = await start();
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; role: string; queue: unknown };
    expect(body.status).toBe("ok");
    expect(body.role).toBe("worker");
    expect(body.queue).toEqual({ pending: 2, dead_letter: 1 });
  });

  it("protects metrics with the metrics token", async () => {
    vi.stubEnv("METRICS_TOKEN", "metrics-token-123456");
    const base = await start();
    expect((await fetch(`${base}/metrics`)).status).toBe(401);
    expect(
      (
        await fetch(`${base}/metrics`, {
          headers: { authorization: "Bearer wrong-token-123456" },
        })
      ).status,
    ).toBe(401);
    const allowed = await fetch(`${base}/metrics`, {
      headers: { authorization: "Bearer metrics-token-123456" },
    });
    expect(allowed.status).toBe(200);
    const body = (await allowed.json()) as { process: { role: string } };
    expect(body.process.role).toBe("worker");
  });

  it("hides metrics when no token is configured", async () => {
    vi.stubEnv("METRICS_TOKEN", "");
    const base = await start();
    expect((await fetch(`${base}/metrics`)).status).toBe(404);
  });

  it("rejects non-GET requests", async () => {
    const base = await start();
    expect((await fetch(`${base}/health`, { method: "POST" })).status).toBe(405);
  });
});
