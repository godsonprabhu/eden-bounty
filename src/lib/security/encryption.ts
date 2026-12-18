import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const KEY_LENGTH_BYTES = 32;
const PREFIX = "enc:v1";

/**
 * Resolve a 32-byte encryption key for the requested key version from server-only env vars.
 * Never expose DATA_ENCRYPTION_KEY* via NEXT_PUBLIC_ or client bundles.
 */
function getKeyForVersion(version: string): Buffer {
  const envName = version === "1" ? "DATA_ENCRYPTION_KEY" : `DATA_ENCRYPTION_KEY_V${version}`;
  const raw = process.env[envName] || process.env.DATA_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(`Missing server-side encryption key (${envName})`);
  }

  const buf = raw.length === 64 && /^[0-9a-fA-F]+$/.test(raw)
    ? Buffer.from(raw, "hex")
    : Buffer.from(raw, "base64");

  if (buf.length !== KEY_LENGTH_BYTES) {
    throw new Error(`${envName} must decode to exactly ${KEY_LENGTH_BYTES} bytes (AES-256)`);
  }
  return buf;
}

/**
 * Encrypt a sensitive string using AES-256-GCM with a random 96-bit IV and versioned envelope.
 */
export function encryptSensitiveValue(plaintext: string, keyVersion = "1"): string {
  const key = getKeyForVersion(keyVersion);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    PREFIX,
    keyVersion,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

/**
 * Decrypt a versioned AES-256-GCM envelope. Returns legacy plaintext unchanged if not prefixed.
 */
export function decryptSensitiveValue(payload: string): string {
  if (!payload.startsWith(`${PREFIX}:`)) {
    return payload;
  }

  const parts = payload.split(":");
  if (parts.length !== 6) {
    throw new Error("Malformed encrypted payload");
  }

  const [, , version, ivB64, tagB64, dataB64] = parts;
  const key = getKeyForVersion(version);
  const iv = Buffer.from(ivB64, "base64url");
  const authTag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(dataB64, "base64url");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
