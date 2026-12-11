/*
 * Cloudflare R2, where the bytes of shared files live. R2 speaks the S3 protocol, so this is three
 * signed requests and nothing else.
 *
 * Without the four variables there is no R2 and shares keep going to Firestore, so a deployment
 * that has not been given them yet keeps working.
 */

import { AwsClient } from "aws4fetch";
import { HttpError } from "./errors";

export interface R2Config {
  readonly endpoint: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

export interface R2 {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Deleting a key that is not there succeeds. */
  remove(key: string): Promise<void>;
}

export function r2ConfigFrom(env: Record<string, string | undefined>): R2Config | null {
  const { R2_ENDPOINT: endpoint, R2_BUCKET: bucket, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey } = env;
  return endpoint && bucket && accessKeyId && secretAccessKey
    ? { endpoint: endpoint.replace(/\/+$/, ""), bucket, accessKeyId, secretAccessKey }
    : null;
}

export function createR2(config: R2Config, send: (request: Request) => Promise<Response> = request => fetch(request)): R2 {
  const signer = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  });

  async function call(key: string, init: RequestInit): Promise<Response> {
    const response = await send(await signer.sign(`${config.endpoint}/${config.bucket}/${key}`, init));
    if (!response.ok) {
      // R2 explains itself in XML (AccessDenied, SignatureDoesNotMatch, NoSuchBucket...).
      const code = /<Code>(\w+)<\/Code>/.exec(await response.text().catch(() => ""))?.[1];
      throw new HttpError(502, "StorageError", `The file storage answered ${response.status}${code ? ` (${code})` : ""}.`);
    }
    return response;
  }

  return {
    async put(key, bytes, contentType) {
      await call(key, { method: "PUT", body: new Uint8Array(bytes), headers: { "Content-Type": contentType } });
    },
    async get(key) {
      return Buffer.from(await (await call(key, { method: "GET" })).arrayBuffer());
    },
    async remove(key) {
      await call(key, { method: "DELETE" });
    },
  };
}
