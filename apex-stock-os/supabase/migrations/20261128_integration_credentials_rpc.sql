-- Tenant-safe RPCs for storing and reading server-encrypted online store credentials
-- and updating per-account sync status without exposing plaintext secrets to the client.

create or replace function public.global_stock_upsert_integration_connection(
  target_business_id uuid,
  target_provider text,
  target_external_account_id text,
  target_display_name text,
  target_status text,
  target_scopes text[],
  target_metadata jsonb,
  target_encrypted_access_token text,
  target_encrypted_refresh_token text default null,
  target_last_error text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_provider text;
  v_account_key text;
  v_status text;
  v_account_id uuid;
begin
  if (select auth.uid()) is null
     or public.global_stock_member_role(target_business_id) not in ('owner', 'admin') then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  v_provider := lower(trim(coalesce(target_provider, '')));
  if v_provider not in ('mercadolibre', 'shopify', 'tiendanube', 'woocommerce', 'custom') then
    raise exception 'INVALID_PROVIDER';
  end if;

  v_account_key := left(trim(coalesce(target_external_account_id, '')), 200);
  if length(v_account_key) < 2 then
    raise exception 'INVALID_ACCOUNT_KEY';
  end if;

  v_status := lower(trim(coalesce(target_status, 'connected')));
  if v_status not in ('connected', 'pending_credentials', 'error', 'disconnected') then
    raise exception 'INVALID_STATUS';
  end if;

  insert into public.global_stock_integration_accounts (
    business_id,
    provider,
    external_account_id,
    display_name,
    status,
    scopes,
    last_synced_at,
    last_error,
    metadata,
    updated_at
  )
  values (
    target_business_id,
    v_provider,
    v_account_key,
    left(trim(coalesce(target_display_name, v_provider)), 120),
    v_status,
    coalesce(target_scopes, array[]::text[]),
    case when v_status = 'connected' then now() else null end,
    left(nullif(trim(coalesce(target_last_error, '')), ''), 400),
    coalesce(target_metadata, '{}'::jsonb),
    now()
  )
  on conflict (business_id, provider, external_account_id)
  do update set
    display_name = excluded.display_name,
    status = excluded.status,
    scopes = excluded.scopes,
    last_synced_at = coalesce(excluded.last_synced_at, public.global_stock_integration_accounts.last_synced_at),
    last_error = excluded.last_error,
    metadata = excluded.metadata,
    updated_at = now()
  returning id into v_account_id;

  if nullif(trim(coalesce(target_encrypted_access_token, '')), '') is not null then
    insert into public.global_stock_integration_secrets (
      business_id,
      provider,
      connection_key,
      encrypted_access_token,
      encrypted_refresh_token,
      metadata,
      updated_at
    )
    values (
      target_business_id,
      v_provider,
      v_account_key,
      target_encrypted_access_token,
      target_encrypted_refresh_token,
      coalesce(target_metadata, '{}'::jsonb),
      now()
    )
    on conflict (business_id, provider, connection_key)
    do update set
      encrypted_access_token = excluded.encrypted_access_token,
      encrypted_refresh_token = coalesce(excluded.encrypted_refresh_token, public.global_stock_integration_secrets.encrypted_refresh_token),
      metadata = excluded.metadata,
      updated_at = now();
  end if;

  insert into public.global_stock_audit_events (
    business_id, user_id, action, entity_type, entity_id, metadata
  ) values (
    target_business_id,
    (select auth.uid()),
    'integration.account_connected',
    'integration',
    v_account_id::text,
    jsonb_build_object('provider', v_provider, 'status', v_status)
  );

  return v_account_id;
end;
$$;

revoke all on function public.global_stock_upsert_integration_connection(
  uuid, text, text, text, text, text[], jsonb, text, text, text
) from public, anon;

grant execute on function public.global_stock_upsert_integration_connection(
  uuid, text, text, text, text, text[], jsonb, text, text, text
) to authenticated;

create or replace function public.global_stock_read_integration_secret_for_sync(
  target_business_id uuid,
  target_account_id uuid
)
returns table (
  account_id uuid,
  provider text,
  external_account_id text,
  display_name text,
  metadata jsonb,
  encrypted_access_token text
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if (select auth.uid()) is null
     or public.global_stock_member_role(target_business_id) not in ('owner', 'admin', 'manager', 'inventory') then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.provider,
    a.external_account_id,
    a.display_name,
    a.metadata,
    s.encrypted_access_token
  from public.global_stock_integration_accounts a
  left join public.global_stock_integration_secrets s
    on s.business_id = a.business_id
   and s.provider = a.provider
   and s.connection_key = a.external_account_id
  where a.business_id = target_business_id
    and a.id = target_account_id;
end;
$$;

revoke all on function public.global_stock_read_integration_secret_for_sync(uuid, uuid)
from public, anon;

grant execute on function public.global_stock_read_integration_secret_for_sync(uuid, uuid)
to authenticated;

create or replace function public.global_stock_record_integration_sync(
  target_business_id uuid,
  target_account_id uuid,
  target_status text,
  target_last_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status text;
begin
  if (select auth.uid()) is null
     or public.global_stock_member_role(target_business_id) not in ('owner', 'admin', 'manager', 'inventory') then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  v_status := lower(trim(coalesce(target_status, 'connected')));
  if v_status not in ('connected', 'pending_credentials', 'error', 'disconnected') then
    raise exception 'INVALID_STATUS';
  end if;

  update public.global_stock_integration_accounts
  set
    status = v_status,
    last_synced_at = case when v_status = 'connected' then now() else last_synced_at end,
    last_error = left(nullif(trim(coalesce(target_last_error, '')), ''), 400),
    updated_at = now()
  where business_id = target_business_id
    and id = target_account_id;

  return found;
end;
$$;

revoke all on function public.global_stock_record_integration_sync(uuid, uuid, text, text)
from public, anon;

grant execute on function public.global_stock_record_integration_sync(uuid, uuid, text, text)
to authenticated;
