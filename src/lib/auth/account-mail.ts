import type { RenderedMessage } from "@/lib/notifications/types";

/** Piezas comunes de los correos de cuenta (confirmar registro y recuperar contraseña). Los manda Breeze, no Supabase. */
export type Lang = "en" | "es";

/** Espera mínima entre dos correos a la misma cuenta y máximo por día (nadie puede llenar un buzón ni gastar el cupo). */
export const MAIL_COOLDOWN_MS = 2 * 60_000;
export const MAIL_MAX_PER_DAY = 5;

export type MailLog = { day?: string; count?: number; last?: number } | undefined;

/** ¿Se le puede escribir ahora? Devuelve el registro actualizado (va en app_metadata, que el usuario no puede editar) o null. */
export function nextMail(log: MailLog, now: number): { day: string; count: number; last: number } | null {
  const day = new Date(now).toISOString().slice(0, 10);
  const count = log?.day === day ? (log.count ?? 0) : 0;
  if (now - (log?.last ?? 0) < MAIL_COOLDOWN_MS || count >= MAIL_MAX_PER_DAY) return null;
  return { day, count: count + 1, last: now };
}

/** Correo corto con un botón. `link` lo construimos nosotros (dominio propio + token): no lleva texto de nadie. */
export function accountEmail(m: { subject: string; intro: string; action: string; link: string; notes: string[] }): RenderedMessage {
  const p = (s: string) => `<p style="margin:0 0 12px">${s}</p>`;
  return {
    subject: m.subject,
    text: [m.intro, `${m.action}: ${m.link}`, ...m.notes, "— Breeze"].join("\n\n"),
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#0f2a33">${p(m.intro)}${p(
      `<a href="${m.link.replace(/&/g, "&amp;")}" style="display:inline-block;background:#0e7c86;color:#ffffff;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:12px">${m.action}</a>`,
    )}${m.notes.map(p).join("")}${p("— Breeze")}</div>`,
  };
}
