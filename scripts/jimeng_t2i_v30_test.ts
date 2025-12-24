import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// 即梦文生图3.0（jimeng_t2i_v30）TypeScript 测试脚本
// 参考你的 Python 版本：HMAC-SHA256 签名 + 提交任务 + 轮询结果
//
// 使用方式（建议先设置环境变量）：
//   export VOLC_ACCESS_KEY_ID=...
//   export VOLC_SECRET_ACCESS_KEY=...
//   pnpm -C my-app jimeng:test
//
// 可选：如果你的 SecretKey 是 base64 形式（不确定），可以改用：
//   export VOLC_SECRET_ACCESS_KEY_BASE64=...
const HOST = "visual.volcengineapi.com";
const ENDPOINT = `https://${HOST}`;
const PATHNAME = "/"; // 文档示例：https://visual.volcengineapi.com/?Action=...&Version=...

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
  const ak = getEnv("VOLC_ACCESS_KEY_ID");
  const skPlain = getEnv("VOLC_SECRET_ACCESS_KEY");
  const skBase64 = getEnv("VOLC_SECRET_ACCESS_KEY_BASE64");

  if (!ak) {
    throw new Error(
      "缺少 VOLC_ACCESS_KEY_ID：请通过环境变量提供 AccessKeyId。",
    );
  }

  if (skPlain) return { ak, sk: skPlain };

  if (skBase64) {
    // 兼容你贴出来的 SK 看起来像 base64 的情况（也可能其实是明文，取决于你平台给的格式）
    const decoded = Buffer.from(skBase64, "base64").toString("utf8");
    return { ak, sk: decoded };
  }

  throw new Error(
    "缺少 VOLC_SECRET_ACCESS_KEY（或 VOLC_SECRET_ACCESS_KEY_BASE64）：请通过环境变量提供 SecretAccessKey。",
  );
}

function hmacSha256(key: Buffer, msg: string): Buffer {
  return crypto.createHmac("sha256", key).update(msg, "utf8").digest();
}

function sha256Hex(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function formatXDate(nowUtc: Date): string {
  // yyyyMMdd'T'HHmmss'Z' (UTC)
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
  // encodeURIComponent 会保留 -_.!~*'()，这里把 !*'() 也转义，贴近 RFC3986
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
  const parts = keys.map((k) => {
    const v = obj[k];
    return `${JSON.stringify(k)}:${stableJsonStringify(v)}`;
  });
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
  method: "POST" | "GET";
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

  // 按文档示例：host;x-date;x-content-sha256;content-type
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

async function postAction(action: string, body: Record<string, unknown>) {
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
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} ${res.statusText}: ${text}`);
  }

  return (await res.json()) as unknown;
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
  const v = obj[key];
  return asRecord(v);
}

function getStringArray(obj: Record<string, unknown>, key: string): string[] | null {
  const v = obj[key];
  if (!Array.isArray(v)) return null;
  if (!v.every((x) => typeof x === "string")) return null;
  return v as string[];
}

async function submitTask(prompt: string, opts?: { width?: number; height?: number; seed?: number }) {
  const body = {
    req_key: REQ_KEY,
    prompt,
    seed: opts?.seed ?? -1,
    width: opts?.width ?? 1024,
    height: opts?.height ?? 1024,
  };

  const raw = await postAction(SUBMIT_ACTION, body);
  const result = asRecord(raw);
  if (!result) throw new Error(`提交任务失败：${JSON.stringify(raw)}`);

  const code = getNumber(result, "code");
  if (code !== 10000) throw new Error(`提交任务失败：${JSON.stringify(result)}`);

  const data = getRecord(result, "data");
  const taskId = data ? getString(data, "task_id") : null;
  if (!taskId) throw new Error(`提交任务未返回 task_id：${JSON.stringify(result)}`);

  return taskId;
}

async function getResult(taskId: string, opts?: { returnUrl?: boolean }) {
  const reqJson = stableJsonStringify({ return_url: opts?.returnUrl ?? true });
  const body = {
    req_key: REQ_KEY,
    task_id: taskId,
    req_json: reqJson,
  };

  return await postAction(GET_RESULT_ACTION, body);
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function main() {
  // 你可以通过环境变量覆盖：
  //   JIMENG_PROMPT / JIMENG_WIDTH / JIMENG_HEIGHT / JIMENG_SEED / JIMENG_DEADLINE_SEC
  const prompt =
    getEnv("JIMENG_PROMPT") ??
    "一只可爱的柯基在草地上叼着气球，治愈系插画风格";

  const width = Number(getEnv("JIMENG_WIDTH") ?? "1024");
  const height = Number(getEnv("JIMENG_HEIGHT") ?? "1024");
  const seed = Number(getEnv("JIMENG_SEED") ?? "-1");
  const deadlineSec = Number(getEnv("JIMENG_DEADLINE_SEC") ?? "120");

  console.log("提交任务中...");
  const taskId = await submitTask(prompt, { width, height, seed });
  console.log("task_id=", taskId);

  console.log("轮询结果中...");
  const deadline = Date.now() + deadlineSec * 1000;
  let lastStatus: string | null = null;

  while (Date.now() < deadline) {
    const raw = await getResult(taskId, { returnUrl: true });
    const result = asRecord(raw);
    if (!result) throw new Error(`查询失败：${JSON.stringify(raw)}`);

    const code = getNumber(result, "code");
    if (code !== 10000) throw new Error(`查询失败：${JSON.stringify(result)}`);

    const data = getRecord(result, "data") ?? {};
    const status = getString(data, "status") ?? undefined;
    if (status && status !== lastStatus) {
      console.log("status=", status);
      lastStatus = status;
    }

    if (status === "done") {
      const imageUrls = getStringArray(data, "image_urls");
      const binaryB64 = getStringArray(data, "binary_data_base64");

      if (imageUrls && imageUrls.length > 0) {
        console.log("image_urls=");
        for (const u of imageUrls) console.log("-", u);
        return;
      }

      if (binaryB64 && binaryB64.length > 0) {
        console.log(`binary_data_base64 count=${binaryB64.length}`);
        const first = binaryB64[0];
        const imgBytes = Buffer.from(first, "base64");
        const outPath =
          getEnv("JIMENG_OUT_PATH") ??
          path.join(process.cwd(), "jimeng_out.jpg");
        await fs.writeFile(outPath, imgBytes);
        console.log("已保存：", outPath);
        return;
      }

      console.log("done 但未返回 image_urls 或 binary_data_base64：", data);
      return;
    }

    if (status === "expired" || status === "not_found") {
      throw new Error(`任务不可用（${status}）：${JSON.stringify(result)}`);
    }

    await sleep(2000);
  }

  throw new Error(`轮询超时（${deadlineSec}s），请稍后重试或增大 JIMENG_DEADLINE_SEC。`);
}

main().catch((err) => {
  console.error("ERROR:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
