-- Isolated storage for the existing After Dark worker's BUCKET keys.
-- Run only in a dedicated After Dark Supabase project.
create schema if not exists after_dark;
create table if not exists after_dark.objects (
  key text primary key,
  payload text not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);
revoke all on schema after_dark from public, anon, authenticated;
revoke all on after_dark.objects from public, anon, authenticated;
create or replace function after_dark.compare_and_put(
  p_key text, p_payload text, p_expected_revision bigint, p_must_not_exist boolean
) returns bigint language plpgsql security invoker set search_path = after_dark, pg_temp as $$
declare v_revision bigint;
begin
  if p_key is null or length(p_key) > 1024 or p_payload is null then
    raise exception 'Invalid object';
  end if;
  if p_must_not_exist then
    insert into after_dark.objects(key,payload) values(p_key,p_payload)
    on conflict do nothing returning revision into v_revision;
  elsif p_expected_revision is not null then
    update after_dark.objects set payload=p_payload,revision=revision+1,updated_at=now()
    where key=p_key and revision=p_expected_revision returning revision into v_revision;
  else
    insert into after_dark.objects(key,payload) values(p_key,p_payload)
    on conflict(key) do update set payload=excluded.payload,revision=after_dark.objects.revision+1,updated_at=now()
    returning revision into v_revision;
  end if;
  return v_revision;
end $$;
revoke all on function after_dark.compare_and_put(text,text,bigint,boolean) from public, anon, authenticated;
