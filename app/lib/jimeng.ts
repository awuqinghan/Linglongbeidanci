import crypto from "node:crypto";

export const runtime = "nodejs";

const HOST = "visual.volcengineapi.com";
const ENDPOINT = `https://${HOST}`;
const PATHNAME = "/";

const REGION = "cn-north-1";
const SERVICE = "cv";
const CONTENT_TYPE = "application/json";

const SUBMIT_ACTION = "CVSync2AsyncSubmitTask";
const GET_RESULT_ACTION = "CVSync2AsyncGetResult";
const VERSION = "2022-08-31";

const REQ_KEY = "jimeng_t2i_v30";

function getEnv(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim().length > 0 ? v.trim() : undefined;
}

function requireAkSk(): { ak: string; sk: string } {
  const ak = getEnv("JIMENG_ACCESS_KEY_ID");
  const skRaw = getEnv("JIMENG_SECRET_ACCESS_KEY");
  const skBase64 = getEnv("JIMENG_SECRET_ACCESS_KEY_BASE64");

  if (!ak || (!skRaw && !skBase64)) {
    throw new Error(
      "Missing Jimeng credentials: set JIMENG_ACCESS_KEY_ID and JIMENG_SECRET_ACCESS_KEY (or JIMENG_SECRET_ACCESS_KEY_BASE64) in .env.local",
    );
  }

  if (skBase64) {
    return { ak, sk: Buffer.from(skBase64, "base64").toString("utf8") };
  }

  // Important: do NOT auto-decode. Some providers' SK strings look like base64 but must be used as-is.
  return { ak, sk: skRaw ?? "" };
}

function hmacSha256(key: Buffer, msg: string): Buffer {
  return crypto.createHmac("sha256", key).update(msg, "utf8").digest();
}

function sha256Hex(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function formatXDate(nowUtc: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    String(nowUtc.getUTCFullYear()) +
    pad(nowUtc.getUTCMonth() + 1) +
    pad(nowUtc.getUTCDate()) +
    "T" +
    pad(nowUtc.getUTCHours()) +
    pad(nowUtc.getUTCMinutes()) +
    pad(nowUtc.getUTCSeconds()) +
    "Z"
  );
}

function encodeRfc3986(input: string): string {
  return encodeURIComponent(input).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function canonicalQuery(params: Record<string, string>): string {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  return entries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join("&");
}

function stableJsonStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJsonStringify(v)).join(",")}]`;
  }

  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts = keys.map((k) => `${JSON.stringify(k)}:${stableJsonStringify(obj[k])}`);
  return `{${parts.join(",")}}`;
}

function getSignatureKey(
  secretKey: string,
  dateStamp: string,
  regionName: string,
  serviceName: string,
): Buffer {
  const kDate = hmacSha256(Buffer.from(secretKey, "utf8"), dateStamp);
  const kRegion = hmacSha256(kDate, regionName);
  const kService = hmacSha256(kRegion, serviceName);
  return hmacSha256(kService, "request");
}

function signRequest(args: {
  ak: string;
  sk: string;
  method: "POST";
  host: string;
  pathname: string;
  queryParams: Record<string, string>;
  bodyBytes: Buffer;
  contentType?: string;
  region?: string;
  service?: string;
}): Record<string, string> {
  const contentType = args.contentType ?? CONTENT_TYPE;
  const region = args.region ?? REGION;
  const service = args.service ?? SERVICE;

  const now = new Date();
  const xDate = formatXDate(now);
  const dateStamp = xDate.slice(0, 8);
  const payloadHash = sha256Hex(args.bodyBytes);

  const canonicalQuerystring = canonicalQuery(args.queryParams);

  const signedHeaders = "host;x-date;x-content-sha256;content-type";
  const canonicalHeaders =
    `host:${args.host}\n` +
    `x-date:${xDate}\n` +
    `x-content-sha256:${payloadHash}\n` +
    `content-type:${contentType}\n`;

  const canonicalRequest =
    `${args.method}\n` +
    `${args.pathname}\n` +
    `${canonicalQuerystring}\n` +
    `${canonicalHeaders}\n` +
    `${signedHeaders}\n` +
    `${payloadHash}`;

  const credentialScope = `${dateStamp}/${region}/${service}/request`;
  const stringToSign =
    "HMAC-SHA256\n" +
    `${xDate}\n` +
    `${credentialScope}\n` +
    crypto.createHash("sha256").update(canonicalRequest, "utf8").digest("hex");

  const signingKey = getSignatureKey(args.sk, dateStamp, region, service);
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization =
    "HMAC-SHA256 " +
    `Credential=${args.ak}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, ` +
    `Signature=${signature}`;

  return {
    Host: args.host,
    "X-Date": xDate,
    "X-Content-Sha256": payloadHash,
    "Content-Type": contentType,
    Authorization: authorization,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

function getNumber(obj: Record<string, unknown>, key: string): number | null {
  const v = obj[key];
  return typeof v === "number" ? v : null;
}

function getString(obj: Record<string, unknown>, key: string): string | null {
  const v = obj[key];
  return typeof v === "string" ? v : null;
}

function getRecord(obj: Record<string, unknown>, key: string): Record<string, unknown> | null {
  return asRecord(obj[key]);
}

function getStringArray(obj: Record<string, unknown>, key: string): string[] | null {
  const v = obj[key];
  if (!Array.isArray(v)) return null;
  if (!v.every((x) => typeof x === "string")) return null;
  return v as string[];
}

async function postAction(
  action: string,
  body: Record<string, unknown>,
  opts?: { signal?: AbortSignal },
) {
  const { ak, sk } = requireAkSk();

  const query = { Action: action, Version: VERSION };
  const bodyBytes = Buffer.from(stableJsonStringify(body), "utf8");

  const headers = signRequest({
    ak,
    sk,
    method: "POST",
    host: HOST,
    pathname: PATHNAME,
    queryParams: query,
    bodyBytes,
  });

  const url = new URL(ENDPOINT);
  url.pathname = PATHNAME;
  url.search = canonicalQuery(query);

  const res = await fetch(url.toString(), {
    method: "POST",
    headers,
    body: bodyBytes,
    signal: opts?.signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Jimeng HTTP ${res.status} ${res.statusText}: ${text}`);
  }

  return (await res.json()) as unknown;
}

async function submitTask(
  prompt: string,
  opts?: { width?: number; height?: number; seed?: number; signal?: AbortSignal },
): Promise<string> {
  const body = {
    req_key: REQ_KEY,
    prompt,
    seed: opts?.seed ?? -1,
    width: opts?.width ?? 1024,
    height: opts?.height ?? 1024,
  };

  const raw = await postAction(SUBMIT_ACTION, body, { signal: opts?.signal });
  const result = asRecord(raw);
  if (!result) throw new Error(`Jimeng submit failed: ${JSON.stringify(raw)}`);

  const code = getNumber(result, "code");
  if (code !== 10000) throw new Error(`Jimeng submit failed: ${JSON.stringify(result)}`);

  const data = getRecord(result, "data");
  const taskId = data ? getString(data, "task_id") : null;
  if (!taskId) throw new Error(`Jimeng submit missing task_id: ${JSON.stringify(result)}`);

  return taskId;
}

async function getResult(
  taskId: string,
  opts?: { returnUrl?: boolean; signal?: AbortSignal },
): Promise<unknown> {
  const reqJson = stableJsonStringify({ return_url: opts?.returnUrl ?? true });
  const body = {
    req_key: REQ_KEY,
    task_id: taskId,
    req_json: reqJson,
  };

  return await postAction(GET_RESULT_ACTION, body, { signal: opts?.signal });
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export type JimengImageResult =
  | { kind: "url"; url: string }
  | { kind: "dataUrl"; dataUrl: string };

export async function generateJimengIllustration(
  prompt: string,
  opts?: {
    width?: number;
    height?: number;
    seed?: number;
    deadlineMs?: number;
    pollIntervalMs?: number;
  },
): Promise<JimengImageResult> {
  const deadlineMs = opts?.deadlineMs ?? Number(getEnv("JIMENG_DEADLINE_MS") ?? "60000");
  const pollIntervalMs = opts?.pollIntervalMs ?? 2000;

  const controller = new AbortController();
  const hardTimeoutMs = deadlineMs + 10_000;
  const t = setTimeout(() => controller.abort(), hardTimeoutMs);

  try {
    const taskId = await submitTask(prompt, {
      width: opts?.width ?? 1024,
      height: opts?.height ?? 1024,
      seed: opts?.seed ?? -1,
      signal: controller.signal,
    });

    const deadline = Date.now() + deadlineMs;

    while (Date.now() < deadline) {
      const raw = await getResult(taskId, { returnUrl: true, signal: controller.signal });
      const result = asRecord(raw);
      if (!result) throw new Error(`Jimeng getResult failed: ${JSON.stringify(raw)}`);

      const code = getNumber(result, "code");
      if (code !== 10000) throw new Error(`Jimeng getResult failed: ${JSON.stringify(result)}`);

      const data = getRecord(result, "data") ?? {};
      const status = getString(data, "status") ?? "";

      if (status === "done") {
        const imageUrls = getStringArray(data, "image_urls");
        if (imageUrls && imageUrls.length > 0) {
          return { kind: "url", url: imageUrls[0] };
        }

        const binaryB64 = getStringArray(data, "binary_data_base64");
        if (binaryB64 && binaryB64.length > 0) {
          return { kind: "dataUrl", dataUrl: `data:image/jpeg;base64,${binaryB64[0]}` };
        }

        throw new Error(`Jimeng done but no image payload: ${JSON.stringify(data)}`);
      }

      if (status === "expired" || status === "not_found") {
        throw new Error(`Jimeng task invalid (${status}): ${JSON.stringify(result)}`);
      }

      await sleep(pollIntervalMs);
    }

    throw new Error("Jimeng timeout");
  } finally {
    clearTimeout(t);
  }
}
