import { describe, expect, it } from "vitest";
import { Decimal, Money } from "./money";

describe("Decimal", () => {
  it("parses and compares exact values", () => {
    expect(Decimal.fromString("0.1").plus(Decimal.fromString("0.2")).toFixed()).toBe("0.3");
    expect(Decimal.fromString("0.1").plus(Decimal.fromString("0.2")).toFixed(2)).toBe("0.30");
    expect(Decimal.fromString("1.005").compare(Decimal.fromString("1.0049"))).toBe(1);
    expect(Decimal.fromString("-2.50").toFixed()).toBe("-2.50");
  });

  it("rounds half-up away from zero", () => {
    expect(Decimal.fromString("1.005").withScale(2).toFixed()).toBe("1.01");
    expect(Decimal.fromString("-1.005").withScale(2).toFixed()).toBe("-1.01");
    expect(Decimal.fromString("2.344").withScale(2).toFixed()).toBe("2.34");
  });

  it("multiplies with combined scale", () => {
    const result = Decimal.fromString("19.00").times(Decimal.fromString("0.01"));
    expect(result.toFixed(4)).toBe("0.1900");
  });
});

describe("Money", () => {
  it("stores integer minor units", () => {
    const value = Money.fromString("119.00", "EUR");
    expect(value.minorUnits).toBe(11900n);
    expect(value.toFixed()).toBe("119.00");
    expect(value.toJSON()).toBe("119.00");
  });

  it("rounds multiplication to currency minor units", () => {
    expect(Money.fromString("50.00", "EUR").times(Decimal.fromString("2")).toFixed()).toBe(
      "100.00",
    );
    expect(Money.fromString("0.05", "EUR").times(Decimal.fromString("1.5")).toFixed()).toBe("0.08");
  });

  it("rejects mixed currencies", () => {
    expect(() => Money.fromString("1.00", "EUR").plus(Money.fromString("1.00", "USD"))).toThrow();
  });

  it("preserves exactness for large values", () => {
    const large = Money.ofMinorUnits("9007199254740993", "EUR");
    expect(large.plus(Money.ofMinorUnits("1", "EUR")).minorUnits).toBe(9007199254740994n);
  });

  it("keeps plus and minus inverse across generated amounts", () => {
    let seed = 42;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let index = 0; index < 200; index += 1) {
      const amount = Money.ofMinorUnits(BigInt(next()), "EUR");
      const other = Money.ofMinorUnits(BigInt(next()), "EUR");
      expect(amount.plus(other).minus(other).equals(amount)).toBe(true);
    }
  });
});
