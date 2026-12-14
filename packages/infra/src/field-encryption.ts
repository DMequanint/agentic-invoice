import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX_V1 = "enc:v1:";
const PREFIX_V2 = "enc:v2:";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function parseKey(raw: string): Buffer {
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("FIELD_ENCRYPTION_KEY must be 32 base64-encoded bytes");
  }
  return key;
}

function keyId(key: Buffer): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 12);
}

function encryptionKeys(): Buffer[] {
  const raw = process.env.FIELD_ENCRYPTION_KEYS ?? process.env.FIELD_ENCRYPTION_KEY;
  if (!raw) return [];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .map(parseKey);
}

export function isFieldEncryptionEnabled(): boolean {
  return encryptionKeys().length > 0;
}

export function currentKeyId(): string | null {
  const keys = encryptionKeys();
  return keys.length > 0 ? keyId(keys[0] as Buffer) : null;
}

export function isEncryptedWithCurrentKey(value: string | null): boolean {
  const id = currentKeyId();
  return typeof value === "string" && id !== null && value.startsWith(`${PREFIX_V2}${id}:`);
}

export function encryptField(value: string | null): string | null {
  if (value === null) return null;
  const keys = encryptionKeys();
  if (keys.length === 0) return value;
  const key = keys[0] as Buffer;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX_V2}${keyId(key)}:${iv.toString("base64")}:${ciphertext.toString("base64")}:${tag.toString("base64")}`;
}

function decryptWith(key: Buffer, iv: string, ciphertext: string, tag: string): string {
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function decryptField(value: string | null): string | null {
  if (value === null) return value;
  if (value.startsWith(PREFIX_V2)) {
    const [id, iv, ciphertext, tag] = value.slice(PREFIX_V2.length).split(":");
    const key = encryptionKeys().find((candidate) => keyId(candidate) === id);
    if (!key || !iv || !ciphertext || !tag) {
      throw new Error("No configured key can decrypt this field");
    }
    return decryptWith(key, iv, ciphertext, tag);
  }
  if (value.startsWith(PREFIX_V1)) {
    const [iv, ciphertext, tag] = value.slice(PREFIX_V1.length).split(":");
    if (!iv || !ciphertext || !tag) throw new Error("Malformed encrypted field value");
    for (const key of encryptionKeys()) {
      try {
        return decryptWith(key, iv, ciphertext, tag);
      } catch {
        continue;
      }
    }
    throw new Error("No configured key can decrypt this field");
  }
  return value;
}
