'use client';

import { useRef } from 'react';
import { BookOpen, CircleHelp, Compass, MessageCircle, NotebookPen, Rocket, Sparkles, Wrench } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { cn } from '@/lib/utils';

interface GuideSection {
  id: string;
  emoji: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  items: { icon: string; head: string; body: string }[];
}

const SECTIONS: GuideSection[] = [
  {
    id: 'start',
    emoji: '🚀',
    icon: Rocket,
    title: '快速开始',
    items: [
      {
        icon: '⚡',
        head: '一键体验（演示模式）',
        body: '登录页点击「一键体验」按钮，无需注册即可登录演示账号，自带示例攻略与进行中的旅行，可直接体验全部功能。',
      },
      {
        icon: '👤',
        head: '注册只需两步',
        body: '填写用户名和密码，勾选同意协议即完成注册并自动登录。昵称、头像、简介等资料可稍后在「我的」Tab 随时补充。',
      },
      {
        icon: '📍',
        head: '允许定位更精准',
        body: '首次使用建议允许浏览器获取位置，系统会自动定位并推荐你身边的游玩地；也可以直接搜索城市或地点切换位置。',
      },
    ],
  },
  {
    id: 'explore',
    emoji: '🧭',
    icon: Compass,
    title: '浏览与发起旅行',
    items: [
      {
        icon: '🗺️',
        head: '发现周边游玩地',
        body: '首页按分类（景点/美食/亲子等）浏览推荐游玩地，点击卡片或地图标记查看详情、相关旅行和攻略。',
      },
      {
        icon: '✏️',
        head: '自定义旅行地',
        body: '推荐列表首位「自定义旅行地」支持搜索选点、地图点选或手动输入，找不到的小众地点也能创建并发起约伴。',
      },
      {
        icon: '📣',
        head: '发起旅行',
        body: '在游玩地详情点「发起旅行」，日期/想说的话/预算都可用点选 chips 快速填写，集合点和集合时间必填。首次发起需绑定手机号。',
      },
      {
        icon: '🔗',
        head: '邀请同伴',
        body: '发起成功后可复制邀请链接或保存海报分享给朋友，对方打开链接即可直达该旅行并加入；弹窗还会自动生成本次旅行的 AI 攻略，可直接编辑后分享。',
      },
    ],
  },
  {
    id: 'chat',
    emoji: '💬',
    icon: MessageCircle,
    title: '加入与沟通',
    items: [
      {
        icon: '🙋',
        head: '参加旅行',
        body: '在游玩地详情或邀请链接中点击「参加」，尚未出发且未满员的行程均可加入；出发后报名截止，「行程」Tab 可管理我的全部行程。',
      },
      {
        icon: '👥',
        head: '旅行群聊',
        body: '每个旅行自带群聊，仅参与者可见。支持表情、链接、图文卡片分享，未读消息会在底部 Tab 显示角标。',
      },
      {
        icon: '🧾',
        head: 'AA 账单',
        body: '群聊或旅行详情的「工具箱」可记录费用：填金额、付款人、分摊人，自动结算每人应补/应退差额。',
      },
      {
        icon: '🎒',
        head: '物品清单与预算',
        body: '工具箱内置物品清单模板（证件/药品/电子设备等），全员共享勾选；还可记录实际花费与预算对比。',
      },
    ],
  },
  {
    id: 'guide',
    emoji: '📝',
    icon: NotebookPen,
    title: '攻略玩法',
    items: [
      {
        icon: '🤖',
        head: 'AI 一键生成攻略',
        body: '游玩地详情点「AI 攻略」，填日期、天数和预算，AI 自动生成包含每日行程、交通、住宿建议的完整攻略。',
      },
      {
        icon: '✍️',
        head: '自定义攻略',
        body: '切换到「自己写」，每日行程必填，交通住宿/注意事项/推荐理由均可点选 chips 快速填写（可补充文字），适合分享亲身经验。',
      },
      {
        icon: '⭐',
        head: '评分与等级',
        body: '旅行结束后，参与者可对发起人的攻略评价：好评 +10、差评 -10。积分累积提升用户等级，积分过低将被限制发起旅行。',
      },
      {
        icon: '🏘️',
        head: '攻略广场',
        body: '「攻略」Tab 浏览全站公开攻略，支持按评分/点赞/最新排序，可点赞、评论互动；发布攻略时可选择公开或私密。',
      },
    ],
  },
  {
    id: 'tools',
    emoji: '🧰',
    icon: Wrench,
    title: '常用功能',
    items: [
      {
        icon: '📅',
        head: '行程日历',
        body: '「行程」Tab 顶部切换日历视图，月历上直观看到每天的发起/参加行程，还有即将出发倒计时提醒。',
      },
      {
        icon: '🌐',
        head: '地图总览',
        body: '首页右下角「地图总览」在全屏地图上查看当前城市全部推荐点与自定义点，点击标记快速进入详情。',
      },
      {
        icon: '🔔',
        head: '通知中心',
        body: '「消息」Tab 的通知页签汇总：有人加入你的旅行、旅行解散、攻略被评价/评论、出发前一天提醒等。',
      },
      {
        icon: '💗',
        head: '收藏与分享',
        body: '游玩地详情点 ❤️ 收藏，在「我的」Tab 统一查看；攻略和旅行均可生成链接或图文卡片分享到微信与群聊。',
      },
    ],
  },
  {
    id: 'faq',
    emoji: '❓',
    icon: CircleHelp,
    title: '常见问题',
    items: [
      {
        icon: '🚪',
        head: '如何退出登录？',
        body: '「我的」Tab 底部有常驻的「退出登录」按钮；或点击首页右上角头像，菜单中选择退出。',
      },
      {
        icon: '🗑️',
        head: '如何解散或退出旅行？',
        body: '发起人退出即解散旅行（全员收到通知）；普通参与者可在「行程」Tab 或群聊成员抽屉中退出。',
      },
      {
        icon: '📵',
        head: '收不到提醒？',
        body: '出发提醒为站内通知，出发前一天自动发送，请在「消息」Tab 查看；不发送短信或推送。',
      },
      {
        icon: '🔒',
        head: '隐私与安全',
        body: '手机号仅用于旅行联系，公开展示前会脱敏；请勿在群聊中透露支付密码等敏感信息，线下集合注意人身财产安全。',
      },
    ],
  },
];

/** 使用指南：图文弹层，目录锚点跳转 + 分章节说明，未登录也可查看 */
export function HelpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const jumpTo = (id: string): void => {
    const container = scrollRef.current;
    const el = container?.querySelector<HTMLElement>(`#help-${id}`);
    if (!container || !el) return;
    container.scrollTo({ top: el.offsetTop - 12, behavior: 'smooth' });
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="使用指南" size="full">
      <div className="flex min-h-0 flex-1 flex-col">
        {/* 目录锚点 */}
        <div className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-3 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => jumpTo(s.id)}
              className="tap-highlight-none flex shrink-0 items-center gap-1 rounded-full bg-mint/10 px-3 py-1.5 text-xs font-bold text-mint-deep transition active:scale-95"
            >
              <span>{s.emoji}</span> {s.title}
            </button>
          ))}
        </div>

        {/* 章节内容 */}
        <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-8">
          <div className="rounded-3xl bg-gradient-to-br from-mint/15 via-sky/10 to-coral/10 px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-sm font-black text-ink">
              <Sparkles className="h-4 w-4 text-mint-deep" /> 欢迎来到 AI旅行
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
              发现身边好玩的去处，一键生成攻略，找到同路人一起出发。这份指南帮你快速上手全部功能。
            </p>
          </div>

          {SECTIONS.map((section) => (
            <section key={section.id} id={`help-${section.id}`} className="scroll-mt-2">
              <h3 className="mb-2 flex items-center gap-1.5 px-1 text-sm font-black text-ink">
                <section.icon className="h-4 w-4 text-mint-deep" />
                {section.title}
              </h3>
              <div className="space-y-2">
                {section.items.map((item) => (
                  <div
                    key={item.head}
                    className="flex gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-sm shadow-ink/[0.04]"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cream text-base',
                      )}
                    >
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-ink">{item.head}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{item.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}

          <p className="flex items-center justify-center gap-1 pt-2 text-center text-[11px] text-ink-soft/70">
            <BookOpen className="h-3 w-3" /> 祝你旅途愉快 · AI旅行团队
          </p>
        </div>
      </div>
    </BottomSheet>
  );
}
