import { describe, expect, it } from "vitest";
import { getRegisteredAction, listRegisteredActions } from "./action-registry";

describe("action registry", () => {
  it("registers unique actions per domain with risk tiers", () => {
    const all = listRegisteredActions();
    expect(new Set(all.map((action) => action.name)).size).toBe(all.length);
    expect(listRegisteredActions("payment").every((action) => action.requiresHumanApproval)).toBe(
      true,
    );
    expect(getRegisteredAction("supplier_change.apply")?.riskTier).toBe("critical");
    expect(getRegisteredAction("unknown.action")).toBeNull();
  });
});
