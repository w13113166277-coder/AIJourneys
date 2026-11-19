import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { createCustomPoi } from "@/server/pois-repo";

export const dynamic = "force-dynamic";

const customPoiSchema = z.object({
  name: z.string().trim().min(1, "请填写地点名称").max(128),
  address: z.string().max(256).optional().nullable(),
  city: z.string().max(64).optional().nullable(),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
});

/** POST /api/pois/custom 用户自定义旅行地（需登录，source=custom，不进推荐流） */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  const parsed = customPoiSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path?.[0] ?? "";
    const message = parsed.error.issues[0]?.message ?? "参数不合法";
    return NextResponse.json({ error: message, code: "BAD_REQUEST", fields: { [field]: message } }, { status: 400 });
  }

  const { name, address, city, lat, lng } = parsed.data;
  if ((lat == null) !== (lng == null)) {
    return NextResponse.json(
      { error: "坐标不完整，请重新选点", code: "BAD_LOCATION" },
      { status: 400 },
    );
  }

  try {
    const poi = await createCustomPoi({ name, address, city, lat, lng });
    return NextResponse.json({ poi });
  } catch (e) {
    console.error("创建自定义旅行地失败:", e);
    return NextResponse.json({ error: "创建失败，请稍后重试" }, { status: 500 });
  }
}
