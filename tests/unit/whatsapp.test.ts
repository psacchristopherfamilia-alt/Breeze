import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { providersFromEnv } from "@/lib/notifications/providers";
import { renderMessage } from "@/lib/notifications/templates";
import type { JobPayload } from "@/lib/notifications/types";
import { isMetaSignatureValid, metaWhatsAppProvider, parseWebhook, whatsappTemplate } from "@/lib/notifications/whatsapp";
import catalog from "@/lib/notifications/whatsapp-templates.json";
// @ts-expect-error script de Node sin tipos
import { buildTemplates } from "../../scripts/whatsapp-templates.mjs";

const TOKEN = "a".repeat(64);
const job = (over: Partial<JobPayload> = {}): JobPayload => ({
  job_id: "j1", kind: "confirmation", channel: "whatsapp", locale: "es", attempts: 1, link_token: TOKEN, whatsapp_allowed: true,
  customer: { first_name: "Ashley", phone: "+16495550001", email: null, whatsapp_opt_in: true },
  salon: { name: "Coral Barber", slug: "coral-barber", phone: "+16490000101", address: "Grace Bay Rd", cancellation_window_hours: 24 },
  items: [{ service_name_en: "Classic cut", service_name_es: "Corte clásico", starts_at: "2026-11-11T15:00:00Z", ends_at: "2026-11-11T15:30:00Z", professional: "Carlos M." }],
  ...over,
});
const holes = (s: string) => new Set(s.match(/\{\{\d+\}\}/g) ?? []).size;

describe("plantillas de WhatsApp", () => {
  it("cada mensaje rellena exactamente los huecos de su plantilla, en los dos idiomas", () => {
    for (const kind of ["confirmation", "reminder", "reschedule", "cancellation"] as const) {
      for (const locale of ["en", "es"] as const) {
        const t = whatsappTemplate(job({ kind, locale }), "https://breeze.tc/");
        expect(t.name).toBe(catalog.templates[kind].name);
        expect(t.language).toBe(locale);
        expect(t.params).toHaveLength(holes(catalog.templates[kind][locale].body));
      }
    }
  });

  it("hora de TCI, servicio en el idioma del cliente y su enlace privado en el botón", () => {
    const t = whatsappTemplate(job(), "https://breeze.tc");
    expect(t.params).toEqual(["Ashley", "Coral Barber", expect.stringContaining("10:00 AM"), "Corte clásico con Carlos M.", "Grace Bay Rd", "+16490000101"]);
    expect(t.buttonPath).toBe(`b/${TOKEN}`);
  });

  it("varios servicios en una sola línea; sin saltos ni huecos vacíos (Meta los rechaza)", () => {
    const items = [...job().items, { ...job().items[0], service_name_es: "Barba\n  larga", starts_at: "2026-11-11T15:40:00Z" }];
    const t = whatsappTemplate(job({ items, salon: { ...job().salon, address: null, phone: null } }), "https://breeze.tc");
    expect(t.params[3]).toBe("10:00 AM Corte clásico con Carlos M. · 10:40 AM Barba larga con Carlos M.");
    expect(t.params[5]).toBe("https://breeze.tc/s/coral-barber");
    expect(t.params.every((p) => p.length > 0 && !/[\n\t]|\s{2}/.test(p))).toBe(true);
  });

  it("botón: con cuenta va a sus citas; una cancelación, a la página del salón y nunca al enlace privado", () => {
    expect(whatsappTemplate(job({ link_token: null }), "https://x").buttonPath).toBe("me");
    expect(whatsappTemplate(job({ kind: "cancellation" }), "https://x").buttonPath).toBe("s/coral-barber");
  });

  it("lo que se registra en Meta respeta sus límites", () => {
    const all = buildTemplates("https://breeze.tc") as { language: string; category: string; components: { type: string; text?: string; example?: { body_text: string[][] }; buttons?: { text: string; url: string; example: string[] }[] }[] }[];
    expect(all).toHaveLength(8);
    for (const t of all) {
      const [body, footer, buttons] = t.components;
      expect(t.category).toBe("UTILITY");
      expect(body.text!.length).toBeLessThanOrEqual(1024);
      expect(body.text).not.toMatch(/^\{\{|\}\}$/);
      expect(body.example!.body_text[0]).toHaveLength(holes(body.text!));
      expect(footer.text!.length).toBeLessThanOrEqual(60);
      expect(buttons.buttons![0].text.length).toBeLessThanOrEqual(25);
      expect(buttons.buttons![0].url).toBe("https://breeze.tc/{{1}}");
    }
  });
});

describe("envío por Meta (HTTP simulado)", () => {
  it("manda la plantilla con el número sin «+» y devuelve el id", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] })));
    const p = metaWhatsAppProvider("tok", "555", "v26.0", f as unknown as typeof fetch);
    expect(await p.send("+16495550001", renderMessage(job(), "https://breeze.tc"))).toEqual({ id: "wamid.1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v26.0/555/messages");
    const b = JSON.parse(init.body as string);
    expect(b).toMatchObject({ messaging_product: "whatsapp", to: "16495550001", type: "template", template: { name: "breeze_confirmation_v1", language: { code: "es" } } });
    expect(b.template.components[0].parameters).toHaveLength(6);
    expect(b.template.components[1]).toEqual({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `b/${TOKEN}` }] });
  });

  it("un rechazo de Meta es una excepción (y se cae al correo)", async () => {
    const f = vi.fn(async () => new Response("bad", { status: 400 }));
    await expect(metaWhatsAppProvider("t", "5", undefined, f as unknown as typeof fetch).send("+1", renderMessage(job(), "https://x"))).rejects.toThrow("meta 400");
  });

  it("APAGADO por defecto: con las claves puestas pero sin el interruptor no se activa", () => {
    const keys = { NOTIFICATIONS_PROVIDER: "live", WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "5", WHATSAPP_APP_SECRET: "s" };
    expect(providersFromEnv(keys).whatsapp).toBeUndefined();
    expect(providersFromEnv({ ...keys, NEXT_PUBLIC_WHATSAPP_REMINDERS: "on" }).whatsapp?.name).toBe("meta");
    expect(providersFromEnv({ ...keys, NEXT_PUBLIC_WHATSAPP_REMINDERS: "on", WHATSAPP_APP_SECRET: "" }).whatsapp).toBeUndefined();
  });
});

const hook = (value: object, id = "555") => ({ entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: id }, ...value } }] }] });
const msg = (body: string) => hook({ messages: [{ from: "16495550001", type: "text", text: { body } }] });

describe("avisos de Meta", () => {
  it("solo acepta la firma correcta", () => {
    const good = `sha256=${createHmac("sha256", "s").update("{}").digest("hex")}`;
    expect(isMetaSignatureValid("{}", good, "s")).toBe(true);
    expect(isMetaSignatureValid("{ }", good, "s")).toBe(false);
    expect(isMetaSignatureValid("{}", null, "s")).toBe(false);
    expect(isMetaSignatureValid("{}", good, undefined)).toBe(false);
  });

  it("lee fallos y entregas, e ignora otros números y formas raras", () => {
    const s = { statuses: [{ id: "wamid.1", status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] }] };
    expect(parseWebhook(hook(s), "555").statuses).toEqual([{ id: "wamid.1", status: "failed", error: "131026 Message undeliverable" }]);
    expect(parseWebhook(hook(s, "999"), "555").statuses).toEqual([]);
    for (const bad of [null, 1, {}, { entry: 1 }, { entry: [{}] }]) expect(parseWebhook(bad, "555")).toEqual({ statuses: [], optOuts: [] });
  });

  it("STOP y parecidos retiran el permiso; «cancel» o una frase normal, no", () => {
    for (const w of ["STOP", " stop. ", "Baja", "parar"]) expect(parseWebhook(msg(w), "555").optOuts).toEqual(["16495550001"]);
    for (const w of ["cancel", "cancelar", "Don't stop, see you!", "ok"]) expect(parseWebhook(msg(w), "555").optOuts).toEqual([]);
  });
});

describe("ruta del webhook", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); vi.doUnmock("@/lib/supabase/admin"); });
  const load = async (on: boolean, rpc = vi.fn(async (_n: string, _a: object): Promise<{ data: unknown; error: unknown }> => ({ data: "requeued", error: null }))) => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_WHATSAPP_REMINDERS", on ? "on" : "");
    vi.stubEnv("WHATSAPP_APP_SECRET", "s"); vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "v"); vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "555");
    vi.doMock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
    const { NextRequest } = await import("next/server");
    const route = await import("@/app/api/whatsapp/webhook/route");
    const post = (body: object, sig?: string) => {
      const raw = JSON.stringify(body);
      return route.POST(new NextRequest("https://x/api/whatsapp/webhook", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig ?? `sha256=${createHmac("sha256", "s").update(raw).digest("hex")}` } }));
    };
    const get = (q: string) => route.GET(new NextRequest(`https://x/api/whatsapp/webhook?${q}`));
    return { rpc, post, get };
  };

  it("apagada responde 404 y no toca nada", async () => {
    const { post, get, rpc } = await load(false);
    expect((await post(msg("STOP"))).status).toBe(404);
    expect((await get("hub.mode=subscribe&hub.verify_token=v&hub.challenge=9")).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("verificación, firma falsa, baja y reintento si la base falla", async () => {
    const on = await load(true);
    const r = await on.get("hub.mode=subscribe&hub.verify_token=v&hub.challenge=9");
    expect([r.status, await r.text()]).toEqual([200, "9"]);
    expect((await on.get("hub.mode=subscribe&hub.verify_token=no&hub.challenge=9")).status).toBe(403);
    expect((await on.post(msg("STOP"), "sha256=00")).status).toBe(401);
    expect(on.rpc).not.toHaveBeenCalled();
    expect((await on.post(msg("STOP"))).status).toBe(200);
    expect(on.rpc).toHaveBeenCalledWith("whatsapp_opt_out", { p_phone: "16495550001" });
    const down = await load(true, vi.fn(async () => ({ data: null, error: { message: "x" } })));
    expect((await down.post(msg("STOP"))).status).toBe(500);
  });
});
