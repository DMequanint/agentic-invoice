import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function encryptionKey(): Buffer | null {
  const raw = process.env.FIELD_ENCRYPTION_KEY;
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("FIELD_ENCRYPTION_KEY must be 32 base64-encoded bytes");
  }
  return key;
}

export function isFieldEncryptionEnabled(): boolean {
  return Boolean(process.env.FIELD_ENCRYPTION_KEY);
}

export function encryptField(value: string | null): string | null {
  if (value === null) return null;
  const key = encryptionKey();
  if (!key) return value;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${ciphertext.toString("base64")}:${tag.toString("base64")}`;
}

export function decryptField(value: string | null): string | null {
  if (value === null || !value.startsWith(PREFIX)) return value;
  const key = encryptionKey();
  if (!key) {
    throw new Error("FIELD_ENCRYPTION_KEY is required to decrypt stored fields");
  }
  const [ivPart, ciphertextPart, tagPart] = value.slice(PREFIX.length).split(":");
  if (!ivPart || !ciphertextPart || !tagPart) {
    throw new Error("Malformed encrypted field value");
  }
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivPart, "base64"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
