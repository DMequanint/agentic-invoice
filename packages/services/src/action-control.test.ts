import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asUUID, type Principal } from "@invoice/domain";
import { DEV_TENANT_ID, Database, LocalObjectStore } from "@invoice/infra";
import {
  createServiceContext,
  evaluateActionRequest,
  executePermittedAction,
  verifyActionPermit,
  type ServiceContext,
} from "./index";

const tenantId = asUUID(DEV_TENANT_ID);
const principal: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000051"),
  roles: ["viewer", "reviewer", "admin"],
};

let context: ServiceContext;
let database: Database;

beforeEach(() => {
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `action-control-${Date.now()}-${Math.random()}`,
  );
  database = new Database(join(root, "test.db"), { synchronous: "OFF" });
  context = createServiceContext({
    db: database,
    store: new LocalObjectStore(join(root, "objects")),
  });
});

afterEach(() => {
  database.close();
});

function request(name: string, args: Record<string, unknown> = {}) {
  return {
    requestId: crypto.randomUUID(),
    principal: { userId: principal.userId, agentId: "invoice-assistant", sessionId: "session-1" },
    action: { name, resourceId: "case-1", arguments: args },
    context: { correlationId: "corr-action-control" },
  };
}

describe("action control", () => {
  it("denies unregistered actions and requires approval for high-impact ones", () => {
    expect(
      evaluateActionRequest(context, { principal, request: request("unknown.action") }).decision,
    ).toBe("deny");
    expect(
      evaluateActionRequest(context, { principal, request: request("payment_batch.export") })
        .decision,
    ).toBe("approval_required");
  });

  it("issues a bound, single-use permit and executes through a registered adapter", async () => {
    const actionRequest = request("supplier_change.verify", { note: "ok" });
    const decision = evaluateActionRequest(context, { principal, request: actionRequest });
    expect(decision.decision).toBe("allow");
    expect(
      verifyActionPermit(decision.permit!, { principal, request: actionRequest }).actionName,
    ).toBe("supplier_change.verify");

    const adapters = {
      "supplier_change.verify": {
        name: "test-adapter",
        execute: async () => ({ ok: true }),
      },
    };
    const executed = await executePermittedAction(context, {
      principal,
      request: actionRequest,
      permit: decision.permit!,
      adapters,
    });
    expect(executed.result).toEqual({ ok: true });
    await expect(
      executePermittedAction(context, {
        principal,
        request: actionRequest,
        permit: decision.permit!,
        adapters,
      }),
    ).rejects.toThrow();
  });

  it("rejects permits for a changed request or after expiry", () => {
    const actionRequest = request("supplier_change.verify");
    const decision = evaluateActionRequest(context, { principal, request: actionRequest });
    expect(() =>
      verifyActionPermit(decision.permit!, {
        principal,
        request: request("supplier_change.verify", { changed: true }),
      }),
    ).toThrow();

    const expiringRequest = request("supplier_change.verify");
    const expiring = evaluateActionRequest(context, {
      principal,
      request: expiringRequest,
      expiresAfterMs: -1000,
    });
    expect(() =>
      verifyActionPermit(expiring.permit!, { principal, request: expiringRequest }),
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });
});
