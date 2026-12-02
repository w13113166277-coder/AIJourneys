/**
 * 演示模式：演示账号 + 模拟用户 + 丰富演示数据种子
 * 「一键体验」无需注册直接登录为「演示用户」，预置大量公开攻略 / 约伴旅行 / 群聊 / 收藏 / 点赞 / 评论 / 评价，
 * 让社区、约伴广场、群聊在首次进入时即有丰富内容；管理后台可一键重置（清空全部用户数据后重新种子）。
 */
import { getSupabaseClient } from '../storage/database/supabase-client';
import { upsertDevUser, randomAvatarDataUri } from './users-repo';
import type { SessionUser } from './auth';
import { chinaDateAfter } from '../lib/date';
import { REVIEW_SCORES } from '../lib/level';

/** 演示账号固定 openid（dev-login 体系前缀 + 演示标识） */
export const DEMO_OPENID = 'dev:demo:main';
const DEMO_DEV_KEY = 'demo:main';
export const DEMO_NICKNAME = '演示用户';

/** 判断某 openid 是否为演示账号（用于 /api/auth/me 输出 is_demo 标注） */
export function isDemoOpenid(openid: string | null | undefined): boolean {
  return openid === DEMO_OPENID;
}

/** 获取或创建演示账号 */
export async function ensureDemoUser(): Promise<SessionUser> {
  return upsertDevUser({ devKey: DEMO_DEV_KEY, nickname: DEMO_NICKNAME, avatarUrl: null, phone: null });
}

/** 模拟用户定义（dev-login 体系，openid = dev:<key>；共 9 个 + 演示账号 = 10 个演示用户） */
interface SimUserDef {
  key: string;
  nickname: string;
  bio: string;
  gender: 'male' | 'female' | 'secret';
  region: string;
  focus: string;
  departIn: number;
  days: number;
  budget: number;
}

const SIM_USERS: SimUserDef[] = [
  { key: 'demo:sim:chen', nickname: '陈晨', bio: '周末出逃计划执行者，最爱山野与古城', gender: 'female', region: '浙江 杭州', focus: '山野漫步', departIn: 3, days: 1, budget: 200 },
  { key: 'demo:sim:wang', nickname: '王远', bio: '徒步登山爱好者，武功山走过三遍', gender: 'male', region: '江西 萍乡', focus: '徒步登山', departIn: 5, days: 2, budget: 400 },
  { key: 'demo:sim:liu', nickname: '刘影', bio: '风光摄影，日出日落收集者', gender: 'male', region: '广东 惠州', focus: '风光摄影', departIn: 9, days: 1, budget: 300 },
  { key: 'demo:sim:zhao', nickname: '赵小满', bio: '为了一口地道小吃可以专门跑一座城', gender: 'female', region: '广东 东莞', focus: '美食探店', departIn: 12, days: 2, budget: 500 },
  { key: 'demo:sim:sun', nickname: '孙行者', bio: '一个人背包走了 20 个省，想找个伴', gender: 'male', region: '北京', focus: '背包漫游', departIn: 16, days: 3, budget: 800 },
  { key: 'demo:sim:zhou', nickname: '周舟', bio: 'Citywalk 重度用户，博物馆常客', gender: 'secret', region: '上海', focus: '城市漫步', departIn: 20, days: 1, budget: 150 },
  { key: 'demo:sim:lin', nickname: '林晚', bio: '带娃出行达人，行程一定留午休', gender: 'female', region: '福建 厦门', focus: '亲子遛娃', departIn: 4, days: 2, budget: 600 },
  { key: 'demo:sim:gu', nickname: '顾青山', bio: '骑行环湖爱好者，喜欢慢节奏', gender: 'male', region: '江苏 苏州', focus: '环湖骑行', departIn: 8, days: 1, budget: 250 },
  { key: 'demo:sim:han', nickname: '韩雪', bio: '温泉酒店收集控，周末泡汤爱好者', gender: 'female', region: '重庆', focus: '温泉度假', departIn: 15, days: 2, budget: 700 },
];

interface PoiSeed {
  id: number;
  name: string;
  city: string;
  lat: number | null;
  lng: number | null;
}

/** 挑选演示数据挂载的游玩点：优先有坐标的非 custom POI */
async function pickSeedPois(limit = 40): Promise<PoiSeed[]> {
  const client = getSupabaseClient();
  const { data } = await client
    .from('pois')
    .select('id, name, city, lat, lng')
    .not('lat', 'is', null)
    .neq('source', 'custom')
    .order('id', { ascending: true })
    .limit(80);
  const rows = (data ?? []) as PoiSeed[];
  return rows.slice(0, Math.max(limit, 10));
}

/** 生成攻略 markdown 内容（确定性模板） */
function makeGuideContent(poi: PoiSeed, days: number, focus: string): string {
  const plan =
    days <= 1
      ? '- 09:00 抵达景区，先逛核心景点（人少好拍照）\n- 12:00 周边午餐，尝本地特色\n- 14:00 深度游览，走小众路线\n- 17:00 收尾，看日落返程'
      : '- 第一天：抵达后办入住，轻装出发游主线\n- 第二天：早起看晨景，深度体验，午后返程';
  return `# ${poi.name}${days}日游 · ${focus}\n\n## 行程安排\n${plan}\n\n## 交通建议\n- 公共交通优先，旺季停车紧张\n\n## 住宿建议\n- 景区步行 10 分钟圈内的连锁酒店或特色民宿\n\n## 注意事项\n- 穿舒适运动鞋，带好充电宝与饮用水\n\n## 推荐理由\n- ${poi.name}是${poi.city}适合${focus}的宝藏目的地`;
}

/**
 * 真实感精选数据（10 攻略 + 8 旅行）
 *
 * 与下方「批量模板数据」互补：这里用真实景点 + 针对性的行程内容，
 * 并刻意包含 1 个已满员旅行、1 个已过期旅行（验证列表过滤），
 * 以及 3 个已结束旅行（带 AA 账单、物品清单、评价、群聊与 AI 消息，供「旅行回忆」生成）。
 *
 * 幂等策略：攻略按 (user_id, title)、旅行按 (creator_id, title) 判断是否已存在；
 * 群聊按 (trip_id, user_id, content)、评价按 (guide_id, trip_id, reviewer_id)、
 * 清单按 (trip_id, name)、收藏按 (user_id, poi_id) 去重；
 * 未来行程若已过期则顺延到新的相对日期，保证演示数据长期可用且不重复插入。
 */
interface ShowcaseGuideDef {
  /** 作者模拟用户 key（SIM_USERS.key，如 demo:sim:chen） */
  simKey: string;
  poiName: string;
  title: string;
  days: number;
  budget: number;
  /** 相对今天的天数（用于 travel_date） */
  travelIn: number;
  source: 'ai' | 'custom';
  content: string;
  /** 是否公开（默认 true；私密攻略仅作者可见，用于演示混合状态） */
  isPublic?: boolean;
}

interface ShowcaseChatLine {
  /** 发送者 key；'demo'=演示账号，'ai'=AI 旅行助手（is_ai 消息） */
  simKey: string;
  content: string;
}

interface ShowcaseExpenseDef {
  title: string;
  amount: number;
  payerSimKey: string;
  /** all=全员均摊；custom=按 memberSimKeys 均摊 */
  splitType: 'all' | 'custom';
  memberSimKeys?: string[];
}

interface ShowcaseChecklistDef {
  name: string;
  category: string;
  checked?: boolean;
}

interface ShowcaseReviewDef {
  reviewerSimKey: string;
  rating: 'good' | 'neutral' | 'bad';
}

interface ShowcaseTripDef {
  title: string;
  creatorSimKey: string;
  poiName: string;
  /** 相对今天的天数：正数=未来，负数=已过期/已结束 */
  departIn: number;
  maxPeople: number;
  note: string;
  gatherPlace: string;
  budget: number;
  /** 参与者（含发起人）；'demo' 表示演示账号本人 */
  memberSimKeys: string[];
  /** 群聊：按内容幂等补齐，可安全用于已有行程 */
  chat: ShowcaseChatLine[];
  /** 关联的精选攻略标题（用于「行程结束后评价攻略」与回忆录） */
  linkedGuideTitle?: string;
  /** 实际花费（元） */
  actualCost?: number;
  /** AA 账单（仅已结束行程） */
  expenses?: ShowcaseExpenseDef[];
  /** 共享物品清单 */
  checklist?: ShowcaseChecklistDef[];
  /** 参与者对关联攻略的评价（仅已结束行程；好评+10/差评-10） */
  reviews?: ShowcaseReviewDef[];
}

const SHOWCASE_GUIDES: ShowcaseGuideDef[] = [
  {
    simKey: 'demo:sim:chen',
    poiName: '西湖风景名胜区',
    title: '西湖一日慢走：断桥—白堤—苏堤',
    days: 1,
    budget: 180,
    travelIn: 6,
    source: 'custom',
    content: `# 西湖一日慢走：断桥—白堤—苏堤

## 行程安排
- 08:30 断桥残雪集合，沿白堤走到平湖秋月（约 1.5km，边走边拍）
- 10:30 孤山看西泠印社与浙江省博物馆，室内避晒
- 12:00 楼外楼或附近面馆午餐，人均 50-80 元
- 14:00 苏堤慢走，重点停花港观鱼与雷峰塔机位
- 17:30 长桥公园看日落，结束

## 交通建议
- 地铁 1 号线龙翔桥站下车步行 10 分钟到断桥；环湖以步行为主，累了租共享单车

## 住宿建议
- 住湖滨银泰或南山路一带，晚上还能再逛一圈

## 注意事项
- 周末断桥人流量大，尽量 9 点前到；夏季带防晒和驱蚊
- 苏堤全程约 2.8km，穿软底鞋

## 推荐理由
- 一天走完西湖最经典的湖岸线，强度低、出片率高，适合第一次来杭州`,
  },
  {
    simKey: 'demo:sim:wang',
    poiName: '灵隐寺',
    title: '灵隐寺半日徒步：飞来峰到北高峰',
    days: 1,
    budget: 120,
    travelIn: 3,
    source: 'ai',
    content: `# 灵隐寺半日徒步：飞来峰—灵隐寺—北高峰

## 行程安排
- 07:30 灵隐寺东门集合，先游飞来峰造像（人少光线好）
- 09:00 进灵隐寺上香，看大雄宝殿与药师殿
- 10:30 从寺后上山，登北高峰（约 1 小时，石阶为主）
- 12:00 山顶财神庙俯瞰西湖，原路下山或坐索道

## 交通建议
- 公交 7 路 / 324M 到灵隐站；自驾停车位紧张，建议早到

## 住宿建议
- 半日行程无需住宿，可住西湖景区北线民宿

## 注意事项
- 需购飞来峰景区票 + 灵隐寺香花券；着装得体，不要穿短裤背心
- 北高峰台阶较陡，登山杖和防滑鞋很重要

## 推荐理由
- 半日兼顾人文古迹与登高，强度适中，适合体力一般的朋友`,
  },
  {
    simKey: 'demo:sim:liu',
    poiName: '洱海',
    title: '洱海环湖拍照路线：三个日出机位',
    days: 2,
    budget: 600,
    travelIn: 9,
    source: 'ai',
    content: `# 洱海环湖拍照路线：三个日出机位

## 行程安排
- 第一天：下午到大理古城，租车或包车；傍晚去才村码头踩点日落
- 第二天：06:30 龙龛码头日出 → 09:00 喜洲古镇吃破酥粑粑、拍稻田 → 12:00 双廊午餐 → 15:00 挖色镇小普陀 → 18:00 海东看日落返程

## 交通建议
- 环湖约 120km，建议租车/包车；电动车只适合短途，注意续航

## 住宿建议
- 第一晚住古城南门附近，第二晚可住双廊海景房

## 注意事项
- 高原紫外线强，防晒霜、墨镜、帽子必备；洱海边风大，带一件外套
- 日出机位人多，提前 20 分钟到

## 推荐理由
- 一次走完洱海最出片的东岸线，节奏松，适合摄影和情侣出行`,
  },
  {
    simKey: 'demo:sim:zhao',
    poiName: '鼓浪屿',
    title: '鼓浪屿半日小吃地图（避开人潮版）',
    days: 1,
    budget: 150,
    travelIn: 5,
    source: 'custom',
    content: `# 鼓浪屿半日小吃地图（避开人潮版）

## 行程安排
- 08:30 邮轮中心厦鼓码头坐船到三丘田码头（提前 1 天买票）
- 09:00 龙头路避峰吃：沙茶面、海蛎煎、土笋冻，少量多样
- 10:30 菽庄花园 + 钢琴博物馆，海边栈道拍照
- 12:00 内厝澳路找一家老别墅咖啡歇脚
- 14:00 日光岩登高看全岛，15:30 返程

## 交通建议
- 船票需实名预约，普通船 35 元往返；岛上禁机动车，全程步行

## 住宿建议
- 半日游建议住厦门本岛中山路，往返方便

## 注意事项
- 岛上物价偏高，小吃按份点；周末船票紧张，务必提前订
- 日光岩台阶多，穿运动鞋

## 推荐理由
- 用半天吃遍鼓浪屿经典小吃，还能顺便看海和拍老别墅`,
  },
  {
    simKey: 'demo:sim:sun',
    poiName: '拙政园',
    title: '苏州两日：拙政园与平江路的慢行路线',
    days: 2,
    budget: 700,
    travelIn: 12,
    source: 'ai',
    content: `# 苏州两日：拙政园与平江路的慢行路线

## 行程安排
- 第一天：09:00 拙政园（提前预约，逛 2 小时）→ 12:00 附近苏帮菜 → 14:00 苏州博物馆 → 17:00 平江路喝茶听评弹
- 第二天：09:00 留园 → 11:00 山塘街坐摇橹船 → 14:00 诚品书店或金鸡湖收尾

## 交通建议
- 高铁到苏州站，地铁 4 号线北寺塔站步行到拙政园；老城区建议步行 + 打车

## 住宿建议
- 住平江路或观前街附近，晚上逛老街方便

## 注意事项
- 拙政园、苏州博物馆都要提前在公众号预约，周一博物馆闭馆
- 园林里石板路多，雨天注意防滑

## 推荐理由
- 两天把园林、博物馆和老街串起来，节奏慢，适合周末短途`,
  },
  {
    simKey: 'demo:sim:zhou',
    poiName: '故宫博物院',
    title: '故宫三小时精华路线（含预约与避峰）',
    days: 1,
    budget: 60,
    travelIn: 8,
    source: 'ai',
    content: `# 故宫三小时精华路线（含预约与避峰）

## 行程安排
- 08:30 午门安检进场（提前 7 天在「故宫博物院」公众号抢票）
- 09:00 中轴线：太和殿—中和殿—保和殿，先看三大殿
- 10:30 东六宫看珍宝馆与钟表馆（另购票）
- 11:30 御花园休息，从神武门出，登景山看全景

## 交通建议
- 地铁 1 号线天安门东站 B 口出，步行到午门；散场从神武门出，别走回头路

## 住宿建议
- 住王府井或前门，步行可达故宫周边

## 注意事项
- 周一闭馆；带身份证原件，安检不能带自拍杆和打火机
- 三大殿只可远观，珍宝馆值得单独买票

## 推荐理由
- 三小时抓住故宫最核心的建筑与馆藏，路线不绕，适合第一次来北京`,
  },
  {
    simKey: 'demo:sim:han',
    poiName: '西安城墙',
    title: '西安城墙骑行：永宁门到含光门',
    days: 1,
    budget: 150,
    travelIn: 6,
    source: 'ai',
    isPublic: true,
    content: `# 西安城墙骑行：永宁门到含光门

## 行程安排
- 16:00 永宁门（南门）登城，租自行车（单人 45 元/3 小时）
- 16:30 顺时针骑行：朱雀门—含光门—西门，城墙上看城内老街
- 18:00 含光门遗址博物馆（凭城墙票免费）看唐代城墙断面
- 19:00 下城到洒金桥吃晚饭，回民街人少时再逛

## 交通建议
- 地铁 2 号线永宁门站 D 口出，步行 5 分钟到南门登城口

## 住宿建议
- 住钟楼或南门附近，晚上城墙亮灯后步行回酒店

## 注意事项
- 城墙上风大，傍晚降温快，带一件外套
- 自行车只能在城墙租还，押金 200 元，记得带身份证

## 推荐理由
- 骑一圈 13.7 公里刚好日落，比走路省力，也能看到城墙内外的老城肌理`,
  },
  {
    simKey: 'demo:sim:liu',
    poiName: '栈桥',
    title: '青岛两日：栈桥日出与八大关秋色',
    days: 2,
    budget: 800,
    travelIn: 10,
    source: 'custom',
    content: `# 青岛两日：栈桥日出与八大关秋色

## 行程安排
- 第一天：05:40 栈桥等日出（回澜阁东侧礁石机位）→ 08:00 中山路吃甜沫油条 → 10:00 青岛啤酒博物馆 → 15:00 信号山看红瓦 → 18:00 台东夜市
- 第二天：08:30 八大关（花石楼、公主楼）→ 11:00 第二海水浴场 → 14:00 小麦岛看海 → 17:00 返程

## 交通建议
- 老城区坡多，地铁 + 步行最稳；八大关内适合慢慢走

## 住宿建议
- 住栈桥或中山路附近，第一天看日出不用赶路

## 注意事项
- 海边日出风大，带防风外套；礁石湿滑别穿皮鞋
- 啤酒博物馆需提前在公众号预约，周一闭馆

## 推荐理由
- 两天把青岛的日出、老城红瓦和海边秋色串起来，节奏不快，拍照机位密度高`,
  },
  {
    simKey: 'demo:sim:lin',
    poiName: '丽江古城',
    title: '丽江三日慢游：古城与束河',
    days: 3,
    budget: 1500,
    travelIn: 18,
    source: 'ai',
    isPublic: false,
    content: `# 丽江三日慢游：古城与束河

## 行程安排
- 第一天：抵达丽江，住古城南门附近，下午逛四方街与木府（17:00 后光线好）
- 第二天：上午黑龙潭看玉龙雪山倒影，下午束河古镇喝茶，晚上听纳西古乐
- 第三天：白沙古镇看壁画，午后返程

## 交通建议
- 丽江站到古城打车约 20 分钟；古城内只能步行

## 住宿建议
- 选古城边缘的客栈，既安静又不用拖箱子走石板路

## 注意事项
- 海拔 2400 米，第一天别剧烈运动，多喝水
- 古城维护费与木府门票分开，木府建议请讲解

## 推荐理由
- 三天不赶景点，把古城、束河、白沙三种节奏都体验一遍，适合带老人小孩`,
  },
  {
    simKey: 'demo:sim:han',
    poiName: '洪崖洞',
    title: '洪崖洞夜景与山城步道（本地人版）',
    days: 1,
    budget: 100,
    travelIn: -35,
    source: 'custom',
    content: `# 洪崖洞夜景与山城步道（本地人版）

## 行程安排
- 18:30 沧白路入口进洪崖洞，先从上往下逛，避开 20:00 人流高峰
- 19:30 千厮门大桥中段拍洪崖洞全景（桥面人行道机位）
- 20:30 山城步道走到较场口，路边小馆吃小面

## 交通建议
- 地铁 2 号线临江门站步行 10 分钟；看完夜景从较场口站离开，别原路返回

## 住宿建议
- 住解放碑或较场口，步行可达洪崖洞

## 注意事项
- 洪崖洞免费，内部电梯排队久，建议走楼梯
- 桥上不能停车拍照，注意来往车辆

## 推荐理由
- 用本地人的顺序逛：先洞内再桥上，最后走山城步道，避开最挤的时段`,
  },
];

const SHOWCASE_TRIPS: ShowcaseTripDef[] = [
  {
    title: '西湖环湖慢走 · 周末局',
    creatorSimKey: 'demo:sim:chen',
    poiName: '西湖风景名胜区',
    departIn: 4,
    maxPeople: 4,
    note: '断桥集合，环湖慢走 + 拍照，走不动就租车。自带水和防晒～',
    gatherPlace: '断桥残雪公交站',
    budget: 200,
    memberSimKeys: ['demo:sim:chen', 'demo:sim:wang', 'demo:sim:liu', 'demo:sim:zhao'],
    linkedGuideTitle: '西湖一日慢走：断桥—白堤—苏堤',
    chat: [
      { simKey: 'demo:sim:chen', content: '断桥见～周末天气不错，记得带防晒和充电宝。' },
      { simKey: 'demo:sim:liu', content: '收到，我带相机和三脚架，日落机位我提前占。' },
      { simKey: 'demo:sim:wang', content: '我在龙翔桥地铁站，可以一起走过去。' },
      { simKey: 'demo:sim:chen', content: '9:00 断桥集合，走北山街到苏堤，中午在楼外楼附近吃。' },
      { simKey: 'demo:sim:zhao', content: '我带点桂花糕，路上分着吃。' },
      { simKey: 'ai', content: '📋 群聊小结：集合时间 09:00，地点断桥残雪公交站；路线断桥—白堤—苏堤；提醒带防晒、充电宝与饮用水。' },
      { simKey: 'ai', content: '💡 天气提示：周六杭州多云 12–19℃，湖边风大，建议带一件薄外套。' },
    ],
  },
  {
    title: '灵隐寺半日徒步 · 飞来峰北高峰',
    creatorSimKey: 'demo:sim:wang',
    poiName: '灵隐寺',
    departIn: -3,
    maxPeople: 5,
    note: '飞来峰 + 灵隐寺 + 北高峰，强度中等，穿防滑鞋。',
    gatherPlace: '灵隐寺东门',
    budget: 100,
    memberSimKeys: ['demo:sim:wang', 'demo:sim:sun'],
    linkedGuideTitle: '灵隐寺半日徒步：飞来峰到北高峰',
    chat: [
      { simKey: 'demo:sim:wang', content: '明早 7:30 东门集合，先看飞来峰造像。' },
      { simKey: 'demo:sim:sun', content: '好，我带登山杖，山顶财神庙见。' },
      { simKey: 'demo:sim:wang', content: '门票我提前在公众号约好了，刷身份证进。' },
      { simKey: 'demo:sim:sun', content: '北高峰下来可以坐缆车，膝盖不太行。' },
      { simKey: 'ai', content: '📋 小结：7:30 灵隐寺东门集合，飞来峰—灵隐寺—北高峰；建议穿防滑鞋、带现金买香花券。' },
    ],
  },
  {
    title: '鼓浪屿小吃扫街 · 避开人潮',
    creatorSimKey: 'demo:sim:zhao',
    poiName: '鼓浪屿',
    departIn: 7,
    maxPeople: 4,
    note: '早上第一班船上岛，小吃少量多样，船票各自提前订。',
    gatherPlace: '三丘田码头',
    budget: 300,
    memberSimKeys: ['demo:sim:zhao', 'demo:sim:gu'],
    linkedGuideTitle: '鼓浪屿半日小吃地图（避开人潮版）',
    chat: [
      { simKey: 'demo:sim:zhao', content: '船票记得提前买，8:30 三丘田码头集合。' },
      { simKey: 'demo:sim:gu', content: '已买好，岛上就靠走了，运动鞋安排上。' },
      { simKey: 'demo:sim:zhao', content: '岛上小店多收现金/微信，备点零钱。' },
      { simKey: 'demo:sim:gu', content: '日光岩要爬台阶，我早点上去占机位。' },
      { simKey: 'ai', content: '📋 小结：8:30 三丘田码头集合，船票各自提前买；路线龙头路—日光岩—菽庄花园。' },
      { simKey: 'ai', content: '💡 提示：岛上禁机动车，全程步行，穿舒适运动鞋。' },
    ],
  },
  {
    title: '故宫三小时精华 · 午门集合',
    creatorSimKey: 'demo:sim:zhou',
    poiName: '故宫博物院',
    departIn: 12,
    maxPeople: 6,
    note: '三大殿 + 珍宝馆，提前 7 天抢票，带身份证原件。',
    gatherPlace: '午门安检口',
    budget: 120,
    memberSimKeys: ['demo:sim:zhou', 'demo:sim:han', 'demo'],
    linkedGuideTitle: '故宫三小时精华路线（含预约与避峰）',
    chat: [
      { simKey: 'demo:sim:zhou', content: '票都抢到了吗？午门安检口集合，8:30 前进场。' },
      { simKey: 'demo', content: '已约好，我提前一天到北京，到时候见！' },
      { simKey: 'demo:sim:han', content: '我也到了，晚上可以一起吃饭。' },
      { simKey: 'demo:sim:zhou', content: '午门进、神武门出，珍宝馆单独买票。' },
      { simKey: 'demo', content: '我带了充电宝和身份证，安检应该没问题。' },
      { simKey: 'ai', content: '📋 小结：8:30 午门安检口集合；三大殿—珍宝馆—御花园；周一闭馆，记得带身份证原件。' },
      { simKey: 'ai', content: '💡 提示：故宫内餐饮少，建议自带水和少量干粮。' },
    ],
  },
  {
    title: '洱海环湖骑行 · 已结束',
    creatorSimKey: 'demo:sim:gu',
    poiName: '洱海',
    departIn: -20,
    maxPeople: 6,
    note: '环湖两天，租车已谈好；住双廊，日出在挖色看。',
    gatherPlace: '双廊古镇北门',
    budget: 900,
    actualCost: 1460,
    memberSimKeys: ['demo:sim:gu', 'demo:sim:liu', 'demo:sim:han', 'demo:sim:chen'],
    linkedGuideTitle: '洱海环湖拍照路线：三个日出机位',
    reviews: [
      { reviewerSimKey: 'demo:sim:liu', rating: 'good' },
      { reviewerSimKey: 'demo:sim:han', rating: 'good' },
      { reviewerSimKey: 'demo:sim:chen', rating: 'good' },
    ],
    expenses: [
      { title: '洱海骑行租车', amount: 240, payerSimKey: 'demo:sim:gu', splitType: 'all' },
      { title: '双廊民宿两晚', amount: 900, payerSimKey: 'demo:sim:liu', splitType: 'all' },
      {
        title: '酸汤鱼晚饭',
        amount: 320,
        payerSimKey: 'demo:sim:han',
        splitType: 'custom',
        memberSimKeys: ['demo:sim:gu', 'demo:sim:liu', 'demo:sim:han'],
      },
    ],
    checklist: [
      { name: '身份证', category: '证件财物', checked: true },
      { name: '防晒霜', category: '衣物', checked: true },
      { name: '充电宝', category: '电子设备', checked: true },
      { name: '常用药', category: '药品', checked: false },
    ],
    chat: [
      { simKey: 'demo:sim:gu', content: '明天 8:00 双廊北门集合，租车行我已经谈好 4 辆。' },
      { simKey: 'demo:sim:liu', content: '日出机位在挖色，我 6:30 先去踩点。' },
      { simKey: 'demo:sim:han', content: '民宿老板说晚上有篝火，回来早就一起。' },
      { simKey: 'demo:sim:chen', content: '我带了两包暖宝宝，湖边晚上冷。' },
      { simKey: 'demo:sim:gu', content: '照片我传到群相册了，取景地都标了。' },
      { simKey: 'demo:sim:liu', content: '这次日出没白等，下次去沙溪。' },
      { simKey: 'ai', content: '📋 群聊小结：环湖 120km 分两天骑，D1 双廊—挖色—小普陀，D2 喜洲—才村—大理古城。' },
      { simKey: 'ai', content: '💰 账单已汇总：租车 240 + 民宿 900 + 晚饭 320，总 1460 元，人均约 487 元。' },
    ],
  },
  {
    title: '洪崖洞夜景 · 山城步道美食局',
    creatorSimKey: 'demo:sim:han',
    poiName: '洪崖洞',
    departIn: -35,
    maxPeople: 4,
    note: '先吃火锅再看夜景，桥上看洪崖洞全景，最后山城步道走回较场口。',
    gatherPlace: '洪崖洞沧白路入口',
    budget: 500,
    actualCost: 420,
    memberSimKeys: ['demo:sim:han', 'demo:sim:zhao', 'demo'],
    linkedGuideTitle: '洪崖洞夜景与山城步道（本地人版）',
    reviews: [
      { reviewerSimKey: 'demo:sim:zhao', rating: 'good' },
      { reviewerSimKey: 'demo', rating: 'good' },
    ],
    expenses: [
      { title: '火锅晚饭', amount: 360, payerSimKey: 'demo:sim:han', splitType: 'all' },
      { title: '长江索道门票', amount: 60, payerSimKey: 'demo:sim:zhao', splitType: 'all' },
    ],
    checklist: [
      { name: '身份证', category: '证件财物', checked: true },
      { name: '充电宝', category: '电子设备', checked: true },
      { name: '肠胃药', category: '药品', checked: true },
      { name: '薄外套', category: '衣物', checked: false },
    ],
    chat: [
      { simKey: 'demo:sim:han', content: '晚上 7 点沧白路入口见，先吃火锅再上去看夜景。' },
      { simKey: 'demo:sim:zhao', content: '我把小吃清单发群里了，酸辣粉必吃。' },
      { simKey: 'demo', content: '第一次来重庆，导航看得我头晕哈哈。' },
      { simKey: 'demo:sim:han', content: '跟着我走，山城步道比导航靠谱。' },
      { simKey: 'demo:sim:zhao', content: '索道排队 40 分钟，下次坐轻轨。' },
      { simKey: 'demo', content: '夜景真的值，照片我发群里了。' },
      { simKey: 'ai', content: '📋 群聊小结：19:00 洪崖洞沧白路入口集合；火锅—洪崖洞夜景—千厮门大桥机位。' },
      { simKey: 'ai', content: '💰 账单：火锅 360 + 长江索道 60，共 420 元，人均 140 元。' },
    ],
  },
  {
    title: '苏州拙政园 · 平江路慢行',
    creatorSimKey: 'demo:sim:sun',
    poiName: '拙政园',
    departIn: -50,
    maxPeople: 5,
    note: '上午逛拙政园，下午平江路听评弹，节奏很慢。',
    gatherPlace: '拙政园东门',
    budget: 600,
    actualCost: 330,
    memberSimKeys: ['demo:sim:sun', 'demo:sim:wang', 'demo:sim:gu'],
    linkedGuideTitle: '苏州两日：拙政园与平江路的慢行路线',
    reviews: [
      { reviewerSimKey: 'demo:sim:wang', rating: 'good' },
      { reviewerSimKey: 'demo:sim:gu', rating: 'bad' },
    ],
    expenses: [
      { title: '拙政园门票', amount: 210, payerSimKey: 'demo:sim:sun', splitType: 'all' },
      {
        title: '平江路评弹',
        amount: 120,
        payerSimKey: 'demo:sim:wang',
        splitType: 'custom',
        memberSimKeys: ['demo:sim:sun', 'demo:sim:wang'],
      },
    ],
    checklist: [
      { name: '身份证', category: '证件财物', checked: true },
      { name: '雨伞', category: '其他', checked: true },
      { name: '舒适的鞋', category: '衣物', checked: true },
    ],
    chat: [
      { simKey: 'demo:sim:sun', content: '9 点拙政园东门集合，票我买好了。' },
      { simKey: 'demo:sim:wang', content: '平江路那家评弹馆 14:00 有场，要提前占座。' },
      { simKey: 'demo:sim:gu', content: '我从苏州园区过来，地铁 4 号线直达。' },
      { simKey: 'demo:sim:sun', content: '园里人多，早点进园拍空镜。' },
      { simKey: 'demo:sim:gu', content: '下次可以加个苏州博物馆。' },
      { simKey: 'ai', content: '📋 群聊小结：拙政园 2 小时 + 平江路慢行；14:00 评弹，建议提前 20 分钟到。' },
      { simKey: 'ai', content: '💰 账单：门票 210 + 评弹 120，共 330 元，人均 110 元。' },
    ],
  },
  {
    title: '青岛栈桥两日 · 海边慢行',
    creatorSimKey: 'demo:sim:liu',
    poiName: '栈桥',
    departIn: 10,
    maxPeople: 4,
    note: '栈桥看日出，八大关看秋色，节奏慢，适合拍照。',
    gatherPlace: '栈桥回澜阁',
    budget: 700,
    memberSimKeys: ['demo:sim:liu', 'demo:sim:gu', 'demo:sim:han'],
    linkedGuideTitle: '青岛两日：栈桥日出与八大关秋色',
    chat: [
      { simKey: 'demo:sim:liu', content: '下周六 8:30 栈桥回澜阁集合，看日出的话再早点。' },
      { simKey: 'demo:sim:gu', content: '我带骑行装备，沿海边骑到八大关。' },
      { simKey: 'demo:sim:han', content: '青岛啤酒博物馆要预约吗？' },
      { simKey: 'ai', content: '📋 群聊小结：栈桥—八大关—五四广场；日出 6:10 左右，建议 5:40 到海边。' },
      { simKey: 'ai', content: '💡 提示：海边风大，带外套；啤酒博物馆可现场预约。' },
    ],
  },
];

/** 确保 AI 助手系统账号存在（群聊 is_ai 消息发送者），返回用户 id */
async function ensureAssistantUserId(): Promise<number | null> {
  const client = getSupabaseClient();
  const { data } = await client
    .from('users')
    .select('id')
    .eq('openid', 'system:ai-assistant')
    .maybeSingle<{ id: number }>();
  if (data) return data.id;
  const { data: created, error } = await client
    .from('users')
    .insert({ openid: 'system:ai-assistant', nickname: 'AI旅行助手', avatar_url: null })
    .select('id')
    .single<{ id: number }>();
  if (!error) return created.id;
  if ((error as { code?: string }).code === '23505') {
    const { data: again } = await client
      .from('users')
      .select('id')
      .eq('openid', 'system:ai-assistant')
      .maybeSingle<{ id: number }>();
    return again?.id ?? null;
  }
  return null;
}

/**
 * 精选数据落库（幂等）：攻略 / 旅行 / 群聊（含 AI 消息）/ AA 账单 / 物品清单 / 评价 / 点赞 / 收藏 / 通知
 *
 * 返回本次新增数量（已存在的按标题/唯一键跳过）。
 */
async function seedShowcaseData(
  demoUser: SessionUser,
  sims: Array<{ user: SessionUser; sim: SimUserDef }>,
): Promise<{ guides: number; trips: number; total: number }> {
  const client = getSupabaseClient();
  const simByKey = new Map(sims.map((s) => [s.sim.key, s] as const));
  const assistantId = await ensureAssistantUserId();
  const nicknameByUser = new Map<number, string>();
  nicknameByUser.set(demoUser.id, DEMO_NICKNAME);
  for (const s of sims) nicknameByUser.set(s.user.id, s.sim.nickname);
  if (assistantId != null) nicknameByUser.set(assistantId, 'AI旅行助手');

  const userIdByKey = (key: string): number | null => {
    if (key === 'demo') return demoUser.id;
    if (key === 'ai') return assistantId;
    return simByKey.get(key)?.user.id ?? null;
  };

  // ---------- 景点 ----------
  const poiNames = Array.from(
    new Set([...SHOWCASE_GUIDES.map((g) => g.poiName), ...SHOWCASE_TRIPS.map((t) => t.poiName)]),
  );
  const { data: poiRows } = await client.from('pois').select('id,name,city,lat,lng').in('name', poiNames);
  const poiByName = new Map<string, PoiSeed>();
  for (const p of (poiRows ?? []) as PoiSeed[]) {
    if (!poiByName.has(p.name)) poiByName.set(p.name, p);
  }

  // ---------- 攻略：按 (user_id, title) 幂等 ----------
  const authorIds = Array.from(new Set(sims.map((s) => s.user.id)));
  const { data: existingGuideRows } = await client.from('guides').select('user_id,title').in('user_id', authorIds);
  const existingGuideKeys = new Set(
    ((existingGuideRows ?? []) as Array<{ user_id: number; title: string }>).map((g) => `${g.user_id}|${g.title}`),
  );
  const guideRows: Array<Record<string, unknown>> = [];
  for (const def of SHOWCASE_GUIDES) {
    const poi = poiByName.get(def.poiName);
    const sim = simByKey.get(def.simKey);
    if (!poi || !sim) continue;
    if (existingGuideKeys.has(`${sim.user.id}|${def.title}`)) continue;
    guideRows.push({
      poi_id: poi.id,
      user_id: sim.user.id,
      title: def.title,
      content: def.content,
      source: def.source,
      travel_date: chinaDateAfter(def.travelIn),
      days: def.days,
      budget: def.budget,
      is_public: def.isPublic ?? true,
      status: 'active',
    });
  }
  let guidesAdded = 0;
  if (guideRows.length > 0) {
    const { data, error } = await client.from('guides').insert(guideRows).select('id');
    if (error) throw new Error(`种子精选攻略失败: ${error.message}`);
    guidesAdded = (data ?? []).length;
  }

  // 攻略标题 → id（含历史已存在数据，供旅行关联攻略与评价）
  const { data: guideIdRows } = await client
    .from('guides')
    .select('id,title')
    .in('title', SHOWCASE_GUIDES.map((g) => g.title));
  const guideIdByTitle = new Map<string, number>();
  for (const r of (guideIdRows ?? []) as Array<{ id: number; title: string }>) {
    if (r.title) guideIdByTitle.set(r.title, r.id);
  }

  // ---------- 旅行：按 (creator_id, title) 幂等 + 唯一键 (poi_id, depart_date, creator_id) 容错 ----------
  const today = chinaDateAfter(0);
  const tripTitles = SHOWCASE_TRIPS.map((t) => t.title);
  const { data: existingTripRows } = await client.from('trips').select('id,creator_id,title,depart_date').in('title', tripTitles);
  const existingTripByKey = new Map<string, { id: number; depart_date: string }>();
  for (const r of (existingTripRows ?? []) as Array<{
    id: number;
    creator_id: number | null;
    title: string | null;
    depart_date: string;
  }>) {
    if (r.title == null || r.creator_id == null) continue;
    existingTripByKey.set(`${r.creator_id}|${r.title}`, { id: r.id, depart_date: r.depart_date });
  }

  let tripsAdded = 0;
  let chatAdded = 0;

  for (const def of SHOWCASE_TRIPS) {
    const poi = poiByName.get(def.poiName);
    const creator = simByKey.get(def.creatorSimKey)?.user;
    if (!poi || !creator) continue;
    const memberIds = Array.from(
      new Set(def.memberSimKeys.map((k) => userIdByKey(k)).filter((v): v is number => v != null)),
    );
    if (memberIds.length === 0) continue;

    const departDate = chinaDateAfter(def.departIn);
    const gatherAt = `${departDate}T09:00:00+08:00`;
    const key = `${creator.id}|${def.title}`;
    const existing = existingTripByKey.get(key);
    const guideId = def.linkedGuideTitle ? guideIdByTitle.get(def.linkedGuideTitle) ?? null : null;
    let tripId: number | null = null;

    if (existing) {
      tripId = existing.id;
    } else {
      const { data, error } = await client
        .from('trips')
        .insert({
          poi_id: poi.id,
          creator_id: creator.id,
          creator_name: nicknameByUser.get(creator.id) ?? '发起人',
          creator_contact: '',
          title: def.title,
          guide_id: guideId,
          depart_date: departDate,
          max_people: def.maxPeople,
          note: def.note,
          status: 'open',
          gather_place_name: def.gatherPlace,
          gather_lat: poi.lat,
          gather_lng: poi.lng,
          gather_at: gatherAt,
          budget: def.budget,
          actual_cost: def.actualCost ?? null,
        })
        .select('id')
        .single<{ id: number }>();
      if (error) {
        // 23505：与其它行程撞 (poi_id, depart_date, creator_id) 唯一键，复用已存在行程
        if ((error as { code?: string }).code !== '23505') throw new Error(`种子精选旅行失败: ${error.message}`);
        const { data: dup } = await client
          .from('trips')
          .select('id')
          .eq('poi_id', poi.id)
          .eq('depart_date', departDate)
          .eq('creator_id', creator.id)
          .maybeSingle<{ id: number }>();
        if (!dup) throw new Error(`种子精选旅行失败: ${error.message}`);
        tripId = dup.id;
      } else {
        tripId = data.id;
        tripsAdded += 1;
      }
    }
    if (tripId == null) continue;

    // 已存在行程的增量修正：未来行程过期则顺延；补关联攻略与实际花费
    const patch: Record<string, unknown> = {};
    if (existing && def.departIn > 0 && existing.depart_date < today) {
      patch.depart_date = departDate;
      patch.gather_at = gatherAt;
    }
    if (guideId != null) patch.guide_id = guideId;
    if (def.actualCost != null) patch.actual_cost = def.actualCost;
    if (Object.keys(patch).length > 0) await client.from('trips').update(patch).eq('id', tripId);

    // 参与者幂等补齐（trip_id, user_id 唯一）
    await client.from('trip_participants').upsert(
      memberIds.map((uid) => ({
        trip_id: tripId as number,
        user_id: uid,
        name: nicknameByUser.get(uid) ?? '参与者',
        contact: '',
      })),
      { onConflict: 'trip_id,user_id', ignoreDuplicates: true },
    );

    // 群聊按 (user_id, content) 幂等补齐：老行程也能补上新增/AI 消息，重复登录不会重复插入
    const { data: msgRows } = await client.from('chat_messages').select('user_id,content').eq('trip_id', tripId);
    const existingMsgKeys = new Set(
      ((msgRows ?? []) as Array<{ user_id: number; content: string }>).map((m) => `${m.user_id}|${m.content}`),
    );
    const chatRows = def.chat
      .map((line) => {
        const uid = userIdByKey(line.simKey);
        if (uid == null || existingMsgKeys.has(`${uid}|${line.content}`)) return null;
        return { trip_id: tripId as number, user_id: uid, content: line.content };
      })
      .filter((r): r is { trip_id: number; user_id: number; content: string } => r != null);
    if (chatRows.length > 0) {
      const { error: chatErr } = await client.from('chat_messages').insert(chatRows);
      if (!chatErr) chatAdded += chatRows.length;
    }

    // AA 账单（主要给已结束行程的「旅行回忆/工具箱」用）
    for (const exp of def.expenses ?? []) {
      const payerId = userIdByKey(exp.payerSimKey);
      if (payerId == null) continue;
      const { data: existingExp } = await client
        .from('trip_expenses')
        .select('id')
        .eq('trip_id', tripId)
        .eq('title', exp.title)
        .maybeSingle<{ id: number }>();
      let expenseId = existingExp?.id ?? null;
      if (expenseId == null) {
        const { data, error } = await client
          .from('trip_expenses')
          .insert({
            trip_id: tripId,
            title: exp.title,
            amount: exp.amount,
            payer_id: payerId,
            payer_name: nicknameByUser.get(payerId) ?? '付款人',
            split_type: exp.splitType,
            creator_id: creator.id,
          })
          .select('id')
          .single<{ id: number }>();
        if (error) continue;
        expenseId = data.id;
      }
      if (exp.splitType === 'custom' && exp.memberSimKeys && exp.memberSimKeys.length > 0) {
        const splitIds = Array.from(
          new Set(exp.memberSimKeys.map((k) => userIdByKey(k)).filter((v): v is number => v != null)),
        );
        // 注意：实际库表只有 (expense_id, user_id) 两列（init.sql 的复合主键），
        // 与 drizzle schema 中的 id/trip_id 列不一致，写库时不要带 trip_id。
        const { error: memberErr } = await client
          .from('trip_expense_members')
          .upsert(
            splitIds.map((uid) => ({ expense_id: expenseId as number, user_id: uid })),
            { onConflict: 'expense_id,user_id', ignoreDuplicates: true },
          );
        if (memberErr) {
          console.error('[demo] 账单分摊成员写入失败', { tripId, expenseId, error: memberErr });
        }
      }
    }

    // 共享物品清单（trip_id, name 唯一）
    if ((def.checklist ?? []).length > 0) {
      await client.from('trip_checklist_items').upsert(
        (def.checklist ?? []).map((item) => ({
          trip_id: tripId as number,
          name: item.name,
          category: item.category,
          checked: item.checked ?? false,
          source: 'custom',
          creator_id: creator.id,
        })),
        { onConflict: 'trip_id,name', ignoreDuplicates: true },
      );
    }

    // 评价（仅已结束行程；唯一键 guide_id + trip_id + reviewer_id，可安全重跑）
    if (def.departIn < 0 && guideId != null) {
      for (const rv of def.reviews ?? []) {
        const reviewerId = userIdByKey(rv.reviewerSimKey);
        if (reviewerId == null || reviewerId === creator.id) continue;
        await client.from('guide_reviews').upsert(
          { guide_id: guideId, trip_id: tripId, reviewer_id: reviewerId, rating: rv.rating },
          { onConflict: 'guide_id,trip_id,reviewer_id' },
        );
      }
    }
  }

  // ---------- 评价联动：攻略 score 与发起人积分（按事实重算，可重复执行） ----------
  const reviewedGuideIds = new Set<number>();
  const creatorPoints = new Map<number, number>();
  for (const def of SHOWCASE_TRIPS) {
    if (def.departIn >= 0 || !def.reviews || !def.linkedGuideTitle) continue;
    const guideId = guideIdByTitle.get(def.linkedGuideTitle);
    const creator = simByKey.get(def.creatorSimKey)?.user;
    if (guideId == null || !creator) continue;
    reviewedGuideIds.add(guideId);
    let delta = 0;
    for (const rv of def.reviews) delta += REVIEW_SCORES[rv.rating] ?? 0;
    creatorPoints.set(creator.id, delta);
  }
  for (const guideId of reviewedGuideIds) {
    const { data: ratingRows } = await client.from('guide_reviews').select('rating').eq('guide_id', guideId);
    const score = ((ratingRows ?? []) as Array<{ rating: string }>).reduce(
      (sum, r) => sum + (REVIEW_SCORES[r.rating as keyof typeof REVIEW_SCORES] ?? 0),
      0,
    );
    await client.from('guides').update({ score }).eq('id', guideId);
  }
  for (const [creatorId, points] of creatorPoints) {
    await client.from('users').update({ points }).eq('id', creatorId);
  }

  // ---------- 点赞：每条精选攻略补 3 个赞（幂等 upsert + 按事实重算计数） ----------
  let likesAdded = 0;
  const likerIds = sims.slice(0, 3).map((s) => s.user.id);
  for (const gid of new Set(guideIdByTitle.values())) {
    if (likerIds.length > 0) {
      const { data: likeRows } = await client
        .from('guide_likes')
        .upsert(
          likerIds.map((uid) => ({ guide_id: gid, user_id: uid })),
          { onConflict: 'guide_id,user_id', ignoreDuplicates: true },
        )
        .select('id');
      likesAdded += (likeRows ?? []).length;
    }
    const { count } = await client.from('guide_likes').select('id', { count: 'exact', head: true }).eq('guide_id', gid);
    await client.from('guides').update({ like_count: count ?? 0 }).eq('id', gid);
  }

  // ---------- 收藏：演示账号收藏几个目的地（user_id + poi_id 唯一） ----------
  let favoritesAdded = 0;
  const favPoiIds = Array.from(
    new Set(
      ['西湖风景名胜区', '洱海', '西安城墙', '丽江古城', '洪崖洞', '栈桥']
        .map((n) => poiByName.get(n)?.id)
        .filter((v): v is number => v != null),
    ),
  );
  if (favPoiIds.length > 0) {
    const { data: favRows } = await client
      .from('favorites')
      .upsert(
        favPoiIds.map((pid) => ({ user_id: demoUser.id, poi_id: pid })),
        { onConflict: 'user_id,poi_id', ignoreDuplicates: true },
      )
      .select('id');
    favoritesAdded = (favRows ?? []).length;
  }

  // ---------- 通知：演示账号的攻略互动 + 欢迎（按 type + title 幂等） ----------
  let notificationsAdded = 0;
  const { data: demoGuideRows } = await client
    .from('guides')
    .select('id,title')
    .eq('user_id', demoUser.id)
    .order('id', { ascending: true })
    .limit(2);
  const demoGuides = (demoGuideRows ?? []) as Array<{ id: number; title: string }>;
  const notifyDefs: Array<{ type: string; title: string; body: string; link: string | null; actor_name: string | null }> = [];
  if (demoGuides[0]) {
    notifyDefs.push({
      type: 'guide_review',
      title: '收到一条攻略评价',
      body: `陈晨评价了《${demoGuides[0].title}》：好评 +10`,
      link: `?guide=${demoGuides[0].id}`,
      actor_name: '陈晨',
    });
  }
  if (demoGuides[1]) {
    notifyDefs.push({
      type: 'guide_like',
      title: '有人点赞了你的攻略',
      body: `韩雪点赞了《${demoGuides[1].title}》`,
      link: `?guide=${demoGuides[1].id}`,
      actor_name: '韩雪',
    });
  }
  notifyDefs.push({
    type: 'admin',
    title: '演示数据已就绪',
    body: '攻略广场、约伴广场、群聊和旅行回忆都有内容了，随便逛逛～',
    link: null,
    actor_name: null,
  });
  const { data: existingNotifyRows } = await client.from('notifications').select('type,title').eq('user_id', demoUser.id);
  const existingNotifyKeys = new Set(
    ((existingNotifyRows ?? []) as Array<{ type: string; title: string }>).map((n) => `${n.type}|${n.title}`),
  );
  const notifyRows = notifyDefs
    .filter((n) => !existingNotifyKeys.has(`${n.type}|${n.title}`))
    .map((n) => ({
      user_id: demoUser.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      actor_name: n.actor_name,
    }));
  if (notifyRows.length > 0) {
    const { data: insertedNotify } = await client.from('notifications').insert(notifyRows).select('id');
    notificationsAdded = (insertedNotify ?? []).length;
  }

  return {
    guides: guidesAdded,
    trips: tripsAdded,
    total: guidesAdded + tripsAdded + chatAdded + likesAdded + favoritesAdded + notificationsAdded,
  };
}

/** 确保所有模拟用户存在（幂等） */
async function ensureSimUsers(): Promise<Array<{ user: SessionUser; sim: SimUserDef }>> {
  const client = getSupabaseClient();
  const list: Array<{ user: SessionUser; sim: SimUserDef }> = [];
  for (const sim of SIM_USERS) {
    const user = await upsertDevUser({
      devKey: sim.key,
      nickname: sim.nickname,
      avatarUrl: randomAvatarDataUri(`dev:${sim.key}`),
      phone: null,
    });
    await client.from('users').update({ bio: sim.bio, gender: sim.gender, region: sim.region }).eq('id', user.id);
    list.push({ user, sim });
  }
  return list;
}

/** 一次性落库：清空全部用户数据（trips→guides→users 顺序，其余子表级联） */
export async function wipeAllUserData(): Promise<void> {
  const client = getSupabaseClient();
  await client.from('trips').delete().neq('id', 0);
  await client.from('guides').delete().neq('id', 0);
  await client.from('users').delete().neq('id', 0);
}

/**
 * 丰富演示数据种子：10 个用户（演示 + 9 模拟）+ 约 200 条逻辑关联数据
 * 分布：30 攻略 / 20 旅行 / 参与者 / 群聊 / 30 收藏 / 30 点赞 / 15 评论 / 8 评价 / 12 通知
 */
export async function seedDemoData(): Promise<{ guides: number; trips: number; users: number; total: number }> {
  const client = getSupabaseClient();
  const demoUser = await ensureDemoUser();
  const sims = await ensureSimUsers();

  // 精选真实感数据先落库（按标题/唯一键逐条幂等）：即使库中已有旧演示数据，
  // 也能为本次新增的 6 攻略 / 4 旅行（含满员、已过期样本）补齐。
  const showcase = await seedShowcaseData(demoUser, sims);

  // 幂等：演示账号已有攻略则跳过「批量模板数据」种子（容器重启后 demo-login 的 seedOnce 进程锁会重置；
  // 注意只判「演示账号」的攻略，避免真实用户的攻略误触发跳过）
  const { count: existingGuides } = await client
    .from('guides')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', demoUser.id);
  if ((existingGuides ?? 0) > 0) {
    return { guides: showcase.guides, trips: showcase.trips, users: 0, total: showcase.total };
  }

  const pois = await pickSeedPois(30);
  const allUsers = [{ user: demoUser, sim: null as SimUserDef | null }, ...sims.map((s) => ({ user: s.user, sim: s.sim }))];

  let total = 0;
  const guideIds: number[] = [];
  const tripRows: Array<{ id: number; creatorId: number; poi: PoiSeed; departDate: string }> = [];

  // ---------- 攻略：演示 3 条 + 每个模拟 3 条 ----------
  const guideSeeds: Array<{ userId: number; poi: PoiSeed; title: string; content: string; days: number; budget: number; travelDate: string }> = [];
  for (let i = 0; i < allUsers.length; i += 1) {
    const { user, sim } = allUsers[i];
    const focus = sim?.focus ?? '经典漫游';
    const base = sim?.days ?? 1;
    for (let g = 0; g < 3; g += 1) {
      const poi = pois[(i * 3 + g) % pois.length];
      const days = base + (g % 2);
      guideSeeds.push({
        userId: user.id,
        poi,
        title: `${poi.name}${days}日游${g === 0 ? '精华攻略' : g === 1 ? ' · ' + focus : '慢旅行攻略'}`,
        content: makeGuideContent(poi, days, focus),
        days,
        budget: (sim?.budget ?? 300) + g * 100,
        travelDate: chinaDateAfter((sim?.departIn ?? 7) + g * 3),
      });
    }
  }
  const { data: insertedGuides, error: gErr } = await client
    .from('guides')
    .insert(guideSeeds.map((g) => ({ poi_id: g.poi.id, user_id: g.userId, title: g.title, content: g.content, source: 'ai', travel_date: g.travelDate, days: g.days, budget: g.budget, is_public: true, status: 'active' })))
    .select('id');
  if (gErr) throw new Error(`种子攻略失败: ${gErr.message}`);
  guideIds.push(...(insertedGuides ?? []).map((r) => (r as { id: number }).id));
  total += guideIds.length;

  // ---------- 旅行：演示 2 条 + 每个模拟 2 条 ----------
  for (let i = 0; i < allUsers.length; i += 1) {
    const { user, sim } = allUsers[i];
    const nickname = sim?.nickname ?? DEMO_NICKNAME;
    const focus = sim?.focus ?? '经典漫游';
    for (let t = 0; t < 2; t += 1) {
      const poi = pois[(i * 2 + t + 5) % pois.length];
      const departDate = chinaDateAfter((sim?.departIn ?? 7) + t * 7);
      const gatherAt = `${departDate}T09:00:00+08:00`;
      const { data: trip, error: tErr } = await client
        .from('trips')
        .insert({
          poi_id: poi.id,
          creator_id: user.id,
          creator_name: nickname,
          creator_contact: '',
          depart_date: departDate,
          max_people: 5,
          note: `${focus}约伴中，欢迎同好加入～`,
          status: 'open',
          gather_place_name: `${poi.name}入口`,
          gather_lat: poi.lat,
          gather_lng: poi.lng,
          gather_at: gatherAt,
          budget: sim?.budget ?? 500,
        })
        .select('id')
        .single<{ id: number }>();
      if (tErr) throw new Error(`种子旅行失败: ${tErr.message}`);
      tripRows.push({ id: trip.id, creatorId: user.id, poi, departDate });
      total += 1;
    }
  }

  // ---------- 参与者：每旅行发起人 + 若干模拟用户加入 ----------
  const nameById = new Map<number, string>();
  nameById.set(demoUser.id, DEMO_NICKNAME);
  for (const { user, sim } of sims) nameById.set(user.id, sim.nickname);
  for (const tr of tripRows) {
    const joiners = sims.filter((s) => s.user.id !== tr.creatorId).slice(0, 3);
    await client.from('trip_participants').insert([
      { trip_id: tr.id, user_id: tr.creatorId, name: nameById.get(tr.creatorId) ?? '参与者', contact: '' },
      ...joiners.map(({ user, sim }) => ({ trip_id: tr.id, user_id: user.id, name: sim.nickname, contact: '' })),
    ]);
    total += 1 + joiners.length;
  }

  // ---------- 群聊：每旅行 2-3 条 ----------
  for (const tr of tripRows) {
    const joiners = sims.filter((s) => s.user.id !== tr.creatorId).slice(0, 2);
    const msgs = [
      { trip_id: tr.id, user_id: tr.creatorId, content: `大家好，${tr.poi.name}约伴，集合时间 ${tr.departDate} 09:00，地点 ${tr.poi.name}入口，别迟到哦～` },
      ...joiners.map(({ user, sim }, idx) => ({ trip_id: tr.id, user_id: user.id, content: idx === 0 ? `我来啦～${sim.focus}正合我意，集合见！` : '+1，早就想去了，到时候一起。' })),
    ];
    await client.from('chat_messages').insert(msgs);
    total += msgs.length;
  }

  // ---------- 收藏：每个用户 3 个 ----------
  const favSeeds: Array<{ userId: number; poiId: number }> = [];
  for (let i = 0; i < allUsers.length; i += 1) {
    const { user } = allUsers[i];
    for (let f = 0; f < 3; f += 1) {
      favSeeds.push({ userId: user.id, poiId: pois[(i * 5 + f + 11) % pois.length].id });
    }
  }
  const { data: favData } = await client.from('favorites').insert(favSeeds.map((f) => ({ user_id: f.userId, poi_id: f.poiId }))).select('id');
  total += (favData ?? []).length;

  // ---------- 点赞：每个攻略 1 个随机用户点赞 ----------
  const likeSeeds: Array<{ guideId: number; userId: number }> = [];
  guideIds.forEach((gid, gi) => {
    const liker = allUsers[(gi + 1) % allUsers.length].user;
    likeSeeds.push({ guideId: gid, userId: liker.id });
  });
  const { data: likeData } = await client.from('guide_likes').insert(likeSeeds.map((l) => ({ guide_id: l.guideId, user_id: l.userId }))).select('id');
  total += (likeData ?? []).length;
  for (const gid of guideIds) {
    await client.from('guides').update({ like_count: 1 }).eq('id', gid);
  }

  // ---------- 评论：前 15 条攻略各 1 条 ----------
  const commentSeeds: Array<{ guideId: number; userId: number; content: string }> = [];
  const comments = ['写得太详细了，收藏！', '路线很合理，已加入行程', '谢谢分享，照着走', '这个季节去正合适', '马克，周末就去'];
  guideIds.slice(0, 15).forEach((gid, ci) => {
    const commenter = allUsers[(ci + 2) % allUsers.length].user;
    commentSeeds.push({ guideId: gid, userId: commenter.id, content: comments[ci % comments.length] });
  });
  const { data: commentData } = await client.from('guide_comments').insert(commentSeeds.map((c) => ({ guide_id: c.guideId, user_id: c.userId, content: c.content }))).select('id');
  total += (commentData ?? []).length;
  for (let ci = 0; ci < 15; ci += 1) {
    await client.from('guides').update({ comment_count: 1 }).eq('id', guideIds[ci]);
  }

  // ---------- 评价：对前 8 条旅行评价关联攻略 ----------
  let reviewed = 0;
  for (let i = 0; i < tripRows.length && reviewed < 8; i += 1) {
    const tr = tripRows[i];
    const reviewer = sims[i % sims.length].user;
    const guideId = guideIds[i % guideIds.length];
    const rating = (['good', 'good', 'neutral', 'bad'] as const)[i % 4];
    const { data: rv } = await client
      .from('guide_reviews')
      .upsert({ guide_id: guideId, trip_id: tr.id, reviewer_id: reviewer.id, rating }, { onConflict: 'guide_id,trip_id,reviewer_id' })
      .select('id');
    if (rv && rv.length > 0) {
      reviewed += 1;
      total += 1;
    }
  }

  // ---------- 通知：点赞/评论/加入 若干 ----------
  const notifySeeds: Array<{ userId: number; type: string; title: string; body: string; link: string | null; actor_name: string }> = [];
  for (let i = 0; i < 12; i += 1) {
    const target = allUsers[i % allUsers.length].user;
    const actor = sims[(i + 1) % sims.length].sim;
    const type = (['guide_like', 'guide_comment', 'trip_join'] as const)[i % 3];
    notifySeeds.push({
      userId: target.id,
      type,
      title: type === 'trip_join' ? '有人加入你的旅行' : type === 'guide_like' ? '有人点赞了你的攻略' : '有人评论了你的攻略',
      body: `${actor.nickname}${type === 'trip_join' ? '加入了你的旅行' : type === 'guide_like' ? '点赞了你的攻略' : '评论了你的攻略'}`,
      link: null,
      actor_name: actor.nickname,
    });
  }
  const { data: notifyData } = await client.from('notifications').insert(notifySeeds.map((n) => ({ user_id: n.userId, type: n.type, title: n.title, body: n.body, link: n.link, actor_name: n.actor_name }))).select('id');
  total += (notifyData ?? []).length;

  return {
    guides: guideIds.length + showcase.guides,
    trips: tripRows.length + showcase.trips,
    users: allUsers.length,
    total: total + showcase.total,
  };
}

/** 清空演示账号 + 模拟用户数据并重新种子（后台一键重置入口，不影响真实用户） */
export async function resetDemoData(): Promise<{ guides: number; trips: number; users: number; total: number }> {
  const user = await ensureDemoUser();
  const client = getSupabaseClient();
  const sims = await ensureSimUsers();
  const allIds = [user.id, ...sims.map((s) => s.user.id)];
  await client.from('trips').delete().in('creator_id', allIds);
  await client.from('guides').delete().in('user_id', allIds);
  await client.from('notifications').delete().in('user_id', allIds);
  await client.from('favorites').delete().in('user_id', allIds);
  return seedDemoData();
}
