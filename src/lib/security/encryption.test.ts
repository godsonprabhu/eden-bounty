import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { encryptSensitiveValue, decryptSensitiveValue } from "./encryption.ts";

describe("AES-256-GCM encryption utility", () => {
  const keyV1 = crypto.randomBytes(32).toString("hex");
  const keyV2 = crypto.randomBytes(32).toString("base64");
  const wrongKey = crypto.randomBytes(32).toString("hex");

  beforeEach(() => {
    process.env.DATA_ENCRYPTION_KEY = keyV1;
    process.env.DATA_ENCRYPTION_KEY_V2 = keyV2;
  });

  afterEach(() => {
    delete process.env.DATA_ENCRYPTION_KEY;
    delete process.env.DATA_ENCRYPTION_KEY_V2;
  });

  it("performs encryption/decryption round trip", () => {
    const plaintext = "Sensitive investor note: +60-12-345-6789";
    const encrypted = encryptSensitiveValue(plaintext);
    assert.ok(encrypted.startsWith("enc:v1:1:"));
    assert.equal(decryptSensitiveValue(encrypted), plaintext);
  });

  it("generates different IVs for identical plaintext", () => {
    const plaintext = "identical-secret";
    const a = encryptSensitiveValue(plaintext);
    const b = encryptSensitiveValue(plaintext);
    assert.notEqual(a, b);
    assert.equal(decryptSensitiveValue(a), plaintext);
    assert.equal(decryptSensitiveValue(b), plaintext);
  });

  it("rejects decryption with wrong encryption key", () => {
    const encrypted = encryptSensitiveValue("top-secret");
    process.env.DATA_ENCRYPTION_KEY = wrongKey;
    assert.throws(() => decryptSensitiveValue(encrypted));
  });

  it("rejects modified ciphertext", () => {
    const encrypted = encryptSensitiveValue("tamper-check");
    const parts = encrypted.split(":");
    parts[5] = Buffer.from("tampered").toString("base64url");
    assert.throws(() => decryptSensitiveValue(parts.join(":")));
  });

  it("rejects invalid authentication tag", () => {
    const encrypted = encryptSensitiveValue("auth-tag-check");
    const parts = encrypted.split(":");
    parts[4] = crypto.randomBytes(16).toString("base64url");
    assert.throws(() => decryptSensitiveValue(parts.join(":")));
  });

  it("supports key-version compatibility and key rotation", () => {
    const v1Cipher = encryptSensitiveValue("rotate-me", "1");
    const v2Cipher = encryptSensitiveValue("rotate-me", "2");
    assert.ok(v1Cipher.startsWith("enc:v1:1:"));
    assert.ok(v2Cipher.startsWith("enc:v1:2:"));
    assert.equal(decryptSensitiveValue(v1Cipher), "rotate-me");
    assert.equal(decryptSensitiveValue(v2Cipher), "rotate-me");
  });

  it("rejects malformed encrypted envelopes and passes through legacy plaintext", () => {
    assert.equal(decryptSensitiveValue("legacy-plaintext"), "legacy-plaintext");
    assert.throws(() => decryptSensitiveValue("enc:v1:1:bad"), /Malformed encrypted payload/);
  });
});
