-- Adds the 50/50 tab's all-time best streak (pairs matched in a row) to the streak leaderboards.

alter table public.rangelab_streak_bests drop constraint if exists rangelab_streak_bests_kind_check;
alter table public.rangelab_streak_bests
  add constraint rangelab_streak_bests_kind_check check (kind in ('preflop', 'postflop', 'fifty'));

create or replace function public.rangelab_submit_streak(expected_account uuid, p_kind text, p_best integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare saved integer;
begin
  if auth.uid() is null or auth.uid() is distinct from expected_account then
    raise insufficient_privilege using message = 'The active RangeLab account changed.';
  end if;
  if p_kind not in ('preflop', 'postflop', 'fifty') or p_best is null or p_best < 1 or p_best > 100000 then
    raise invalid_parameter_value using message = 'Not a streak score.';
  end if;
  insert into public.rangelab_streak_bests (account_id, kind, best, updated_at)
  values (expected_account, p_kind, p_best, now())
  on conflict (account_id, kind) do update
    set best = excluded.best, updated_at = now()
    where public.rangelab_streak_bests.best < excluded.best
  returning best into saved;
  return coalesce(saved, (select best from public.rangelab_streak_bests where account_id = expected_account and kind = p_kind));
end;
$$;
