/**
 * 演示模式：演示账号 + 模拟用户 + 丰富演示数据种子
 * 「一键体验」无需注册直接登录为「演示用户」，预置大量公开攻略 / 约伴旅行 / 群聊 / 收藏 / 点赞 / 评论 / 评价，
 * 让社区、约伴广场、群聊在首次进入时即有丰富内容；管理后台可一键重置（清空全部用户数据后重新种子）。
 */
import { getSupabaseClient } from '../storage/database/supabase-client';
import { upsertDevUser, randomAvatarDataUri } from './users-repo';
import type { SessionUser } from './auth';
import { chinaDateAfter } from '../lib/date';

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

  // 幂等：演示账号已有攻略则跳过重复种子（容器重启后 demo-login 的 seedOnce 进程锁会重置；
  // 注意只判「演示账号」的攻略，避免真实用户的攻略误触发跳过）
  const { count: existingGuides } = await client
    .from('guides')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', demoUser.id);
  if ((existingGuides ?? 0) > 0) {
    return { guides: existingGuides ?? 0, trips: 0, users: 0, total: existingGuides ?? 0 };
  }

  const pois = await pickSeedPois(30);
  const sims = await ensureSimUsers();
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

  return { guides: guideIds.length, trips: tripRows.length, users: allUsers.length, total };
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
