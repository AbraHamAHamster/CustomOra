-- Fixed token profiles are written once, only after a signed launch request.
-- No bucket, generic file upload or direct client access.
create table public.customora_profiles (
  mint text primary key references public.customora_jobs(mint),
  metadata jsonb not null check(jsonb_typeof(metadata)='object' and octet_length(metadata::text)<8192),
  logo_png text not null check(length(logo_png) between 40 and 360000 and logo_png like 'iVBORw0KGgo%'),
  created_at timestamptz not null default now()
);
alter table public.customora_profiles enable row level security;
revoke all on public.customora_profiles from public, anon, authenticated, service_role;
grant select,insert on public.customora_profiles to service_role;
