import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asUUID, type Principal } from "@invoice/domain";
import { DEV_TENANT_ID, Database, LocalObjectStore } from "@invoice/infra";
import {
  addSubsidiaryMembership,
  createServiceContext,
  createSubsidiary,
  ensureRootSubsidiary,
  listSubsidiaries,
  listSuppliers,
  registerSupplier,
  resolveSubsidiary,
  type ServiceContext,
} from "./index";

const tenantId = asUUID(DEV_TENANT_ID);
const admin: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000031"),
  roles: ["viewer", "reviewer", "admin"],
};
const reviewer: Principal = {
  tenantId,
  userId: asUUID("20000000-0000-4000-8000-000000000032"),
  roles: ["viewer", "reviewer"],
};

let context: ServiceContext;
let database: Database;
let counter = 0;

const key = (prefix: string): string => `${prefix}-${(counter += 1)}`;

beforeEach(() => {
  counter = 0;
  const root = join(
    tmpdir(),
    "agentic-invoice-tests",
    String(process.pid),
    `subsidiary-run-${Date.now()}-${Math.random()}`,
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

function registerSupplierIn(principal: Principal, name: string, subsidiaryId?: string) {
  return registerSupplier(context, {
    principal,
    data: { name, subsidiaryId },
    correlationId: "corr-supplier",
    idempotencyKey: key("supplier"),
  });
}

describe("subsidiary scoping", () => {
  it("creates one root subsidiary lazily", () => {
    const first = ensureRootSubsidiary(context, tenantId);
    const second = ensureRootSubsidiary(context, tenantId);
    expect(second.id).toBe(first.id);
    expect(listSubsidiaries(context, admin)).toHaveLength(1);
  });

  it("scopes supplier visibility by subsidiary membership", () => {
    const rootSupplier = registerSupplierIn(admin, "Wurzel Lieferant");
    const subsidiary = createSubsidiary(context, {
      principal: admin,
      request: { name: "Tochter Nord", country: "de" },
      correlationId: "corr-subsidiary",
      idempotencyKey: key("subsidiary"),
    });
    expect(subsidiary.country).toBe("DE");
    const subsidiarySupplier = registerSupplierIn(admin, "Nord Lieferant", subsidiary.id);

    const before = listSuppliers(context, reviewer).map((supplier) => supplier.id);
    expect(before).toContain(rootSupplier.id);
    expect(before).not.toContain(subsidiarySupplier.id);

    addSubsidiaryMembership(context, {
      principal: admin,
      subsidiaryId: subsidiary.id,
      request: { userId: reviewer.userId, roles: ["reviewer"] },
      correlationId: "corr-membership",
    });

    const after = listSuppliers(context, reviewer).map((supplier) => supplier.id);
    expect(after).toContain(subsidiarySupplier.id);
    expect(after).not.toContain(rootSupplier.id);
    expect(resolveSubsidiary(context, reviewer).id).toBe(subsidiary.id);
    expect(() => resolveSubsidiary(context, reviewer, rootSupplier.subsidiaryId!)).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" }),
    );
  });

  it("rejects subsidiary creation and membership changes by non-admins", () => {
    expect(() =>
      createSubsidiary(context, {
        principal: reviewer,
        request: { name: "Nicht erlaubt" },
        correlationId: "corr-denied",
        idempotencyKey: key("subsidiary"),
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));

    const root = ensureRootSubsidiary(context, tenantId);
    expect(() =>
      addSubsidiaryMembership(context, {
        principal: reviewer,
        subsidiaryId: root.id,
        request: { userId: reviewer.userId, roles: ["viewer"] },
        correlationId: "corr-denied",
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });
});
