import { describe, expect, it } from "vitest";
import {
  ErrorCode,
  formatLabel,
  formatMessage,
  localizeError,
  notFoundError,
  parseLocale,
  translateError,
} from "./index";

describe("localization", () => {
  it("parses supported locales and falls back to German", () => {
    expect(parseLocale("en-GB")).toBe("en");
    expect(parseLocale("fr_CA")).toBe("fr");
    expect(parseLocale("es-ES")).toBe("de");
    expect(parseLocale(null)).toBe("de");
  });

  it("translates findings and labels for each locale", () => {
    const params = {
      expected: "119.00",
      net: "100.00",
      tax: "19.00",
      actual: "129.00",
      currency: "EUR",
    };
    expect(formatMessage("finding.grossTotalMismatch", params, "de")).toContain(
      "Bruttosumme weicht ab",
    );
    expect(formatMessage("finding.grossTotalMismatch", params, "en")).toContain(
      "Gross total mismatch",
    );
    expect(formatMessage("finding.grossTotalMismatch", params, "fr")).toContain("Total brut");
    expect(formatLabel("label.caseStatus.waiting_external", "en")).toBe("Awaiting response");
  });

  it("localizes AppError messages at the API boundary", () => {
    const error = notFoundError("error.case.notFound");
    expect(translateError("error.case.notFound", {}, "fr")).toBe("Dossier introuvable");
    expect(localizeError(error, "en")).toBe("Case not found");
    expect(error.code).toBe(ErrorCode.NOT_FOUND);
  });
});
