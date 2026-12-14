import { describe, expect, it } from "vitest";
import { isUUID } from "@invoice/domain";
import { uuidFromExternalId } from "./principal";

describe("uuidFromExternalId", () => {
  it("maps the same Clerk ID to the same tenant/user UUID", () => {
    const first = uuidFromExternalId("org", "org_2abc");
    expect(uuidFromExternalId("org", "org_2abc")).toBe(first);
    expect(isUUID(first)).toBe(true);
    expect(first[14]).toBe("4");
    expect(["8", "9", "a", "b"]).toContain(first[19]);
  });

  it("keeps tenants and users in separate namespaces", () => {
    expect(uuidFromExternalId("org", "org_1")).not.toBe(uuidFromExternalId("user", "org_1"));
    expect(uuidFromExternalId("org", "org_1")).not.toBe(uuidFromExternalId("org", "org_2"));
  });
});
