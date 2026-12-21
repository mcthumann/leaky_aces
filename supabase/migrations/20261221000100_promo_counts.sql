-- Daily totals for the promo page: visits and taps into the trainer, by the site people came from.
-- Only totals are stored. There is no visitor id, IP address, device or time of day. Days are UTC.
-- To read them, run: select * from public.rangelab_promo_daily;

create table if not exists public.rangelab_promo_counts (
  day date not null,
  event text not null check (event in ('visit', 'play')),
  source text not null check (source ~ '^[a-z0-9][a-z0-9.-]{0,59}$'),
  total integer not null default 1 check (total > 0),
  primary key (day, event, source)
);

alter table public.rangelab_promo_counts enable row level security;
revoke all on public.rangelab_promo_counts from public, anon, authenticated;

-- The page can only add one to today's total. It cannot read anything back.
create or replace function public.rangelab_promo_count(p_event text, p_source text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  origin text := lower(coalesce(p_source, 'direct'));
begin
  if p_event is null or p_event not in ('visit', 'play') then
    raise invalid_parameter_value using message = 'Not a promo page event.';
  end if;
  if origin !~ '^[a-z0-9][a-z0-9.-]{0,59}$' then origin := 'other'; end if;
  -- Made-up sources cannot fill the table: after about 200 rows in a day, new ones share "other".
  if (select count(*) from public.rangelab_promo_counts where day = today) >= 200
    and not exists (select 1 from public.rangelab_promo_counts
      where day = today and event = p_event and source = origin) then
    origin := 'other';
  end if;
  insert into public.rangelab_promo_counts as c (day, event, source) values (today, p_event, origin)
  on conflict (day, event, source) do update set total = c.total + 1;
end;
$$;

revoke all on function public.rangelab_promo_count(text, text) from public;
grant execute on function public.rangelab_promo_count(text, text) to anon, authenticated;

create or replace view public.rangelab_promo_daily with (security_invoker = true) as
  select day, source,
    coalesce(sum(total) filter (where event = 'visit'), 0) as visits,
    coalesce(sum(total) filter (where event = 'play'), 0) as play_taps
  from public.rangelab_promo_counts
  group by day, source
  order by day desc, visits desc, source;

revoke all on public.rangelab_promo_daily from public, anon, authenticated;
