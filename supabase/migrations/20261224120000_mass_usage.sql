-- ════════════════════════════════════════════════════════════════════════════
-- Breeze · Uso masivo: sigue rápido con muchos salones, citas y personas a la vez.
-- 1) Los permisos de citas y clientes se calculan una vez por consulta y no una vez por fila (cada quien ve lo mismo).
-- 2) Explorar recibe el catálogo ya armado por la base, completo aunque haya más de 1000 servicios.
-- 3) Índices que faltaban.
-- 4) El informe calcula una sola vez los totales de cada profesional.
-- 5) Los recordatorios se revisan cada minuto en vez de cada 5 (si la tarea ya está programada).
-- No borra datos y se puede correr más de una vez. No toca nada de WhatsApp.
-- ════════════════════════════════════════════════════════════════════════════

-- 1) ── Permisos ────────────────────────────────────────────────────────────
-- Mismas reglas que private.has_salon_role y private.has_org_role, en conjunto.
create or replace function private.my_salon_ids(p_roles public.member_role[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select s.id
    from public.memberships m
    join public.salons s on s.organization_id = m.organization_id and (m.salon_id is null or m.salon_id = s.id)
   where m.user_id = (select auth.uid()) and m.role = any (p_roles);
$$;

create or replace function private.my_org_ids(p_roles public.member_role[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.memberships m
   where m.user_id = (select auth.uid()) and m.role = any (p_roles);
$$;

-- Clientes que atiende el profesional que pregunta (tiene o tuvo una cita con él).
create or replace function private.my_served_customer_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct a.customer_id from public.appointments a
   where a.professional_id in (select private.my_professional_ids());
$$;
revoke execute on function private.my_salon_ids(public.member_role[]), private.my_org_ids(public.member_role[]), private.my_served_customer_ids() from public, anon;
grant execute on function private.my_salon_ids(public.member_role[]), private.my_org_ids(public.member_role[]), private.my_served_customer_ids() to authenticated;

alter policy "cita: dueño/admin ven las de su salón" on public.appointments
  using (salon_id in (select private.my_salon_ids('{owner,admin}')));
alter policy "reserva: dueño/admin ven las de su salón" on public.booking_groups
  using (salon_id in (select private.my_salon_ids('{owner,admin}')));
alter policy "cliente: dueño/admin ven los de su organización" on public.customers
  using (organization_id in (select private.my_org_ids('{owner,admin}')));
alter policy "cliente: el profesional ve a quien atiende" on public.customers
  using (id in (select private.my_served_customer_ids()));

-- 2) ── Catálogo ────────────────────────────────────────────────────────────
-- Solo salones publicados que pueden recibir reservas y solo columnas públicas (las mismas que ya lee un visitante).
create or replace function public.explore_salons()
returns jsonb language sql stable security definer set search_path = '' as $$
  with visible as (
    select s.id, s.slug, s.name, s.business_types, s.zone, s.cover_path, s.rating_avg, s.rating_count
      from public.salons s
     where s.is_published and private.org_can_book(s.organization_id)
  ),
  pros as (
    select p.salon_id, jsonb_agg(jsonb_build_object('id', p.id, 'public_name', p.public_name, 'color_hex', p.color_hex) order by p.sort_order, p.id) as items
      from public.professionals p join visible v on v.id = p.salon_id
     where p.is_active group by p.salon_id
  ),
  svc as (
    select x.salon_id, min(x.price_cents) as from_cents, string_agg(x.name_en || ' ' || x.name_es, ' ' order by x.name_en, x.id) as names
      from public.services x join visible v on v.id = x.salon_id
     where x.is_active group by x.salon_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', v.id, 'slug', v.slug, 'name', v.name, 'business_types', v.business_types, 'zone', v.zone, 'cover_path', v.cover_path,
           'rating_avg', v.rating_avg, 'rating_count', v.rating_count, 'from_cents', svc.from_cents, 'service_names', coalesce(svc.names, ''),
           'pros', coalesce(pros.items, '[]'::jsonb)) order by v.name, v.id), '[]'::jsonb)
    from visible v
    left join pros on pros.salon_id = v.id
    left join svc on svc.salon_id = v.id;
$$;
revoke execute on function public.explore_salons() from public;
grant execute on function public.explore_salons() to anon, authenticated;

-- 3) ── Índices ─────────────────────────────────────────────────────────────
create index if not exists professional_services_salon_idx on public.professional_services (salon_id);
-- El worker limpia los enlaces privados ya usados: sin esto recorría todos los mensajes enviados.
create index if not exists notification_jobs_link_idx on public.notification_jobs (sent_at) where link_token is not null;

-- 4) ── Informes ────────────────────────────────────────────────────────────
-- Mismas cifras. Antes los totales de cada profesional se calculaban cinco veces.
create or replace function public.staff_report(p_salon_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_salon public.salons;
  v_manager boolean := private.has_salon_role(p_salon_id, '{owner,admin}');
  v_pros uuid[];
  v_prev_from timestamptz;
  v_result jsonb;
begin
  select * into v_salon from public.salons where id = p_salon_id;
  if not found or not (v_manager or private.has_salon_role(p_salon_id, '{professional}')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '400 days' then
    raise exception 'invalid_range' using errcode = '22023';
  end if;

  -- Alcance: el dueño/administrador ve toda la sucursal; el profesional, solo lo suyo.
  if v_manager then
    select coalesce(array_agg(p.id), '{}') into v_pros from public.professionals p where p.salon_id = p_salon_id;
  else
    select coalesce(array_agg(p.id), '{}') into v_pros
      from public.professionals p where p.salon_id = p_salon_id and p.id in (select private.my_professional_ids());
  end if;
  v_prev_from := p_from - (p_to - p_from);

  v_result := jsonb_build_object(
    'current', private.report_totals(p_salon_id, p_from, p_to, v_pros),
    'previous', private.report_totals(p_salon_id, v_prev_from, p_from, v_pros),
    'by_pro', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.public_name, 'color_hex', p.color_hex,
               'revenue_cents', t.r->'revenue_cents', 'appointments', t.r->'appointments', 'occupancy_pct', t.r->'occupancy_pct')
             order by (t.r->>'revenue_cents')::bigint desc, p.public_name)
        from public.professionals p
        cross join lateral (select private.report_totals(p_salon_id, p_from, p_to, array[p.id]) as r offset 0) t -- «offset 0»: una sola vez por profesional
       where p.id = any (v_pros) and (p.is_active or (t.r->>'appointments')::int > 0)), '[]'::jsonb),
    'by_service', coalesce((
      select jsonb_agg(x order by (x->>'revenue_cents')::bigint desc)
        from (
          select jsonb_build_object('name_en', a.service_name_en, 'name_es', a.service_name_es,
                                    'appointments', count(*), 'revenue_cents', sum(a.price_cents)) as x
            from public.appointments a
           where a.salon_id = p_salon_id and a.professional_id = any (v_pros)
             and a.starts_at >= p_from and a.starts_at < p_to
             and (a.status = 'completed' or (a.status = 'booked' and a.ends_at <= now() - interval '1 hour'))
           group by a.service_name_en, a.service_name_es
           order by sum(a.price_cents) desc limit 8) s), '[]'::jsonb),
    'heatmap', coalesce((
      select jsonb_agg(jsonb_build_object('dow', h.dow, 'hour', h.hr, 'count', h.n))
        from (
          select extract(dow from (a.starts_at at time zone v_salon.timezone))::int as dow,
                 extract(hour from (a.starts_at at time zone v_salon.timezone))::int as hr,
                 count(*) as n
            from public.appointments a
           where a.salon_id = p_salon_id and a.professional_id = any (v_pros)
             and a.starts_at >= p_from and a.starts_at < p_to and a.status <> 'cancelled'
           group by 1, 2) h), '[]'::jsonb)
  );

  -- Clientes: nuevos (su primera visita atendida cae en el periodo) y que vuelven (ya habían venido antes).
  v_result := v_result || jsonb_build_object('clients', (
    with att as (
      select a.customer_id, a.starts_at
        from public.appointments a
       where a.salon_id = p_salon_id and a.professional_id = any (v_pros)
         and (a.status = 'completed' or (a.status = 'booked' and a.ends_at <= now() - interval '1 hour'))
    ),
    first_visit as (select customer_id, min(starts_at) as f from att group by customer_id),
    in_period as (select distinct customer_id from att where starts_at >= p_from and starts_at < p_to)
    select jsonb_build_object(
      'new', (select count(*) from in_period ip join first_visit fv using (customer_id) where fv.f >= p_from),
      'returning', (select count(*) from in_period ip join first_visit fv using (customer_id) where fv.f < p_from)
    )
  ));

  -- Quiénes llevan tiempo sin volver: solo dueño/administrador (nombre, nunca teléfono ni correo).
  if v_manager then
    v_result := v_result || jsonb_build_object('lapsed', coalesce((
      select jsonb_agg(l order by (l->>'last_visit') desc)
        from (
          select jsonb_build_object('customer_id', c.id, 'name', private.short_name(c.first_name, c.last_name), 'last_visit', max(a.starts_at)) as l
            from public.appointments a
            join public.customers c on c.id = a.customer_id
           where a.salon_id = p_salon_id
             and (a.status = 'completed' or (a.status = 'booked' and a.ends_at <= now() - interval '1 hour'))
             and c.first_name <> 'Deleted account'
           group by c.id, c.first_name, c.last_name
          having max(a.starts_at) < now() - interval '42 days'
             and not exists (select 1 from public.appointments f where f.customer_id = c.id and f.salon_id = p_salon_id
                                and f.status = 'booked' and f.starts_at > now())
           order by max(a.starts_at) desc limit 10) q), '[]'::jsonb));
  else
    v_result := v_result || jsonb_build_object('lapsed', null);
  end if;
  return v_result;
end;
$function$;
revoke execute on function public.staff_report(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.staff_report(uuid, timestamptz, timestamptz) to authenticated;

-- 5) ── Recordatorios ───────────────────────────────────────────────────────
-- Si se agota el cupo diario de correos, el mensaje vuelve a la cola sin gastar un intento (antes se perdía al tercero).
create or replace function public.postpone_notification_job(p_job_id uuid, p_minutes integer, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update public.notification_jobs
     set locked_until = now() + make_interval(mins => greatest(1, least(p_minutes, 1440))),
         attempts = greatest(attempts - 1, 0), error = left(p_error, 500)
   where id = p_job_id and status = 'pending';
$$;
revoke execute on function public.postpone_notification_job(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.postpone_notification_job(uuid, integer, text) to service_role;

-- La tarea programada pasa de cada 5 minutos a cada minuto (si existe).
do $$
begin
  if to_regclass('cron.job') is not null then
    execute $q$ select cron.alter_job(jobid, schedule := '* * * * *') from cron.job where jobname = 'breeze-notifications' and schedule <> '* * * * *' $q$;
  end if;
end $$;

notify pgrst, 'reload schema';
