import { translateError } from "./errors";

declare const brand: unique symbol;

export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type UUID = Brand<string, "UUID">;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUUID(value: string): value is UUID {
  return UUID_PATTERN.test(value);
}

export function asUUID(value: string): UUID {
  if (!isUUID(value)) {
    throw new TypeError(translateError("error.invalidUuid", { value }));
  }
  return value;
}

export function newUUID(): UUID {
  return crypto.randomUUID() as UUID;
}
