/** 用户等级与禁发起规则（前后端共享） */

/** 每满 100 积分升 1 级（100=1 级、200=2 级…），负分按 0 级 */
export function userLevel(points: number): number {
  return Math.max(0, Math.floor(points / 100));
}

/** 禁发起时长（毫秒）：30 天 */
export const CREATE_TRIP_BAN_MS = 30 * 24 * 60 * 60 * 1000;

/** 攻略评价对应分值 */
export const REVIEW_SCORES = {
  good: 10,
  neutral: 0,
  bad: -10,
} as const;

export type ReviewRating = keyof typeof REVIEW_SCORES;

export const REVIEW_LABELS: Record<ReviewRating, string> = {
  good: "好评",
  neutral: "中评",
  bad: "差评",
};
