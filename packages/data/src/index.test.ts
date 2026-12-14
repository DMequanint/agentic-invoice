import { describe, expect, it } from "vitest";
import { createPrismaClient } from "./index";

describe("prisma data package", () => {
  it("creates a client without connecting", () => {
    expect(createPrismaClient()).toBeDefined();
  });
});
