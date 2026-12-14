import { describe, expect, it } from "vitest";
import { AI_MESSAGE_CATALOGS } from "@invoice/ai";
import { ERROR_CATALOGS, MESSAGE_CATALOGS } from "@invoice/domain";
import { UI_CATALOGS } from "./locale-messages";

const CATALOGS: Array<[string, Record<string, Record<string, string>>]> = [
  ["ui", UI_CATALOGS as Record<string, Record<string, string>>],
  ["errors", ERROR_CATALOGS as Record<string, Record<string, string>>],
  ["messages", MESSAGE_CATALOGS as Record<string, Record<string, string>>],
  ["ai", AI_MESSAGE_CATALOGS as Record<string, Record<string, string>>],
];

describe("locale catalogs", () => {
  for (const [name, catalogs] of CATALOGS) {
    it(`${name} has the same keys in every supported locale`, () => {
      const reference = Object.keys(catalogs.de ?? {}).sort();
      expect(reference.length).toBeGreaterThan(0);
      for (const locale of ["en", "fr"]) {
        expect(Object.keys(catalogs[locale] ?? {}).sort(), `${name}.${locale}`).toEqual(reference);
      }
    });
  }

  it("has no empty translations", () => {
    for (const [name, catalogs] of CATALOGS) {
      for (const [locale, catalog] of Object.entries(catalogs)) {
        for (const [key, value] of Object.entries(catalog)) {
          expect(value.trim(), `${name}.${locale}.${key}`).not.toBe("");
        }
      }
    }
  });
});
