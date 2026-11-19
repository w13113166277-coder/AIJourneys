import "server-only";
import { createCipheriv, createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import os from "node:os";
import { getSetting } from "@/server/settings-repo";

/**
 * 飞猪 AI 开放平台 MCP 服务端代理（密钥只存服务端，绝不下发浏览器）。
 *
 * 端点：https://flyai.open.fliggy.com/mcp
 * 协议：JSON-RPC 2.0 over Streamable HTTP（POST tools/call，无需 initialize 握手；
 *       响应可能是 application/json 或 text/event-stream）
 * 认证（严格对齐官方 CLI @fly-ai/flyai-cli，实测通过）：
 * - `Authorization: Bearer <apiKey>`
 * - HMAC-SHA256 请求签名（HMAC key 为**签名密钥 signSecret**，不是 apiKey）：
 *   x-flyai-sign-ver=7 / x-flyai-sign-alg=hmac-sha256 / x-flyai-ts(毫秒) /
 *   x-flyai-nonce(16B hex) / x-flyai-sign(base64url)
 *   签名字符串：method\npathname\nts\nnonce\nsha256hex(body)\nsha256hex(Bearer 归一化后的 authorization)
 * - x-ff-ctx：客户端上下文 JSON → gzip → AES-256-GCM(key=sha256(signSecret)) → [0x01|iv|ct|tag] base64
 * - x-ttid: ai2c(sk.clawhub)；User-Agent: flyai-cli/1.0.6 (...)
 *
 * 已接入工具（下划线命名，参数 camelCase）：
 * - search_poi           景点/POI 搜索（cityName 必填，keyword/category/poiLevel 可选）
 * - fliggy_fast_search   关键词全域搜索（query；返回 itemList[].info，pk=poi_<id>）
 * - fliggy_ai_search     AI 语义搜索（query；返回 markdown 攻略文本）
 */

const MCP_URL = process.env.FLYAI_MCP_URL ?? "https://flyai.open.fliggy.com/mcp";
const TTID = "ai2c(sk.clawhub)";
const CLIENT_UA = `flyai-cli/1.0.6 (Node.js ${process.version}; ${os.platform()} ${os.arch()})`;

/** 签名密钥：与官方 CLI 默认值一致，可用 FLYAI_SIGN_SECRET 覆盖（一般无需配置） */
const DEFAULT_SIGN_SECRET = "XSbdYnucPARDc9knhD8+X6hxdD1Nh6ZGI6Hadg25kBw=";
function getSignSecret(): string {
  return process.env.FLYAI_SIGN_SECRET?.trim() || DEFAULT_SIGN_SECRET;
}

/** 飞猪 Key：优先后台 app_settings（flyai_api_key），环境变量 FLYAI_API_KEY 仅作过渡兜底 */
export async function getFlyaiApiKey(): Promise<string | null> {
  const fromDb = (await getSetting("flyai_api_key"))?.trim();
  if (fromDb) return fromDb;
  return process.env.FLYAI_API_KEY?.trim() || null;
}

export async function isFlyaiConfigured(): Promise<boolean> {
  return Boolean(await getFlyaiApiKey());
}

/** 用户端分类 tab → search_poi 的英文 category 参数（官方枚举） */
export const FLYAI_CATEGORY_MAP = {
  自然风光: "nature",
  山湖田园: "lake",
  人文古迹: "historic site",
  主题乐园: "theme park",
  公园乐园: "theme park",
  露营: "camping",
  温泉: "hot spring",
  海边: "beach",
  博物馆: "museum",
} as const;
export const FLYAI_POI_CATEGORIES = Object.keys(FLYAI_CATEGORY_MAP) as string[];

/** 规范化后的飞猪 POI（坐标为飞猪原始返回，实测接近 WGS84；入库/上图前需转 GCJ-02） */
export interface FlyaiPoi {
  poiId: string | null;
  name: string;
  address: string;
  category: string;
  description: string;
  lat: number | null;
  lng: number | null;
  image: string | null;
  price: number | null;
  priceText: string | null;
  jumpUrl: string | null;
  poiLevel: number | null;
  free: boolean | null;
  rank: string | null;
  ticketName: string | null;
  source: "flyai";
}

export interface FlyaiKeywordItem {
  pk: string | null;
  title: string;
  image: string | null;
  price: number | null;
  priceText: string | null;
  jumpUrl: string | null;
  tags: string[];
  source: "flyai";
}

export interface FlyaiGuideResult {
  markdown: string;
  systemMessage: string | null;
}

export class FlyaiConfigError extends Error {
  code = "FLYAI_NOT_CONFIGURED";
  constructor(message = "尚未配置飞猪 AI API Key") {
    super(message);
    this.name = "FlyaiConfigError";
  }
}

export class FlyaiRemoteError extends Error {
  code = "FLYAI_REMOTE_ERROR";
  constructor(
    message: string,
    public rpcCode?: number,
  ) {
    super(message);
    this.name = "FlyaiRemoteError";
  }
}

/** 简单的进程内 TTL 缓存（热点查询 10 分钟） */
interface CacheEntry {
  at: number;
  value: unknown;
}
const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function cacheGet<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.value as T;
}
function cacheSet<T>(key: string, value: T): void {
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}
/** 管理后台/测试可手动清缓存 */
export function clearFlyaiCache(): void {
  cache.clear();
}

/* ------------------------- 官方签名与客户端上下文 ------------------------- */

function sha256Hex(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

function normalizeBearer(key: string): string {
  const t = key.trim();
  return t.startsWith("Bearer ") ? t : `Bearer ${t}`;
}

/** 对齐官方 CLI：x-flyai-sign-* 请求头（HMAC key = signSecret） */
function signRequest(
  signSecret: string,
  opts: { method: string; pathname: string; timestampMs: string; body: string; authorization: string },
): Record<string, string> {
  const nonce = randomBytes(16).toString("hex");
  const toSign = [
    opts.method,
    opts.pathname,
    opts.timestampMs,
    nonce,
    sha256Hex(opts.body),
    sha256Hex(normalizeBearer(opts.authorization)),
  ].join("\n");
  const sign = createHmac("sha256", signSecret.trim()).update(toSign, "utf8").digest("base64url");
  return {
    "x-flyai-sign-ver": "7",
    "x-flyai-sign-alg": "hmac-sha256",
    "x-flyai-ts": opts.timestampMs,
    "x-flyai-nonce": nonce,
    "x-flyai-sign": sign,
  };
}

let cachedDeviceId: string | null = null;
function deviceIdHash(): string {
  if (!cachedDeviceId) cachedDeviceId = randomUUID();
  return sha256Hex(cachedDeviceId).toLowerCase();
}

function memoryTierGB(): number {
  const gb = os.totalmem() / 0x40000000;
  return gb <= 2 ? 2 : gb <= 4 ? 4 : gb <= 8 ? 8 : gb <= 16 ? 16 : 32;
}

/** 对齐官方 CLI 的 x-ff-ctx：gzip(JSON) → AES-256-GCM(key=sha256(signSecret)) → [1|iv|ct|tag] base64 */
function buildFfCtx(signSecret: string): string {
  const cpus = os.cpus().length;
  const tier = memoryTierGB();
  const ctx = {
    machine: {
      platform: os.platform(),
      arch: os.arch(),
      cpus,
      memoryTierGB: tier,
      osType: os.type(),
      nodeVersion: process.version,
      osReleaseMajor: os.release().match(/^(\d+)/)?.[1] ?? "0",
    },
    fingerprint: {
      language: "en",
      platform: "Linux",
      userAgent: CLIENT_UA,
      hardwareConcurrency: cpus,
      deviceMemory: tier,
      clientSurface: "cli",
      timezoneOffset: new Date().getTimezoneOffset(),
      deviceId: deviceIdHash(),
    },
  };
  const gz = gzipSync(Buffer.from(JSON.stringify(ctx), "utf-8"));
  const keyHash = createHash("sha256").update(signSecret.trim(), "utf8").digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyHash, iv);
  const ct = Buffer.concat([cipher.update(gz), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([1]), iv, ct, tag]).toString("base64");
}

/* ------------------------------ JSON-RPC 调用 ------------------------------ */

interface RpcResponse {
  jsonrpc: "2.0";
  id?: number | string;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/**
 * Streamable HTTP 响应既可能是单个 JSON，也可能是 SSE（data: 行）。
 * 这里两种都解析，取第一条 JSON-RPC result/error。
 */
function extractRpcPayload(raw: string): RpcResponse | null {
  const trimmed = raw.trim();
  const candidates: unknown[] = [];

  if (trimmed.startsWith("{")) {
    try {
      candidates.push(JSON.parse(trimmed));
    } catch {
      /* 落到 SSE 解析 */
    }
  }
  if (trimmed.includes("data:")) {
    for (const line of raw.split(/\r?\n/)) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      const body = s.slice(5).trim();
      if (!body || body === "[DONE]") continue;
      try {
        candidates.push(JSON.parse(body));
      } catch {
        /* 忽略无法解析的分片 */
      }
    }
  }
  if (candidates.length === 0) {
    const matches = trimmed.match(/\{[\s\S]*\}/g);
    if (matches) {
      for (const m of matches) {
        try {
          candidates.push(JSON.parse(m));
        } catch {
          /* ignore */
        }
      }
    }
  }

  for (const c of candidates) {
    if (c && typeof c === "object" && "jsonrpc" in c) return c as RpcResponse;
  }
  return null;
}

/** 发送一条已签名的 JSON-RPC tools/call（对齐官方 CLI，无需 initialize 握手） */
async function rpcCall(tool: string, args: Record<string, unknown>): Promise<unknown> {
  const apiKey = await getFlyaiApiKey();
  if (!apiKey) throw new FlyaiConfigError();
  const signSecret = getSignSecret();

  const url = new URL(MCP_URL.replace(/\/$/, ""));
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: tool, arguments: args },
  });
  const authorization = normalizeBearer(apiKey);
  const timestampMs = Date.now().toString();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    Authorization: authorization,
    "x-ff-ctx": buildFfCtx(signSecret),
    "x-ttid": TTID,
    "User-Agent": CLIENT_UA,
    ...signRequest(signSecret, {
      method: "POST",
      pathname: url.pathname || "/",
      timestampMs,
      body,
      authorization,
    }),
  };

  const res = await fetch(url.toString(), {
    method: "POST",
    headers,
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(180_000),
  });
  const raw = await res.text();
  if (!res.ok) {
    // 401/403 或工具未授权（-32601）等：优先解析 JSON-RPC 错误体，细节留服务端日志
    const rpcErr = extractRpcPayload(raw)?.error;
    console.error(`[flyai] HTTP ${res.status} tool=${tool}:`, rpcErr ?? raw.slice(0, 200));
    if (rpcErr?.code === -32601) {
      throw new FlyaiRemoteError(`飞猪工具 ${tool} 未开通权限`, rpcErr.code);
    }
    throw new FlyaiRemoteError(`飞猪服务暂时不可用（HTTP ${res.status}）`, -32001);
  }
  const rpc = extractRpcPayload(raw);
  if (!rpc) throw new FlyaiRemoteError("飞猪返回无法解析（非 JSON-RPC/SSE）");
  if (rpc.error) {
    console.error(`[flyai] rpc error tool=${tool}:`, rpc.error);
    throw new FlyaiRemoteError(`飞猪工具 ${tool} 报错：${rpc.error.message}`, rpc.error.code);
  }
  return rpc.result;
}

/** MCP tools/call 的 result 常见形态：{ content: [{ type:'text', text: '<json string>' }] } */
function unwrapToolResult(result: unknown): unknown {
  if (result == null || typeof result !== "object") return result;
  const r = result as {
    isError?: boolean;
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
    itemList?: unknown;
    data?: unknown;
  };
  if (r.isError) {
    const t = r.content?.[0]?.text ?? "工具返回 isError";
    throw new FlyaiRemoteError(t);
  }
  if (r.structuredContent != null) return r.structuredContent;
  // content[].text 里是 JSON 字符串（或纯文本，如 fliggy_ai_search 的 markdown）
  const textBlock = r.content?.find((c) => c.type === "text" && typeof c.text === "string");
  if (textBlock?.text) {
    const t = textBlock.text.trim();
    try {
      return JSON.parse(t);
    } catch {
      return { rawText: t };
    }
  }
  if (r.itemList != null) return r.itemList;
  if (r.data != null) return r.data;
  return result;
}

/** 从各种可能的返回里取出 itemList 数组 */
function extractItemList(unwrapped: unknown): unknown[] {
  if (Array.isArray(unwrapped)) return unwrapped;
  if (unwrapped && typeof unwrapped === "object") {
    const u = unwrapped as Record<string, unknown>;
    if (Array.isArray(u.itemList)) return u.itemList;
    if (Array.isArray(u.items)) return u.items;
    if (Array.isArray(u.list)) return u.list;
    if (u.data && typeof u.data === "object") {
      const d = u.data as Record<string, unknown>;
      if (Array.isArray(d.itemList)) return d.itemList;
      if (Array.isArray(d.list)) return d.list;
      if (Array.isArray(d.items)) return d.items;
    }
  }
  return [];
}

/** 飞猪返回体尾部的系统提示（如体验模式提示），可取出来给前端/日志用 */
function extractSystemMessage(unwrapped: unknown): string | null {
  if (unwrapped && typeof unwrapped === "object") {
    const u = unwrapped as Record<string, unknown>;
    if (typeof u.systemMessage === "string" && u.systemMessage.trim()) return u.systemMessage.trim();
  }
  return null;
}

function toNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
}
function toStr(v: unknown): string {
  return v == null ? "" : String(v).trim();
}
function firstValid(...vals: unknown[]): string {
  for (const v of vals) {
    const s = toStr(v);
    if (s) return s;
  }
  return "";
}

/* ----------------------------- 规范化：search_poi ----------------------------- */

interface RawPoi extends Record<string, unknown> {
  id?: unknown;
  name?: unknown;
  address?: unknown;
  category?: unknown;
  description?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  mainPic?: unknown;
  jumpUrl?: unknown;
  ticketInfo?: unknown;
  poiLevel?: unknown;
  freePoiStatus?: unknown;
  listRank?: unknown;
}

function normalizePoi(raw: unknown): FlyaiPoi | null {
  if (!raw || typeof raw !== "object") return null;
  const it = raw as RawPoi;
  const name = firstValid(it.name, it.title);
  if (!name) return null;

  const ticket = (it.ticketInfo ?? null) as Record<string, unknown> | null;
  const price = ticket ? toNumber(ticket.price) : toNumber(it.price);
  const priceText = ticket ? toStr(ticket.price) || null : toStr(it.price) || null;
  const freeStatus = toStr(it.freePoiStatus);

  return {
    poiId: firstValid(it.id, it.poiId) || null,
    name,
    address: firstValid(it.address, it.addr, it.location),
    category: firstValid(it.category, it.categoryName, it.type),
    description: firstValid(it.description, it.desc, it.summary),
    lat: toNumber(it.latitude ?? it.lat),
    lng: toNumber(it.longitude ?? it.lng),
    image: firstValid(it.mainPic, it.picUrl, it.image, it.cover) || null,
    price,
    priceText,
    jumpUrl: firstValid(it.jumpUrl, it.linkUrl, it.url) || null,
    poiLevel: toNumber(it.poiLevel),
    free: freeStatus ? freeStatus === "FREE" : null,
    rank: firstValid(it.listRank) || null,
    ticketName: ticket ? firstValid(ticket.ticketName) || null : null,
    source: "flyai",
  };
}

export interface FlyaiPoiQuery {
  city: string;
  keyword?: string;
  /** 中文分类（FLYAI_CATEGORY_MAP 的 key），服务端映射为官方英文枚举 */
  category?: string;
  poiLevel?: number;
}

export async function searchFlyaiPoi(q: FlyaiPoiQuery): Promise<FlyaiPoi[]> {
  const city = q.city.trim();
  if (!city) throw new FlyaiRemoteError("cityName 为必填项");
  const args: Record<string, unknown> = { cityName: city };
  if (q.keyword?.trim()) args.keyword = q.keyword.trim();
  if (q.category?.trim()) {
    const mapped =
      FLYAI_CATEGORY_MAP[q.category.trim() as keyof typeof FLYAI_CATEGORY_MAP] ?? q.category.trim();
    args.category = mapped;
  }
  if (q.poiLevel && q.poiLevel >= 1 && q.poiLevel <= 5) args.poiLevel = q.poiLevel;

  const cacheKey = `poi:${JSON.stringify(args)}`;
  const cached = cacheGet<FlyaiPoi[]>(cacheKey);
  if (cached) return cached;

  const result = await rpcCall("search_poi", args);
  const list = extractItemList(unwrapToolResult(result))
    .map(normalizePoi)
    .filter((p): p is FlyaiPoi => p !== null);
  cacheSet(cacheKey, list);
  return list;
}

/* ------------------------- 规范化：fliggy_fast_search ------------------------- */

interface RawKwInfo extends Record<string, unknown> {
  pk?: unknown;
  title?: unknown;
  picUrl?: unknown;
  price?: unknown;
  jumpUrl?: unknown;
  tags?: unknown;
}

function normalizeKeyword(raw: unknown): FlyaiKeywordItem | null {
  if (!raw || typeof raw !== "object") return null;
  // fliggy_fast_search 的条目包了一层 { info: {...} }
  const wrapper = raw as Record<string, unknown>;
  const it = (
    wrapper.info && typeof wrapper.info === "object" ? wrapper.info : wrapper
  ) as RawKwInfo;
  const title = firstValid(it.title, it.name);
  if (!title) return null;
  const tags = Array.isArray(it.tags)
    ? it.tags.map((t) => toStr(t)).filter(Boolean)
    : toStr(it.tags)
      ? [toStr(it.tags)]
      : [];
  return {
    pk: firstValid(it.pk) || null,
    title,
    image: firstValid(it.picUrl, it.mainPic, it.image, it.cover) || null,
    price: toNumber(it.price),
    priceText: toStr(it.price) || null,
    jumpUrl: firstValid(it.jumpUrl, it.linkUrl, it.url) || null,
    tags,
    source: "flyai",
  };
}

export async function keywordSearch(query: string): Promise<FlyaiKeywordItem[]> {
  const q = query.trim();
  if (!q) throw new FlyaiRemoteError("query 不能为空");

  const cacheKey = `kw:${q}`;
  const cached = cacheGet<FlyaiKeywordItem[]>(cacheKey);
  if (cached) return cached;

  const result = await rpcCall("fliggy_fast_search", { query: q });
  const list = extractItemList(unwrapToolResult(result))
    .map(normalizeKeyword)
    .filter((p): p is FlyaiKeywordItem => p !== null);
  cacheSet(cacheKey, list);
  return list;
}

/* -------------------------- fliggy_ai_search：AI 攻略 -------------------------- */

/** AI 语义搜索：返回 markdown 攻略文本（用于「AI 攻略生成」） */
export async function aiSearchGuide(query: string): Promise<FlyaiGuideResult> {
  const q = query.trim();
  if (!q) throw new FlyaiRemoteError("query 不能为空");

  const cacheKey = `ai:${q}`;
  const cached = cacheGet<FlyaiGuideResult>(cacheKey);
  if (cached) return cached;

  const result = await rpcCall("fliggy_ai_search", { query: q });
  const unwrapped = unwrapToolResult(result);
  let markdown = "";
  if (typeof unwrapped === "string") {
    markdown = unwrapped;
  } else if (unwrapped && typeof unwrapped === "object") {
    const u = unwrapped as Record<string, unknown>;
    if (typeof u.rawText === "string") markdown = u.rawText;
    else if (typeof u.data === "string") markdown = u.data;
  }
  if (!markdown.trim()) throw new FlyaiRemoteError("飞猪未返回攻略内容");
  const out: FlyaiGuideResult = { markdown: markdown.trim(), systemMessage: extractSystemMessage(unwrapped) };
  cacheSet(cacheKey, out);
  return out;
}
