-- ============================================================
-- 原子计数 / 并发安全补丁（2026-11-19）
-- 解决「读改写」竞态：点赞数、评论数、攻略评分、用户积分
-- 以及清单模板首次初始化并发重复插入
-- 幂等：可重复执行
-- ============================================================

-- 1) 清单项唯一约束：同一旅行下同名物品唯一，配合 upsert 防并发重复插入
create unique index if not exists trip_checklist_items_trip_name_idx
  on public.trip_checklist_items (trip_id, name);

-- 2) 原子调整攻略点赞数（下限 0），返回最新值
create or replace function public.fn_adjust_guide_like_count(p_guide_id bigint, p_delta integer)
returns integer
language plpgsql
as $fn$
declare
  v integer;
begin
  update public.guides
     set like_count = greatest(0, coalesce(like_count, 0) + p_delta)
   where id = p_guide_id
  returning like_count into v;
  return coalesce(v, 0);
end
$fn$;

-- 3) 原子调整攻略评论数（下限 0），返回最新值
create or replace function public.fn_adjust_guide_comment_count(p_guide_id bigint, p_delta integer)
returns integer
language plpgsql
as $fn$
declare
  v integer;
begin
  update public.guides
     set comment_count = greatest(0, coalesce(comment_count, 0) + p_delta)
   where id = p_guide_id
  returning comment_count into v;
  return coalesce(v, 0);
end
$fn$;

-- 4) 原子调整攻略评分（不设下限：差评累计可为负分），返回最新值
create or replace function public.fn_adjust_guide_score(p_guide_id bigint, p_delta integer)
returns integer
language plpgsql
as $fn$
declare
  v integer;
begin
  update public.guides
     set score = coalesce(score, 0) + p_delta
   where id = p_guide_id
  returning score into v;
  return coalesce(v, 0);
end
$fn$;

-- 5) 原子调整用户积分（行锁 + 30 天禁发起规则），返回最新积分与禁发起截止时间
create or replace function public.fn_adjust_user_points(p_user_id bigint, p_delta integer)
returns table (points integer, create_trip_banned_until timestamptz)
language plpgsql
as $fn$
declare
  v_current integer;
  v_ban timestamptz;
  v_next integer;
  v_active boolean;
begin
  select u.points, u.create_trip_banned_until
    into v_current, v_ban
    from public.users u
   where u.id = p_user_id
     for update;

  if not found then
    points := 0;
    create_trip_banned_until := null;
    return next;
    return;
  end if;

  v_current := coalesce(v_current, 0);
  v_active := v_ban is not null and v_ban > now();
  v_next := v_current + p_delta;

  -- 积分被扣为负且当前没有生效中的禁令 → 触发 30 天禁发起
  if v_next < 0 and not v_active then
    v_ban := now() + interval '30 days';
  end if;

  update public.users
     set points = v_next,
         create_trip_banned_until = v_ban
   where id = p_user_id;

  points := v_next;
  create_trip_banned_until := v_ban;
  return next;
end
$fn$;

-- 刷新 PostgREST 的 schema 缓存，使 RPC 立即可用
notify pgrst, 'reload schema';
