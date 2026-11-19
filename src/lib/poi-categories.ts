/**
 * 游玩点分类：用户端分类 tab 定义 + 飞猪原始分类 → tab 的映射
 * 客户端/服务端共用（无 node 依赖）
 */

export interface PoiTab {
  key: string;
  /** search_poi 的英文 category 参数；null 表示「全部」（拉取不带分类的热门榜） */
  english: string | null;
  emoji: string;
  /** 头像/标记渐变色（与品牌清新色系一致） */
  gradient: string;
  /** 地图 pin 实心色 */
  color: string;
}

export const POI_TABS: PoiTab[] = [
  { key: "全部", english: null, emoji: "✨", gradient: "from-emerald-400 to-teal-500", color: "#10B981" },
  { key: "自然风光", english: "nature", emoji: "🏞️", gradient: "from-emerald-400 to-green-500", color: "#22C55E" },
  { key: "人文古迹", english: "historic site", emoji: "🏛️", gradient: "from-amber-400 to-orange-500", color: "#F59E0B" },
  { key: "主题乐园", english: "theme park", emoji: "🎡", gradient: "from-rose-400 to-pink-500", color: "#FB7185" },
  { key: "海边", english: "beach", emoji: "🌊", gradient: "from-sky-400 to-blue-500", color: "#38BDF8" },
  { key: "温泉", english: "hot spring", emoji: "♨️", gradient: "from-orange-400 to-amber-500", color: "#F97316" },
];

export const DEFAULT_TAB = "全部";

/** 用户自定义旅行地（pois.source=custom，不进飞猪推荐流）的展示标签 */
export const CUSTOM_TAB_KEY = 'custom';
export const CUSTOM_TAB_LABEL = '自定义地点';

export function getTab(key: string): PoiTab {
  return POI_TABS.find((t) => t.key === key) ?? POI_TABS[0];
}

/** 列表/详情分类标签：自定义地点显示独立标签 */
export function tabLabel(key: string): string {
  return key === CUSTOM_TAB_KEY ? CUSTOM_TAB_LABEL : key;
}

export function isValidTab(key: string): boolean {
  return POI_TABS.some((t) => t.key === key);
}

/** 飞猪原始分类（历史古迹/山湖田园/公园乐园/城市观光…）→ 用户端 tab（已收敛到主要分类） */
export function mapCategoryToTab(category: string | null | undefined): string {
  const c = category ?? "";
  if (/温泉/.test(c)) return "温泉";
  if (/海滨|海|沙滩|海岛|岛/.test(c)) return "海边";
  if (/乐园|游乐|欢乐谷|方特|迪士尼|环球/.test(c)) return "主题乐园";
  if (/博物馆|展览|纪念|古迹|历史|古镇|古城|寺|庙|陵|遗址|文化|塔|园林|故居|城墙/.test(c)) return "人文古迹";
  // 山湖田园、露营、峡谷森林草原瀑布等自然类 → 归入自然风光
  return "自然风光";
}

/** 价格展示文案：有价格给 ¥xx 起；免费给「免费」；缺失给「看实时价」 */
export function priceLabel(poi: { price: number | null; price_text?: string | null; free?: boolean | null }): string {
  if (poi.price != null && poi.price > 0) return `¥${poi.price}起`;
  if (poi.price_text) {
    const t = poi.price_text.replace(/^¥|￥/g, "");
    if (t && Number.isFinite(Number(t))) return `¥${t}起`;
  }
  if (poi.free === true) return "免费";
  return "看实时价";
}
