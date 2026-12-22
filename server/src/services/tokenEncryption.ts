import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { config } from "../config/env.js";
import { HttpError } from "../utils/errors.js";

function encryptionKey() {
  const key = config.youtubeTokenEncryptionKey;
  if (!/^[a-f0-9]{64}$/i.test(key)) {
    throw new HttpError(
      503,
      "YOUTUBE_NOT_CONFIGURED",
      "YouTube publishing is not configured on the server.",
    );
  }
  return Buffer.from(key, "hex");
}

export function assertYoutubeTokenEncryptionConfigured() {
  encryptionKey();
}

export function encryptRefreshToken(refreshToken: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(refreshToken, "utf8"), cipher.final()]);
  return ["v1", iv.toString("hex"), cipher.getAuthTag().toString("hex"), ciphertext.toString("hex")].join(".");
}

export function decryptRefreshToken(encrypted: string) {
  const [version, ivHex, tagHex, ciphertextHex, extra] = encrypted.split(".");
  if (
    version !== "v1" ||
    !ivHex ||
    !tagHex ||
    !ciphertextHex ||
    extra !== undefined ||
    !/^[a-f0-9]{24}$/i.test(ivHex) ||
    !/^[a-f0-9]{32}$/i.test(tagHex) ||
    !/^(?:[a-f0-9]{2})+$/i.test(ciphertextHex)
  ) {
    throw new HttpError(503, "YOUTUBE_CREDENTIAL_INVALID", "The YouTube connection must be renewed.");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new HttpError(503, "YOUTUBE_CREDENTIAL_INVALID", "The YouTube connection must be renewed.");
  }
}
