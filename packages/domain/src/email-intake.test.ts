import { describe, expect, it } from "vitest";
import { evaluateSenderAuthentication } from "./email-intake";

const required = { required: true };

describe("evaluateSenderAuthentication", () => {
  it("falls back to the allowlist when authentication is optional", () => {
    expect(
      evaluateSenderAuthentication("a@muster.example", undefined, { required: false }),
    ).toEqual({ accepted: true, method: "allowlist" });
  });

  it("requires authentication data when configured", () => {
    expect(evaluateSenderAuthentication("a@muster.example", undefined, required)).toEqual({
      accepted: false,
      reason: "authentication_missing",
    });
  });

  it("trusts an explicit DMARC pass and rejects a DMARC fail", () => {
    expect(evaluateSenderAuthentication("a@muster.example", { dmarc: "pass" }, required)).toEqual({
      accepted: true,
      method: "dmarc",
    });
    expect(
      evaluateSenderAuthentication(
        "a@muster.example",
        { dmarc: "fail", spf: { result: "pass", domain: "muster.example" } },
        required,
      ),
    ).toEqual({ accepted: false, reason: "authentication_failed" });
  });

  it("accepts aligned SPF or DKIM passes", () => {
    expect(
      evaluateSenderAuthentication(
        "a@muster.example",
        { spf: { result: "pass", domain: "muster.example" } },
        required,
      ),
    ).toEqual({ accepted: true, method: "spf" });
    expect(
      evaluateSenderAuthentication(
        "team@mail.muster.example",
        { dkim: { result: "pass", domain: "muster.example" } },
        required,
      ),
    ).toEqual({ accepted: true, method: "dkim" });
  });

  it("rejects unaligned domains and failed results", () => {
    expect(
      evaluateSenderAuthentication(
        "a@muster.example",
        { spf: { result: "pass", domain: "attacker.example" } },
        required,
      ),
    ).toEqual({ accepted: false, reason: "domain_misaligned" });
    expect(
      evaluateSenderAuthentication(
        "a@muster.example",
        { spf: { result: "pass", domain: "example" } },
        required,
      ),
    ).toEqual({ accepted: false, reason: "domain_misaligned" });
    expect(
      evaluateSenderAuthentication(
        "a@muster.example",
        { spf: { result: "softfail", domain: "muster.example" } },
        required,
      ),
    ).toEqual({ accepted: false, reason: "authentication_failed" });
  });
});
