-- «Үнем» ЖИ-проксиінің күндік санауышы. Supabase → SQL Editor ішінде бір рет іске қосыңыз.
create table if not exists public.unem_ai_usage (
  day date not null,
  k text not null,
  n int not null default 0,
  primary key (day, k)
);
alter table public.unem_ai_usage enable row level security;  -- саясат жоқ: тек edge function (service role) жаза алады

create or replace function public.unem_ai_hit(p_k text)
returns int language plpgsql security definer set search_path = public as $$
declare r int;
begin
  insert into public.unem_ai_usage(day, k, n) values ((now() at time zone 'Asia/Almaty')::date, p_k, 1)
  on conflict (day, k) do update set n = public.unem_ai_usage.n + 1 returning n into r;
  return r;
end $$;
revoke all on function public.unem_ai_hit(text) from public, anon, authenticated;
