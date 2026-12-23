-- ════════════════════════════════════════════════════════════════════════════
-- Breeze · Recordatorios por WhatsApp (API oficial de Meta) — preparado, APAGADO
--   · Solo planes con WhatsApp y hasta su cupo del mes; pasado el cupo se sigue por correo.
--   · Meta responde «aceptado» aunque el número no tenga WhatsApp y avisa del fallo después
--     (webhook). whatsapp_delivery() devuelve entonces el mensaje a la cola para que salga por correo.
--   · whatsapp_opt_out(): el cliente responde STOP y deja de recibirlos en todos los salones.
-- No cambia nada mientras NEXT_PUBLIC_WHATSAPP_REMINDERS no esté en «on».
-- ════════════════════════════════════════════════════════════════════════════

alter table public.notification_jobs
  add column whatsapp_error text,          -- por qué no llegó por WhatsApp (y se pasó a otro canal)
  add column delivered_at timestamptz;     -- Meta confirmó la entrega

create unique index notification_jobs_meta_msg_idx on public.notification_jobs (provider_message_id) where provider = 'meta';
create index notification_jobs_meta_usage_idx on public.notification_jobs (salon_id, sent_at) where provider = 'meta';

-- ─── Cupo del plan ─────────────────────────────────────────────────────────

-- Mensajes de WhatsApp enviados este mes (hora de Turks and Caicos) por todas las sucursales del negocio.
create or replace function private.org_whatsapp_used(p_org uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
    from public.notification_jobs j join public.salons s on s.id = j.salon_id
   where s.organization_id = p_org and j.provider = 'meta' and j.status = 'sent'
     and j.sent_at >= date_trunc('month', now() at time zone 'America/Grand_Turk') at time zone 'America/Grand_Turk';
$$;

-- ¿El plan del negocio incluye WhatsApp y está al día?
create or replace function private.org_has_whatsapp(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.org_can_book(p_org) and coalesce((
    select (p.features ->> 'whatsapp')::boolean and p.message_quota > 0
      from public.subscriptions s join public.plans p on p.code = s.plan_code
     where s.organization_id = p_org
  ), false);
$$;

-- Lo que ve la página de reserva: si se ofrece la casilla de WhatsApp en este salón.
create or replace function public.salon_sends_whatsapp(p_salon_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select s.is_published and private.org_has_whatsapp(s.organization_id) from public.salons s where s.id = p_salon_id
  ), false);
$$;

-- ─── Consentimiento de quien reserva con cuenta ────────────────────────────
-- Igual que el invitado: vale lo que marque en cada reserva. Si no se envía la clave, no se toca.
create or replace function private.resolve_customer(p_org uuid, p_guest jsonb)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
  v_customer public.customers;
  v_phone text;
  v_first text;
  v_last text;
begin
  if v_user is not null then
    select * into v_customer from public.customers where organization_id = p_org and user_id = v_user;
    if found then
      if p_guest ? 'whatsapp_opt_in' and v_customer.whatsapp_opt_in is distinct from coalesce((p_guest ->> 'whatsapp_opt_in')::boolean, false) then
        update public.customers set whatsapp_opt_in = coalesce((p_guest ->> 'whatsapp_opt_in')::boolean, false)
         where id = v_customer.id returning * into v_customer;
      end if;
      return v_customer;
    end if;
    select * into v_profile from public.profiles where id = v_user;
    v_phone := coalesce(v_profile.phone, private.normalize_phone(p_guest ->> 'phone'));
    if v_phone is null then
      raise exception 'phone_required' using errcode = 'P0001';
    end if;
    v_first := coalesce(nullif(split_part(btrim(v_profile.full_name), ' ', 1), ''), nullif(btrim(p_guest ->> 'first_name'), ''));
    v_last := coalesce(nullif(btrim(substr(btrim(v_profile.full_name), length(split_part(btrim(v_profile.full_name), ' ', 1)) + 1)), ''),
                       btrim(coalesce(p_guest ->> 'last_name', '')));
    if v_first is null then
      raise exception 'name_required' using errcode = 'P0001';
    end if;
    insert into public.customers (organization_id, user_id, first_name, last_name, phone, email, locale, whatsapp_opt_in)
    values (p_org, v_user, v_first, v_last, v_phone, v_profile.email, v_profile.locale,
            coalesce((p_guest ->> 'whatsapp_opt_in')::boolean, false))
    returning * into v_customer;
    return v_customer;
  end if;

  -- Invitado (turista sin cuenta)
  v_first := nullif(btrim(p_guest ->> 'first_name'), '');
  v_phone := private.normalize_phone(p_guest ->> 'phone');
  if v_first is null then
    raise exception 'name_required' using errcode = 'P0001';
  end if;
  if v_phone is null then
    raise exception 'phone_required' using errcode = 'P0001';
  end if;
  select * into v_customer from public.customers
   where organization_id = p_org and user_id is null and phone = v_phone
   order by created_at limit 1;
  if found then
    update public.customers
       set email = coalesce(nullif(lower(btrim(p_guest ->> 'email')), '')::extensions.citext, email),
           locale = case when p_guest ->> 'locale' in ('en', 'es') then (p_guest ->> 'locale')::public.app_locale else locale end,
           whatsapp_opt_in = coalesce((p_guest ->> 'whatsapp_opt_in')::boolean, whatsapp_opt_in)
     where id = v_customer.id
    returning * into v_customer;
    return v_customer;
  end if;
  insert into public.customers (organization_id, first_name, last_name, phone, email, locale, whatsapp_opt_in)
  values (p_org, v_first, btrim(coalesce(p_guest ->> 'last_name', '')), v_phone,
          nullif(lower(btrim(p_guest ->> 'email')), ''),
          case when p_guest ->> 'locale' = 'es' then 'es'::public.app_locale else 'en'::public.app_locale end,
          coalesce((p_guest ->> 'whatsapp_opt_in')::boolean, false))
  returning * into v_customer;
  return v_customer;
end;
$$;

-- ─── Worker ────────────────────────────────────────────────────────────────

-- Igual que antes + 'whatsapp_allowed' en cada trabajo (consentimiento, plan, cupo del mes y que
-- este mismo mensaje no haya fallado ya por WhatsApp).
create or replace function public.claim_notification_jobs(p_limit integer default 25)
returns setof jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
  v_customer public.customers;
  v_salon public.salons;
  v_items jsonb;
  v_reserved jsonb := '{}'; -- cupo ya prometido en este mismo lote, por negocio
  v_org text;
  v_quota integer;
  v_wa boolean;
begin
  -- El enlace privado se conserva hasta que Meta confirma la entrega; como mucho, un día.
  update public.notification_jobs set link_token = null
   where status = 'sent' and link_token is not null and sent_at < now() - interval '1 day';

  for v_job in
    with due as (
      select id from public.notification_jobs
       where status = 'pending' and scheduled_for <= now()
         and (locked_until is null or locked_until < now())
       order by scheduled_for
       limit greatest(1, least(p_limit, 100))
       for update skip locked
    )
    update public.notification_jobs j
       set locked_until = now() + interval '2 minutes', attempts = j.attempts + 1
      from due where j.id = due.id
    returning j.*
  loop
    -- Recordatorio de una reserva que ya no está activa o ya pasó → no se envía.
    if v_job.kind <> 'cancellation' and not exists (
      select 1 from public.appointments
       where booking_group_id = v_job.booking_group_id and status = 'booked' and starts_at > now()
    ) then
      update public.notification_jobs set status = 'skipped', link_token = null, locked_until = null where id = v_job.id;
      continue;
    end if;

    select c.* into v_customer
      from public.customers c join public.booking_groups bg on bg.customer_id = c.id
     where bg.id = v_job.booking_group_id;
    select * into v_salon from public.salons where id = v_job.salon_id;
    select coalesce(jsonb_agg(jsonb_build_object(
             'service_name_en', a.service_name_en, 'service_name_es', a.service_name_es,
             'starts_at', a.starts_at, 'ends_at', a.ends_at, 'professional', p.public_name)
           order by a.starts_at), '[]'::jsonb)
      into v_items
      from public.appointments a join public.professionals p on p.id = a.professional_id
     where a.booking_group_id = v_job.booking_group_id
       and (a.status = 'booked' or (v_job.kind = 'cancellation' and a.status = 'cancelled'));

    v_wa := false;
    if v_customer.whatsapp_opt_in and v_job.whatsapp_error is null and private.org_has_whatsapp(v_salon.organization_id) then
      v_org := v_salon.organization_id::text;
      select p.message_quota into v_quota
        from public.subscriptions s join public.plans p on p.code = s.plan_code
       where s.organization_id = v_salon.organization_id;
      if private.org_whatsapp_used(v_salon.organization_id) + coalesce((v_reserved ->> v_org)::integer, 0) < v_quota then
        v_wa := true;
        v_reserved := jsonb_set(v_reserved, array[v_org], to_jsonb(coalesce((v_reserved ->> v_org)::integer, 0) + 1));
      end if;
    end if;

    return next jsonb_build_object(
      'job_id', v_job.id,
      'kind', v_job.kind,
      'channel', v_job.channel,
      'locale', v_job.locale,
      'attempts', v_job.attempts,
      'link_token', v_job.link_token,
      'whatsapp_allowed', v_wa,
      'customer', jsonb_build_object('first_name', v_customer.first_name, 'phone', v_customer.phone,
                                     'email', v_customer.email, 'whatsapp_opt_in', v_customer.whatsapp_opt_in),
      'salon', jsonb_build_object('name', v_salon.name, 'slug', v_salon.slug, 'phone', v_salon.phone,
                                  'address', v_salon.address, 'cancellation_window_hours', v_salon.cancellation_window_hours),
      'items', v_items
    );
  end loop;
end;
$$;

-- Igual que antes, salvo que con Meta el enlace privado se guarda hasta saber si el mensaje llegó.
create or replace function public.complete_notification_job(
  p_job_id uuid,
  p_ok boolean,
  p_channel public.notification_channel default null,
  p_provider text default null,
  p_provider_message_id text default null,
  p_error text default null
)
returns public.notification_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
begin
  select * into v_job from public.notification_jobs where id = p_job_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_ok then
    update public.notification_jobs
       set status = 'sent', sent_at = now(), channel = coalesce(p_channel, channel), provider = p_provider,
           provider_message_id = p_provider_message_id, error = null, locked_until = null,
           link_token = case when p_provider = 'meta' then link_token end
     where id = p_job_id;
    return 'sent';
  end if;
  if p_error = 'no_channel_available' then
    update public.notification_jobs
       set status = 'skipped', error = 'no_channel_available', link_token = null, locked_until = null
     where id = p_job_id;
    return 'skipped';
  end if;
  if v_job.attempts >= 3 then
    update public.notification_jobs
       set status = 'failed', error = left(p_error, 500), link_token = null, locked_until = null, provider = p_provider
     where id = p_job_id;
    return 'failed';
  end if;
  update public.notification_jobs
     set error = left(p_error, 500), provider = p_provider,
         locked_until = now() + make_interval(mins => 5 * v_job.attempts) -- reintento: 5, 10 min…
   where id = p_job_id;
  return 'pending';
end;
$$;

-- ─── Lo que cuenta Meta después (webhook) ──────────────────────────────────

-- 'delivered' | 'requeued' (falló: saldrá por otro canal) | 'ignored' (repetido) | 'unknown' (no es nuestro).
create or replace function public.whatsapp_delivery(p_message_id text, p_status text, p_error text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.notification_jobs;
begin
  select * into v_job from public.notification_jobs
   where provider = 'meta' and provider_message_id = p_message_id for update;
  if not found then
    return 'unknown';
  end if;
  if p_status in ('delivered', 'read') then
    update public.notification_jobs
       set delivered_at = coalesce(delivered_at, now()), link_token = null
     where id = v_job.id;
    return 'delivered';
  end if;
  if p_status = 'failed' and v_job.status = 'sent' and v_job.delivered_at is null then
    update public.notification_jobs
       set status = 'pending', channel = 'email', provider = null, provider_message_id = null, sent_at = null,
           attempts = 0, locked_until = null, whatsapp_error = left(coalesce(nullif(p_error, ''), 'failed'), 500)
     where id = v_job.id;
    return 'requeued';
  end if;
  return 'ignored';
end;
$$;

-- El cliente respondió STOP: se retira su permiso en todos los salones. Devuelve cuántas fichas cambió.
create or replace function public.whatsapp_opt_out(p_phone text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.customers set whatsapp_opt_in = false
   where phone = private.normalize_phone('+' || ltrim(btrim(p_phone), '+')) and whatsapp_opt_in;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function public.salon_sends_whatsapp(uuid) from public;
grant execute on function public.salon_sends_whatsapp(uuid) to anon, authenticated;
revoke execute on function public.whatsapp_delivery(text, text, text) from public, anon, authenticated;
revoke execute on function public.whatsapp_opt_out(text) from public, anon, authenticated;
grant execute on function public.whatsapp_delivery(text, text, text) to service_role;
grant execute on function public.whatsapp_opt_out(text) to service_role;
revoke execute on function private.org_whatsapp_used(uuid) from public;
revoke execute on function private.org_has_whatsapp(uuid) from public;
revoke execute on function private.resolve_customer(uuid, jsonb) from public;
revoke execute on function public.claim_notification_jobs(integer) from public, anon, authenticated;
revoke execute on function public.complete_notification_job(uuid, boolean, public.notification_channel, text, text, text) from public, anon, authenticated;
grant execute on function public.claim_notification_jobs(integer) to service_role;
grant execute on function public.complete_notification_job(uuid, boolean, public.notification_channel, text, text, text) to service_role;
