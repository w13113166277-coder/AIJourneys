import "server-only";
import { getSetting } from "@/server/settings-repo";

/**
 * 阿里云百炼（DashScope）服务端代理 —— OpenAI 兼容端点。
 * API Key 只存服务端（app_settings.bailian_api_key），绝不下发浏览器。
 * 配置百炼后 AI 攻略生成优先走通义千问；未配置时回退飞猪 MCP 通道。
 */

const BASE_URL = (
  process.env.BAILIAN_BASE_URL ?? "https://dashscope.aliyuncs.com/compatible-mode/v1"
).replace(/\/$/, "");
const DEFAULT_MODEL = "qwen-plus";

/** 百炼 Key：优先后台 app_settings（bailian_api_key），环境变量仅作过渡兜底 */
export async function getBailianApiKey(): Promise<string | null> {
  const fromDb = (await getSetting("bailian_api_key"))?.trim();
  if (fromDb) return fromDb;
  return process.env.DASHSCOPE_API_KEY?.trim() || process.env.BAILIAN_API_KEY?.trim() || null;
}

/** 攻略生成模型：后台配置 → 环境变量 → 默认 qwen-plus */
export async function getBailianModel(): Promise<string> {
  const fromDb = (await getSetting("bailian_model"))?.trim();
  return fromDb || process.env.BAILIAN_MODEL?.trim() || DEFAULT_MODEL;
}

export async function isBailianConfigured(): Promise<boolean> {
  return Boolean(await getBailianApiKey());
}

export class BailianConfigError extends Error {
  code = "BAILIAN_NOT_CONFIGURED";
  constructor(message = "尚未配置阿里云百炼 API Key") {
    super(message);
    this.name = "BailianConfigError";
  }
}

export class BailianRemoteError extends Error {
  code = "BAILIAN_REMOTE_ERROR";
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "BailianRemoteError";
  }
}

export type ChatContentPart =
  | { type: "image_url"; image_url: { url: string } }
  | { type: "text"; text: string };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
}

interface ChatCompletion {
  model?: string;
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string; code?: string };
}

/** HTTP 状态 → 可读提示；原始错误体只留服务端日志（可能含敏感片段） */
function statusHint(status: number): string {
  if (status === 401) return "API Key 无效或未开通百炼服务";
  if (status === 403) return "无该模型权限，请在百炼控制台检查模型开通状态";
  if (status === 429) return "请求被限流，请稍后重试";
  if (status === 400) return "请求参数或模型名不正确";
  return `百炼服务暂时不可用（HTTP ${status}）`;
}

async function chatCompletion(opts: {
  messages: ChatMessage[];
  maxTokens?: number;
  timeoutMs?: number;
  /** 覆盖默认文本模型（多模态识别用 qwen-vl） */
  model?: string;
}): Promise<{ content: string; model: string }> {
  const apiKey = await getBailianApiKey();
  if (!apiKey) throw new BailianConfigError();
  const model = opts.model ?? (await getBailianModel());

  const body: Record<string, unknown> = { model, messages: opts.messages };
  if (opts.maxTokens != null) body.max_tokens = opts.maxTokens;

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
    });
  } catch (e) {
    console.error("[bailian] 请求异常:", e);
    throw new BailianRemoteError("百炼服务连接失败或超时，请稍后重试");
  }

  const raw = await res.text();
  if (!res.ok) {
    console.error(`[bailian] HTTP ${res.status} model=${model}:`, raw.slice(0, 300));
    throw new BailianRemoteError(statusHint(res.status), res.status);
  }

  let parsed: ChatCompletion;
  try {
    parsed = JSON.parse(raw) as ChatCompletion;
  } catch {
    throw new BailianRemoteError("百炼返回无法解析");
  }
  if (parsed.error) {
    console.error("[bailian] api error:", parsed.error);
    throw new BailianRemoteError("百炼返回错误，请稍后重试");
  }
  const content = parsed.choices?.[0]?.message?.content?.trim();
  if (!content) throw new BailianRemoteError("百炼未返回内容");
  return { content, model: parsed.model ?? model };
}

const GUIDE_SYSTEM_PROMPT = [
  "你是一位经验丰富的中文旅行规划师，熟悉各地景点、美食、交通与住宿。",
  "请根据用户的目的地与出行参数，用简体中文 Markdown 输出结构清晰的旅行攻略：",
  "以一级标题（# 攻略标题）开头，包含每日行程（上午/下午/晚上）、美食推荐、住宿区域建议、费用预估与实用小贴士等章节。",
  "内容要具体可执行、简洁明了、重点突出，避免冗余空话与套话；时间安排与预算估计合理；不要编造不存在的景点或店铺，不要输出与攻略无关的解释文字。",
].join("");

/** 生成攻略 Markdown（百炼通义千问运行时链路） */
export async function generateGuideMarkdown(prompt: string): Promise<string> {
  const q = prompt.trim();
  if (!q) throw new BailianRemoteError("提示词不能为空");
  const { content } = await chatCompletion({
    messages: [
      { role: "system", content: GUIDE_SYSTEM_PROMPT },
      { role: "user", content: q },
    ],
  });
  return content;
}

/** 通用对话补全（群聊 AI 助手等场景），返回完整回复文本 */
export async function chatText(opts: {
  messages: ChatMessage[];
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const { content } = await chatCompletion(opts);
  return content;
}

const VL_MODEL = process.env.BAILIAN_VL_MODEL?.trim() || "qwen3-vl-plus";

/** 多模态识别（qwen-vl）：图片 dataUrl + 文本指令 → 模型回复文本 */
export async function visionText(opts: {
  imageDataUrl: string;
  prompt: string;
  system?: string;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const messages: ChatMessage[] = [];
  if (opts.system) messages.push({ role: "system", content: opts.system });
  messages.push({
    role: "user",
    content: [
      { type: "image_url", image_url: { url: opts.imageDataUrl } },
      { type: "text", text: opts.prompt },
    ],
  });
  const { content } = await chatCompletion({
    messages,
    model: VL_MODEL,
    maxTokens: opts.maxTokens,
    timeoutMs: opts.timeoutMs ?? 90_000,
  });
  return content;
}

interface StreamChunk {
  choices?: Array<{ delta?: { content?: string } }>;
  error?: { message?: string; code?: string };
}

/**
 * 流式生成攻略 Markdown（SSE）：每收到一个增量片段回调 onDelta，返回累计全文。
 * signal 用于客户端断开时中止上游生成，避免继续消耗 tokens。
 */
export async function streamGuideMarkdown(
  prompt: string,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const q = prompt.trim();
  if (!q) throw new BailianRemoteError("提示词不能为空");
  const apiKey = await getBailianApiKey();
  if (!apiKey) throw new BailianConfigError();
  const model = await getBailianModel();

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: GUIDE_SYSTEM_PROMPT },
          { role: "user", content: q },
        ],
        stream: true,
      }),
      cache: "no-store",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(120_000)])
        : AbortSignal.timeout(120_000),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    console.error("[bailian] 流式请求异常:", e);
    throw new BailianRemoteError("百炼服务连接失败或超时，请稍后重试");
  }

  if (!res.ok || !res.body) {
    const raw = await res.text().catch(() => "");
    console.error(`[bailian] stream HTTP ${res.status} model=${model}:`, raw.slice(0, 300));
    throw new BailianRemoteError(statusHint(res.status), res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        let parsed: StreamChunk;
        try {
          parsed = JSON.parse(payload) as StreamChunk;
        } catch {
          continue;
        }
        if (parsed.error) {
          console.error("[bailian] stream api error:", parsed.error);
          throw new BailianRemoteError("百炼返回错误，请稍后重试");
        }
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          full += delta;
          onDelta(delta);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
  const text = full.trim();
  if (!text) throw new BailianRemoteError("百炼未返回内容");
  return text;
}

export interface BailianTestResult {
  ok: boolean;
  detail: string;
  model?: string;
  latency_ms?: number;
}

/** 管理后台连通性测试：发一条最小对话请求验证 Key 与模型可用性 */
export async function testBailianConnectivity(): Promise<BailianTestResult> {
  if (!(await isBailianConfigured())) {
    return { ok: false, detail: "尚未配置百炼 API Key" };
  }
  const model = await getBailianModel();
  const startedAt = Date.now();
  try {
    const { content, model: usedModel } = await chatCompletion({
      messages: [{ role: "user", content: "连通性测试，请回复：OK" }],
      maxTokens: 8,
      timeoutMs: 30_000,
    });
    const latency = Date.now() - startedAt;
    return {
      ok: true,
      detail: `百炼通道正常（模型 ${usedModel}，响应「${content.slice(0, 20)}」，耗时 ${latency}ms）`,
      model: usedModel,
      latency_ms: latency,
    };
  } catch (e) {
    const detail =
      e instanceof BailianRemoteError || e instanceof BailianConfigError
        ? e.message
        : "测试失败，请查看服务端日志";
    return { ok: false, detail, model };
  }
}