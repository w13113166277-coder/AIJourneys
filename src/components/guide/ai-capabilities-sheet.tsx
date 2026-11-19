'use client';

import { ChevronRight } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { cn } from '@/lib/utils';

export type CapabilityAction = 'plan-chat' | 'inspiration' | 'story-walk';

interface Capability {
  emoji: string;
  title: string;
  desc: string;
  /** 可直接从能力地图启动的入口 */
  action?: CapabilityAction;
  /** 上下文入口（需在具体页面中使用） */
  where?: string;
}

interface Group {
  key: string;
  title: string;
  items: Capability[];
}

const GROUPS: Group[] = [
  {
    key: 'pre',
    title: '🧭 行前 · 规划',
    items: [
      { emoji: '🤖', title: 'AI 旅行管家', desc: '像聊天一样说「想去杭州玩 2 天」，逐步收敛出可执行行程', action: 'plan-chat' },
      { emoji: '🧳', title: '收藏夹一键成行', desc: '勾选收藏点，按地理顺路串成多日行程，附美食住宿与费用', where: '我的 → 收藏' },
      { emoji: '🚶', title: '城市主题故事漫游', desc: '选城市 + 主题线，用真实游玩点串一条有故事的城市漫步', action: 'story-walk' },
      { emoji: '🖼️', title: '灵感图变主题攻略', desc: '上传一张心动美景图，解构氛围反推契合意境的玩法', action: 'inspiration' },
      { emoji: '🤔', title: '去哪玩决策助手', desc: '2-4 个候选对比，AI 给出推荐与逐项理由', where: '首页列表' },
    ],
  },
  {
    key: 'guide',
    title: '✨ 攻略 · 创作',
    items: [
      { emoji: '✍️', title: 'AI 一键生成攻略', desc: '单方案 / 三方案对比 / 大纲先行，流式逐字输出', where: '游玩点详情「AI 攻略」' },
      { emoji: '📷', title: '截图变行程', desc: '上传行程截图，视觉识别转成可编辑攻略表单', where: '游玩点详情「AI 攻略」' },
      { emoji: '💬', title: '对话式修改', desc: '自然语言让 AI 局部重写攻略', where: '攻略结果页' },
      { emoji: '🕘', title: '历史版本回退', desc: '每次修改自动快照，一键回退永不丢稿', where: '攻略详情' },
      { emoji: '🩺', title: 'AI 攻略体检', desc: '健康分 + 分级问题 + 改进建议，出发前避坑', where: '攻略详情' },
    ],
  },
  {
    key: 'trip',
    title: '📍 行中 · 助手',
    items: [
      { emoji: '📷', title: '拍照 AI 讲解 + 追问', desc: '拍实景识别文物建筑，史实/传说分开讲，可连续追问', where: '游玩点详情「讲解」' },
      { emoji: '🚨', title: '行程应急重排', desc: '误车 / 闭园 / 天气突变，一键重排剩余行程', where: '攻略详情' },
      { emoji: '🤖', title: '群聊 AI 助手 / 总结', desc: '基于旅行上下文答疑 + 一键归纳百条讨论', where: '旅行群聊' },
    ],
  },
  {
    key: 'post',
    title: '📜 行后 · 沉淀',
    items: [
      { emoji: '📜', title: '旅行回忆录', desc: '聚合真实数据生成图文怀旧长文', where: '已结束行程' },
      { emoji: '✨', title: 'AI 智能清单', desc: '按目的地 / 季节 / 天数生成专属物品清单', where: '群聊「工具箱」' },
    ],
  },
];

/** 全旅程 AI 能力地图：把散落在各处的 AI 玩法集中展示，可直接启动部分行前能力 */
export function AiCapabilitiesSheet(props: {
  open: boolean;
  onClose: () => void;
  onLaunch: (action: CapabilityAction) => void;
}) {
  return (
    <BottomSheet open={props.open} onClose={props.onClose} size="full">
      <div className="flex h-full flex-col">
        <p className="shrink-0 pb-2 text-[12px] leading-relaxed text-ink-soft">
          全旅程 AI 能力地图 · 发现 → 规划 → 同行 → 沉淀
        </p>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-clip overscroll-contain pb-4">
          {GROUPS.map((g) => (
            <section key={g.key}>
              <h3 className="mb-2 text-[14px] font-extrabold text-ink">{g.title}</h3>
              <div className="space-y-2">
                {g.items.map((it) => (
                  <div
                    key={it.title}
                    role={it.action ? 'button' : undefined}
                    tabIndex={it.action ? 0 : undefined}
                    onClick={it.action ? () => props.onLaunch(it.action!) : undefined}
                    onKeyDown={
                      it.action
                        ? (e) => {
                            if (e.key === 'Enter') props.onLaunch(it.action!);
                          }
                        : undefined
                    }
                    className={cn(
                      'flex items-start gap-3 rounded-2xl border border-ink/5 bg-white p-3',
                      it.action && 'cursor-pointer transition active:scale-[0.99]',
                    )}
                  >
                    <span className="text-xl leading-none">{it.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-[13px] font-bold text-ink">{it.title}</p>
                        {it.action ? (
                          <span className="shrink-0 rounded-full bg-mint/12 px-1.5 py-0.5 text-[9px] font-bold text-mint-deep">去体验</span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-ink/[0.05] px-1.5 py-0.5 text-[9px] font-bold text-ink-soft">{it.where}</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">{it.desc}</p>
                    </div>
                    {it.action && <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft/50" />}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </BottomSheet>
  );
}
