import { z } from "zod";
import { getPoiRow } from "@/server/pois-repo";
import { buildGuidePrompt, extractTitle } from "@/server/guides-service";
import {
  BailianConfigError,
  BailianRemoteError,
  isBailianConfigured,
  streamGuideMarkdown,
} from "@/server/bailian-service";
import { aiSearchGuide, FlyaiRemoteError, isFlyaiConfigured } from "@/server/flyai-service";
import { GUIDE_TAG_KEYS } from "@/lib/guide-tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  poi_id: z.number().int().positive(),
  travel_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD"),
  days: z.number().int().min(1, "至少 1 天").max(10, "最多 10 天"),
  budget: z.number().int().min(0).max(1_000_000).nullish(),
  tags: z.array(z.enum(GUIDE_TAG_KEYS as [string, ...string[]])).max(3, "最多选 3 个偏好").optional(),
  outline: z.string().trim().max(4000, "大纲过长").optional(),
});

const encoder = new TextEncoder();

function sseEvent(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * POST /api/guides/generate-stream 流式生成 AI 攻略（SSE，不落库，无需登录）
 * 事件：delta {text} 增量片段 / done {title,markdown,...} 完整结果 / error {error}
 * 飞猪优先（整段一次性 delta），失败回退百炼（流式 delta）。
 */
export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "参数不合法", fields: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const body = parsed.data;

  const poi = await getPoiRow(body.poi_id);
  if (!poi) {
    return Response.json({ error: "游玩点不存在" }, { status: 404 });
  }

  const opts = { travelDate: body.travel_date, days: body.days, budget: body.budget ?? null, tags: body.tags, outline: body.outline };
  const prompt = buildGuidePrompt(poi, opts);
  const fallbackTitle = `${poi.name}${body.days}日攻略`;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown): void => {
        if (closed) return;
        try {
          controller.enqueue(sseEvent(event, data));
        } catch {
          closed = true;
        }
      };
      const finish = (): void => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // 客户端已断开
        }
      };

      try {
        let markdown: string;
        const flyaiReady = await isFlyaiConfigured();
        const bailianReady = await isBailianConfigured();
        if (flyaiReady) {
          try {
            ({ markdown } = await aiSearchGuide(prompt));
            send("delta", { text: markdown });
          } catch (err) {
            console.error("[guides/generate-stream] 飞猪生成失败，回退百炼:", err instanceof Error ? err.message : String(err));
            if (!bailianReady) {
              throw new FlyaiRemoteError("飞猪攻略生成失败，请稍后重试", -32001);
            }
            markdown = await streamGuideMarkdown(
              prompt,
              (text) => send("delta", { text }),
              request.signal,
            );
          }
        } else if (bailianReady) {
          markdown = await streamGuideMarkdown(
            prompt,
            (text) => send("delta", { text }),
            request.signal,
          );
        } else {
          send("error", { error: "AI 攻略功能暂未开放，请稍后再来" });
          finish();
          return;
        }
        send("done", {
          title: extractTitle(markdown, fallbackTitle),
          markdown,
          poi_id: poi.id,
          travel_date: opts.travelDate,
          days: opts.days,
          budget: opts.budget,
        });
      } catch (err) {
        if (!request.signal.aborted) {
          if (err instanceof BailianRemoteError || err instanceof FlyaiRemoteError) {
            console.error("[guides/generate-stream] 远程错误:", err.message);
          } else if (!(err instanceof BailianConfigError)) {
            console.error("[guides/generate-stream]", err);
          }
          send("error", {
            error:
              err instanceof BailianConfigError
                ? "AI 攻略功能暂未开放"
                : "AI 攻略生成失败，请稍后重试",
          });
        }
      } finally {
        finish();
      }
    },
    cancel() {
      // 消费端取消（客户端断开）：request.signal 会同步中止上游百炼请求
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}