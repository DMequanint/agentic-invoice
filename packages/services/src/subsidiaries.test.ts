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
  shareSupplierWithGroup,
  subsidiaryGroupReport,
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

describe("supplier sharing and group reporting", () => {
  function twoSubsidiaries() {
    const north = createSubsidiary(context, {
      principal: admin,
      request: { name: "Nord" },
      correlationId: "corr-north",
      idempotencyKey: key("subsidiary"),
    });
    const south = createSubsidiary(context, {
      principal: admin,
      request: { name: "Sued" },
      correlationId: "corr-south",
      idempotencyKey: key("subsidiary"),
    });
    const supplier = registerSupplier(context, {
      principal: admin,
      data: {
        name: "Nord Lieferant",
        subsidiaryId: north.id,
        bankAccountIban: "DE89370400440532013000",
      },
      correlationId: "corr-supplier",
      idempotencyKey: key("supplier"),
    });
    return { north, south, supplier };
  }

  it("shares a supplier within its subsidiary with an audit trail", () => {
    const { north, supplier } = twoSubsidiaries();
    const share = shareSupplierWithGroup(context, {
      principal: admin,
      subsidiaryId: north.id,
      supplierId: supplier.id,
      correlationId: "corr-share",
      idempotencyKey: key("share"),
    });
    expect(share.supplierId).toBe(supplier.id);
    const again = shareSupplierWithGroup(context, {
      principal: admin,
      subsidiaryId: north.id,
      supplierId: supplier.id,
      correlationId: "corr-share",
      idempotencyKey: key("share"),
    });
    expect(again.id).toBe(share.id);
    expect(context.repos.supplierShares.listByTenant(tenantId)).toHaveLength(1);
    expect(
      context.repos.audit
        .findByTenant(tenantId, 100)
        .some((event) => event.eventType === "supplier.shared"),
    ).toBe(true);
  });

  it("denies cross-subsidiary sharing and non-admin callers", () => {
    const { south, supplier } = twoSubsidiaries();
    expect(() =>
      shareSupplierWithGroup(context, {
        principal: admin,
        subsidiaryId: south.id,
        supplierId: supplier.id,
        correlationId: "corr-share",
        idempotencyKey: key("share"),
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(() =>
      shareSupplierWithGroup(context, {
        principal: reviewer,
        subsidiaryId: supplier.subsidiaryId as never,
        supplierId: supplier.id,
        correlationId: "corr-share",
        idempotencyKey: key("share"),
      }),
    ).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it("reports aggregates per accessible subsidiary without bank details", () => {
    const { north, south, supplier } = twoSubsidiaries();
    shareSupplierWithGroup(context, {
      principal: admin,
      subsidiaryId: north.id,
      supplierId: supplier.id,
      correlationId: "corr-share",
      idempotencyKey: key("share"),
    });

    const report = subsidiaryGroupReport(context, admin);
    const northRow = report.rows.find((row) => row.subsidiaryId === north.id);
    expect(northRow).toMatchObject({ suppliers: 1, sharedSuppliers: 1 });
    expect(report.rows.find((row) => row.subsidiaryId === south.id)?.suppliers).toBe(0);
    expect(JSON.stringify(report)).not.toContain("DE89370400440532013000");

    addSubsidiaryMembership(context, {
      principal: admin,
      subsidiaryId: north.id,
      request: { userId: reviewer.userId, roles: ["viewer"] },
      correlationId: "corr-membership",
    });
    const scoped = subsidiaryGroupReport(context, reviewer);
    expect(scoped.rows.map((row) => row.subsidiaryId)).toEqual([north.id]);
  });
});
