import { translateError } from "./errors";

export class Decimal {
  private constructor(
    readonly unscaled: bigint,
    readonly scale: number,
  ) {}

  static fromString(raw: string): Decimal {
    const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(raw.trim());
    if (!match) {
      throw new TypeError(translateError("error.invalidDecimal", { raw }));
    }
    const sign = match[1] === "-" ? -1n : 1n;
    const integer = BigInt(match[2] ?? "0");
    const fraction = match[3] ?? "";
    const scale = fraction.length;
    const magnitude = integer * 10n ** BigInt(scale) + BigInt(fraction || "0");
    return new Decimal(sign * magnitude, scale);
  }

  static fromBigInt(value: bigint, scale = 0): Decimal {
    return new Decimal(value, scale);
  }

  static zero(scale = 0): Decimal {
    return new Decimal(0n, scale);
  }

  withScale(scale: number): Decimal {
    if (scale === this.scale) return this;
    if (scale > this.scale) {
      return new Decimal(this.unscaled * 10n ** BigInt(scale - this.scale), scale);
    }
    const factor = 10n ** BigInt(this.scale - scale);
    const negative = this.unscaled < 0n;
    const magnitude = negative ? -this.unscaled : this.unscaled;
    const quotient = magnitude / factor;
    const remainder = magnitude % factor;
    const rounded = remainder * 2n >= factor ? quotient + 1n : quotient;
    return new Decimal(negative ? -rounded : rounded, scale);
  }

  plus(other: Decimal): Decimal {
    const scale = Math.max(this.scale, other.scale);
    return new Decimal(this.withScale(scale).unscaled + other.withScale(scale).unscaled, scale);
  }

  minus(other: Decimal): Decimal {
    const scale = Math.max(this.scale, other.scale);
    return new Decimal(this.withScale(scale).unscaled - other.withScale(scale).unscaled, scale);
  }

  times(other: Decimal): Decimal {
    return new Decimal(this.unscaled * other.unscaled, this.scale + other.scale);
  }

  negate(): Decimal {
    return new Decimal(-this.unscaled, this.scale);
  }

  abs(): Decimal {
    return new Decimal(this.unscaled < 0n ? -this.unscaled : this.unscaled, this.scale);
  }

  compare(other: Decimal): -1 | 0 | 1 {
    const scale = Math.max(this.scale, other.scale);
    const left = this.withScale(scale).unscaled;
    const right = other.withScale(scale).unscaled;
    return left < right ? -1 : left > right ? 1 : 0;
  }

  equals(other: Decimal): boolean {
    return this.compare(other) === 0;
  }

  isZero(): boolean {
    return this.unscaled === 0n;
  }

  toFixed(scale = this.scale): string {
    const scaled = this.withScale(scale);
    const negative = scaled.unscaled < 0n;
    const magnitude = negative ? -scaled.unscaled : scaled.unscaled;
    const digits = magnitude.toString().padStart(scale + 1, "0");
    const integerPart = digits.slice(0, digits.length - scale);
    const fractionPart = scale > 0 ? `.${digits.slice(digits.length - scale)}` : "";
    return `${negative ? "-" : ""}${integerPart}${fractionPart}`;
  }

  toString(): string {
    return this.toFixed();
  }

  toJSON(): string {
    return this.toFixed();
  }
}

export const CURRENCY_EXPONENT: Readonly<Record<string, number>> = Object.freeze({
  EUR: 2,
  USD: 2,
  GBP: 2,
  CHF: 2,
  SEK: 2,
  NOK: 2,
  DKK: 2,
  PLN: 2,
  CZK: 2,
  HUF: 2,
});

export function currencyExponent(currency: string): number {
  return CURRENCY_EXPONENT[currency.toUpperCase()] ?? 2;
}

export class Money {
  private constructor(
    readonly minorUnits: bigint,
    readonly currency: string,
  ) {}

  static ofMinorUnits(value: bigint | string, currency: string): Money {
    const parsed = typeof value === "string" ? BigInt(value) : value;
    return new Money(parsed, currency.toUpperCase());
  }

  static fromDecimal(value: Decimal, currency: string): Money {
    const exponent = currencyExponent(currency);
    return new Money(value.withScale(exponent).unscaled, currency.toUpperCase());
  }

  static fromString(value: string, currency: string): Money {
    return Money.fromDecimal(Decimal.fromString(value), currency);
  }

  static zero(currency: string): Money {
    return new Money(0n, currency.toUpperCase());
  }

  get exponent(): number {
    return currencyExponent(this.currency);
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new TypeError(
        translateError("error.currencyMismatch", {
          left: this.currency,
          right: other.currency,
        }),
      );
    }
  }

  plus(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.minorUnits + other.minorUnits, this.currency);
  }

  minus(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.minorUnits - other.minorUnits, this.currency);
  }

  times(factor: Decimal | number | string): Money {
    const decimal =
      typeof factor === "string"
        ? Decimal.fromString(factor)
        : typeof factor === "number"
          ? Decimal.fromString(String(factor))
          : factor;
    const product = Decimal.fromBigInt(this.minorUnits).times(decimal);
    return new Money(product.withScale(0).unscaled, this.currency);
  }

  abs(): Money {
    return new Money(this.minorUnits < 0n ? -this.minorUnits : this.minorUnits, this.currency);
  }

  negate(): Money {
    return new Money(-this.minorUnits, this.currency);
  }

  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    return this.minorUnits < other.minorUnits ? -1 : this.minorUnits > other.minorUnits ? 1 : 0;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.minorUnits === other.minorUnits;
  }

  toDecimal(): Decimal {
    return Decimal.fromBigInt(this.minorUnits, this.exponent);
  }

  toFixed(): string {
    return this.toDecimal().toFixed();
  }

  toJSON(): string {
    return this.toFixed();
  }

  toString(): string {
    return `${this.toFixed()} ${this.currency}`;
  }
}
