/**
 * 群聊「图文分享卡片」消息：旅行/攻略以结构化 JSON 存进 chat_messages.content，
 * 渲染端识别后展示为带缩略图+标题+简介的超链接卡片（点击查看详情），
 * 普通文本消息不受影响；卡片内容字段做长度截断，保证 ≤500 字的服务端限制。
 */

export interface ChatCardPayload {
  __card__: 'travel-share';
  kind: 'trip' | 'guide';
  title: string;
  /** 图文简介（一句话摘要） */
  desc: string;
  /** 缩略图 URL（可空，前端用渐变占位） */
  image: string | null;
  /** 站内落地链接（?poi=&trip= 或 ?guide=） */
  url: string;
  poi_id?: number;
  trip_id?: number;
  guide_id?: number;
}

const TITLE_MAX = 40;
const DESC_MAX = 64;

const cut = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** 旅行卡片（发送到某个群聊） */
export function buildTripCardMessage(input: {
  poiId: number;
  tripId: number;
  poiName: string;
  departDate: string;
  maxPeople: number;
  participantCount: number;
  gatherPlace?: string | null;
  gatherAt?: string | null;
  creatorName?: string | null;
  image?: string | null;
}): string {
  const date = input.departDate.replace(/^\d{4}-/, '').replace('-', '/');
  const gatherTime = input.gatherAt ? new Date(input.gatherAt) : null;
  const hhmm =
    gatherTime && !Number.isNaN(gatherTime.getTime())
      ? ` ${String(gatherTime.getHours()).padStart(2, '0')}:${String(gatherTime.getMinutes()).padStart(2, '0')}`
      : '';
  const descParts = [
    `📅 ${date} 出发`,
    `👥 ${input.participantCount}/${input.maxPeople} 人`,
    input.gatherPlace ? `📍 集合 ${input.gatherPlace}${hhmm}` : null,
    input.creatorName ? `发起人 ${input.creatorName}` : null,
  ].filter(Boolean) as string[];
  const payload: ChatCardPayload = {
    __card__: 'travel-share',
    kind: 'trip',
    title: cut(`${input.poiName} · 约伴同行`, TITLE_MAX),
    desc: cut(descParts.join(' · '), DESC_MAX),
    image: input.image ?? null,
    url: `?poi=${input.poiId}&trip=${input.tripId}`,
    poi_id: input.poiId,
    trip_id: input.tripId,
  };
  return JSON.stringify(payload);
}

/** 攻略分享（发送到某个群聊）：图文卡片（与旅行分享同款），标题=「攻略：{地点名}」，简介=攻略标题+天数预算，点击打开攻略详情 */
export function buildGuideCardMessage(input: {
  guideId: number;
  title: string;
  poiName?: string | null;
  source: 'ai' | 'custom' | string;
  score?: number | null;
  likeCount?: number | null;
  days?: number | null;
  budget?: number | null;
  excerpt?: string | null;
  image?: string | null;
}): string {
  const place = input.poiName?.trim() || '自定义攻略';
  const metaParts = [
    input.days != null && input.days > 0 ? `${input.days} 天` : null,
    input.budget != null && input.budget > 0 ? `预算 ¥${input.budget}` : null,
  ].filter(Boolean) as string[];
  const descParts = [input.title, ...metaParts];
  const payload: ChatCardPayload = {
    __card__: 'travel-share',
    kind: 'guide',
    title: cut(`攻略：${place}`, TITLE_MAX),
    desc: cut(descParts.join(' · '), DESC_MAX),
    image: input.image ?? null,
    url: `?guide=${input.guideId}`,
    guide_id: input.guideId,
  };
  return JSON.stringify(payload);
}

/** 尝试把消息内容解析为分享卡片；非卡片消息返回 null */
export function parseChatCard(content: string): ChatCardPayload | null {
  if (!content.startsWith('{') || !content.includes('travel-share')) return null;
  try {
    const raw = JSON.parse(content) as Partial<ChatCardPayload>;
    if (raw.__card__ !== 'travel-share') return null;
    if (raw.kind !== 'trip' && raw.kind !== 'guide') return null;
    if (typeof raw.title !== 'string' || typeof raw.url !== 'string') return null;
    return {
      __card__: 'travel-share',
      kind: raw.kind,
      title: raw.title,
      desc: typeof raw.desc === 'string' ? raw.desc : '',
      image: typeof raw.image === 'string' ? raw.image : null,
      url: raw.url,
      poi_id: typeof raw.poi_id === 'number' ? raw.poi_id : undefined,
      trip_id: typeof raw.trip_id === 'number' ? raw.trip_id : undefined,
      guide_id: typeof raw.guide_id === 'number' ? raw.guide_id : undefined,
    };
  } catch {
    return null;
  }
}
