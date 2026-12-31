import { createHash, createHmac } from "node:crypto";

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const bucket = process.env.R2_BUCKET_NAME ?? "boomin-media";
const endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "";

export function isR2Configured() {
  return Boolean(accountId && accessKeyId && secretAccessKey && bucket);
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value).digest();
}
function encodePath(value: string) {
  return value.split("/").map(part => encodeURIComponent(part)).join("/");
}

export function createR2PresignedUrl(method: "GET" | "PUT", objectKey: string, expiresSeconds = 900) {
  if (!isR2Configured()) throw new Error("Cloudflare R2 is not configured on the server.");
  if (!objectKey || objectKey.startsWith("/") || objectKey.split("/").includes("..")) {
    throw new Error("Invalid R2 object key.");
  }
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";
  const host = new URL(endpoint).host;
  const canonicalUri = `/${encodePath(bucket!)}/${encodePath(objectKey)}`;
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const params: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(Math.max(1, Math.min(604800, expiresSeconds))),
    "X-Amz-SignedHeaders": "host",
  };
  const canonicalQuery = Object.entries(params).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
  const canonicalRequest = [method, canonicalUri, canonicalQuery, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, hash(canonicalRequest)].join("\n");
  const dateKey = hmac("AWS4" + secretAccessKey, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, service);
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return `${endpoint}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
