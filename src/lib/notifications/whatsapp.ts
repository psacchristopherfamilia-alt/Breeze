import { createHmac, timingSafeEqual } from "node:crypto";
import { formatLiveWhen, formatTime } from "../time";
import type { JobPayload, Provider, WhatsAppTemplate } from "./types";
import catalog from "./whatsapp-templates.json";

/**
 * WhatsApp con la API oficial de Meta (Cloud API), sin intermediarios ni SDK.
 * Un recordatorio lo inicia el negocio, así que Meta exige una PLANTILLA aprobada: aquí solo se
 * rellenan sus huecos. Los textos viven en whatsapp-templates.json (los registra scripts/whatsapp-templates.mjs).
 */
export const DEFAULT_GRAPH_VERSION = "v26.0";

/** Meta rechaza saltos de línea, tabuladores y espacios seguidos dentro de un hueco, y los huecos vacíos. */
const clean = (s: string, max = 200) => {
  const v = s.replace(/\s+/g, " ").trim();
  return v.length > max ? `${v.slice(0, max - 1)}…` : v;
};

export function whatsappTemplate(job: JobPayload, appUrl: string): WhatsAppTemplate {
  const L = job.locale === "es" ? "es" : "en";
  const base = appUrl.replace(/\/$/, "");
  const salonPath = `s/${job.salon.slug}`;
  const several = job.items.length > 1;
  const services = job.items
    .map((i) => {
      const s = `${L === "es" ? i.service_name_es : i.service_name_en} ${L === "es" ? "con" : "with"} ${i.professional}`;
      return several ? `${formatTime(new Date(i.starts_at))} ${s}` : s;
    })
    .join(" · ");
  const when = job.items[0] ? formatLiveWhen(new Date(job.items[0].starts_at), L) : "—";
  const contact = job.salon.phone || `${base}/${salonPath}`;
  const params = [job.customer.first_name, job.salon.name, when, services || "—"];
  if (job.kind !== "cancellation") params.push(job.salon.address || job.salon.name);
  params.push(contact);

  return {
    name: catalog.templates[job.kind].name,
    language: L,
    params: params.map((p) => clean(p) || "—"),
    // Botón: https://<app>/{{1}} → el enlace privado del invitado, sus citas o la página del salón.
    buttonPath: job.kind === "cancellation" ? salonPath : job.link_token ? `b/${job.link_token}` : "me",
  };
}

export function metaWhatsAppProvider(
  token: string,
  phoneNumberId: string,
  version: string = DEFAULT_GRAPH_VERSION,
  fetchImpl: typeof fetch = fetch,
): Provider {
  return {
    name: "meta",
    channel: "whatsapp",
    async send(to, m) {
      const t = m.whatsapp;
      if (!t) throw new Error("meta: missing_template");
      const res = await fetchImpl(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: to.replace(/\D/g, ""),
          type: "template",
          template: {
            name: t.name,
            language: { code: t.language },
            components: [
              { type: "body", parameters: t.params.map((text) => ({ type: "text", text })) },
              { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: t.buttonPath }] },
            ],
          },
        }),
      });
      if (!res.ok) throw new Error(`meta ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const id = ((await res.json()) as { messages?: { id?: string }[] }).messages?.[0]?.id;
      if (!id) throw new Error("meta: no_message_id");
      return { id };
    },
  };
}

// ─── Webhook ────────────────────────────────────────────────────────────────

/** Firma X-Hub-Signature-256 de Meta: sin ella cualquiera podría inventar fallos o bajas. */
export function isMetaSignatureValid(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret || !header) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`);
  const got = Buffer.from(header);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Palabras exactas que retiran el permiso. «Cancel» no: el cliente puede querer cancelar su cita. */
const STOP = /^(stop|stop all|unsubscribe|parar|basta|no más|no mas|baja)[.!]*$/i;

export interface WebhookEvents {
  statuses: { id: string; status: string; error: string | null }[];
  optOuts: string[];
}

/** Extrae solo lo que usamos. El texto de los mensajes de clientes no se guarda ni se registra. */
export function parseWebhook(body: unknown, phoneNumberId: string | undefined): WebhookEvents {
  const out: WebhookEvents = { statuses: [], optOuts: [] };
  type Value = {
    metadata?: { phone_number_id?: string };
    statuses?: { id?: string; status?: string; errors?: { code?: number; title?: string }[] }[];
    messages?: { from?: string; type?: string; text?: { body?: string } }[];
  };
  const entries = (body as { entry?: { changes?: { field?: string; value?: Value }[] }[] } | null)?.entry;
  if (!Array.isArray(entries)) return out;
  for (const e of entries) {
    for (const c of e?.changes ?? []) {
      const v = c?.value;
      if (c?.field !== "messages" || !v || v.metadata?.phone_number_id !== phoneNumberId) continue;
      for (const s of v.statuses ?? []) {
        if (!s.id || !s.status) continue;
        const err = s.errors?.[0];
        out.statuses.push({ id: s.id, status: s.status, error: err ? `${err.code ?? ""} ${err.title ?? ""}`.trim() : null });
      }
      for (const m of v.messages ?? []) {
        if (m.from && m.type === "text" && STOP.test((m.text?.body ?? "").trim())) out.optOuts.push(m.from);
      }
    }
  }
  return out;
}
