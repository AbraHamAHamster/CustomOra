-- Only the launch function can access private preparations. Never expose this table to clients.
create table public.customora_jobs (
  id uuid primary key,
  creator text not null,
  mint text not null unique,
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  body jsonb not null default '{"phase":"uploading"}',
  receipt jsonb,
  check (receipt is null or (receipt->>'mint' = mint and receipt->>'status' = 'finalized'))
);
create unique index customora_final_signature on public.customora_jobs ((receipt->>'signature')) where receipt is not null;
create index customora_activity on public.customora_jobs (created_at);
create index customora_unsettled on public.customora_jobs (checked_at) where body->>'phase'='pending';
alter table public.customora_jobs enable row level security;
revoke all on public.customora_jobs from public, anon, authenticated;

create function public.customora_store(op text, job_id uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if op='claim' then
    perform pg_advisory_xact_lock(793420582);
    if (select count(*) from public.customora_jobs where creator=payload->>'creator' and created_at>now()-interval '10 minutes') >= 4
      or (select count(*) from public.customora_jobs where created_at>now()-interval '1 hour') >= 120 then
      return '{"limited":true}';
    end if;
    insert into public.customora_jobs (id,creator,mint) values (job_id,payload->>'creator',payload->>'mint')
    on conflict do nothing returning '{"claimed":true}'::jsonb into result;
  elsif op='get' then
    select jsonb_build_object('revision',revision,'body',body) into result from public.customora_jobs where id=job_id;
  elsif op='save' then
    update public.customora_jobs set revision=revision+1, body=payload->'body', checked_at=now(),
      receipt=payload->'receipt' where id=job_id and receipt is null and revision=(payload->>'revision')::integer
      returning jsonb_build_object('revision',revision) into result;
  elsif op='list' then
    select coalesce(jsonb_agg(receipt order by created_at desc),'[]'::jsonb) into result from public.customora_jobs where receipt is not null;
  elsif op='due' then
    update public.customora_jobs set checked_at=now() where id=(
      select id from public.customora_jobs where body->>'phase'='pending' and checked_at < now()-interval '25 seconds'
      order by checked_at limit 1 for update skip locked
    ) returning jsonb_build_object('id',id) into result;
  else
    raise exception 'Unknown operation';
  end if;
  return result;
end;
$$;
revoke all on function public.customora_store(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.customora_store(text,uuid,jsonb) to service_role;
