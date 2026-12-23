/** Recordatorios por WhatsApp: plan, cupo, respaldo por correo y baja con STOP. */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { addDaysKey, atLocal, localDateKey, weekdayOf } from "../../src/lib/time";
import { ID, anon, asSuperuser, attempt, makePool, serviceRole, switchTo, user } from "./support/db";

const pool = makePool();
afterAll(() => pool.end());
let day = addDaysKey(localDateKey(new Date()), 3);
while (weekdayOf(day) !== 3) day = addDaysKey(day, 1);

let c: pg.PoolClient;
const plan = (code: string) => c.query(
  `insert into public.subscriptions (organization_id, plan_code, status, trial_ends_at) values ($1, $2, 'trialing', now() + interval '10 days')
   on conflict (organization_id) do update set plan_code = $2, status = 'trialing', trial_ends_at = excluded.trial_ends_at`, [ID.orgA, code]);
beforeEach(async () => {
  c = await pool.connect();
  await c.query("begin");
  await plan("studio");
  await c.query("delete from public.working_hours where professional_id = $1", [ID.carlos]);
  await c.query("insert into public.working_hours (professional_id, weekday, start_time, end_time) select $1, d, '09:00', '18:00' from generate_series(1, 6) d", [ID.carlos]);
  await c.query("update public.salons set is_published = true, reminder_offsets_min = '{}' where id = $1", [ID.salonA1]);
});
afterEach(async () => { await c.query("rollback"); c.release(); });

const book = async (hhmm = "10:00", over: object = {}) => {
  await switchTo(c, anon);
  const g = { first_name: "Ashley", last_name: "Taylor", phone: "649 555 0001", email: "ashley@example.com", locale: "en", whatsapp_opt_in: true, ...over };
  const r = (await c.query("select public.book_appointment($1, $2::jsonb, $3, $4::jsonb) as r", [ID.salonA1, JSON.stringify([{ service_id: ID.cutA1, professional_id: ID.carlos }]), atLocal(day, hhmm).toISOString(), JSON.stringify(g)])).rows[0].r;
  await c.query("select public.attach_guest_link($1)", [r.guest_token]);
  return r as { booking_group_id: string; guest_token: string };
};
const claim = async () => { await switchTo(c, serviceRole); return (await c.query("select public.claim_notification_jobs(10) as j")).rows.map((x) => x.j); };
const sent = (id: string, msg = "wamid.1") => c.query("select public.complete_notification_job($1, true, 'whatsapp', 'meta', $2)", [id, msg]);
const delivery = async (status: string, msg = "wamid.1") => (await c.query("select public.whatsapp_delivery($1, $2, 'boom') as r", [msg, status])).rows[0].r;
const row = async (id: string) => { await asSuperuser(c); return (await c.query("select status, channel, link_token, whatsapp_error from public.notification_jobs where id = $1", [id])).rows[0]; };

describe("cuándo se permite WhatsApp", () => {
  it("con consentimiento y plan Studio sí; sin consentimiento o con plan Solo, no", async () => {
    await book();
    expect((await claim())[0].whatsapp_allowed).toBe(true);
    await book("11:00", { phone: "649 555 0002", whatsapp_opt_in: false });
    expect((await claim())[0].whatsapp_allowed).toBe(false);
    await asSuperuser(c); await plan("solo");
    await book("12:00", { phone: "649 555 0003" });
    expect((await claim())[0].whatsapp_allowed).toBe(false);
  });

  it("el cupo del mes corta, también dentro de un mismo lote, y no cuenta los del mes pasado", async () => {
    await c.query("update public.plans set message_quota = 1 where code = 'studio'");
    await book("10:00"); await book("11:00", { phone: "649 555 0002" });
    const jobs = await claim();
    expect(jobs.map((j) => j.whatsapp_allowed).sort()).toEqual([false, true]);
    await sent(jobs.find((j) => j.whatsapp_allowed).job_id);
    await book("12:00", { phone: "649 555 0003" });
    expect((await claim())[0].whatsapp_allowed).toBe(false);
    await asSuperuser(c);
    await c.query("update public.notification_jobs set sent_at = now() - interval '32 days' where provider = 'meta'");
    await book("13:00", { phone: "649 555 0004" });
    expect((await claim())[0].whatsapp_allowed).toBe(true);
  });

  it("la página de reserva sabe si el salón ofrece WhatsApp", async () => {
    const ask = async () => { await switchTo(c, anon); return (await c.query("select public.salon_sends_whatsapp($1) as r", [ID.salonA1])).rows[0].r; };
    expect(await ask()).toBe(true);
    await asSuperuser(c); await plan("solo");
    expect(await ask()).toBe(false);
    await asSuperuser(c); await plan("studio");
    await c.query("update public.subscriptions set status = 'suspended' where organization_id = $1", [ID.orgA]);
    expect(await ask()).toBe(false);
  });
});

describe("respaldo si WhatsApp no llega", () => {
  it("el fallo devuelve el mensaje a la cola, sale por correo con su enlace y no repite WhatsApp", async () => {
    const r = await book();
    const [j] = await claim();
    await sent(j.job_id);
    expect(await delivery("failed")).toBe("requeued");
    expect(await delivery("failed")).toBe("unknown"); // aviso repetido: no se duplica
    const [again] = await claim();
    expect(again).toMatchObject({ job_id: j.job_id, channel: "email", whatsapp_allowed: false, link_token: r.guest_token, attempts: 1 });
    await c.query("select public.complete_notification_job($1, true, 'email', 'resend', 'em_1')", [j.job_id]);
    expect(await row(j.job_id)).toEqual({ status: "sent", channel: "email", link_token: null, whatsapp_error: "boom" });
  });

  it("al entregarse se borra el enlace privado, y un fallo posterior ya no reenvía", async () => {
    await book();
    const [j] = await claim();
    await sent(j.job_id);
    expect(await delivery("delivered")).toBe("delivered");
    expect(await delivery("failed")).toBe("ignored");
    expect(await row(j.job_id)).toMatchObject({ status: "sent", link_token: null });
  });

  it("si Meta nunca confirma, el enlace privado se borra al día siguiente", async () => {
    await book();
    const [j] = await claim();
    await sent(j.job_id);
    expect((await row(j.job_id)).link_token).not.toBeNull();
    await c.query("update public.notification_jobs set sent_at = now() - interval '25 hours' where id = $1", [j.job_id]);
    await claim();
    expect((await row(j.job_id)).link_token).toBeNull();
  });
});

describe("permiso del cliente", () => {
  it("STOP lo retira y los mensajes pendientes dejan de ir por WhatsApp", async () => {
    await book();
    await switchTo(c, serviceRole);
    expect((await c.query("select public.whatsapp_opt_out('16495550001') as n")).rows[0].n).toBe(1);
    expect((await claim())[0].whatsapp_allowed).toBe(false);
  });

  it("quien reserva con cuenta decide en cada reserva; sin la clave no se toca", async () => {
    const optIn = async () => { await asSuperuser(c); return (await c.query("select whatsapp_opt_in as w from public.customers where user_id = $1 and organization_id = $2", [ID.juanUser, ID.orgA])).rows[0]?.w; };
    const go = async (hhmm: string, guest: object | null) => {
      await switchTo(c, user(ID.juanUser));
      await c.query("select public.book_appointment($1, $2::jsonb, $3, $4::jsonb)", [ID.salonA1, JSON.stringify([{ service_id: ID.cutA1, professional_id: ID.carlos }]), atLocal(day, hhmm).toISOString(), guest && JSON.stringify(guest)]);
    };
    await go("10:00", { whatsapp_opt_in: true });
    expect(await optIn()).toBe(true);
    await go("11:00", null);
    expect(await optIn()).toBe(true);
    await go("12:00", { whatsapp_opt_in: false });
    expect(await optIn()).toBe(false);
  });

  it("nadie salvo el servidor puede marcar entregas ni dar de baja a otros", async () => {
    for (const who of [anon, user(ID.ownerA), user(ID.juanUser)]) {
      await switchTo(c, who);
      expect(await attempt(c, () => c.query("select public.whatsapp_delivery('x', 'failed')"))).toBe("42501");
      expect(await attempt(c, () => c.query("select public.whatsapp_opt_out('16495550001')"))).toBe("42501");
      expect(await attempt(c, () => c.query("select private.org_whatsapp_used($1)", [ID.orgA]))).toBe("42501");
    }
  });
});
