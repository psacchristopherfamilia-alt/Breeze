import { z } from "zod";

/** Eventos de la landing de negocios (nombres en snake_case, iguales en todos los productos SaaSify). */
export const LANDING_EVENTS = ["landing_viewed", "cta_clicked", "demo_started", "demo_requested", "whatsapp_clicked"] as const;
export type LandingEvent = (typeof LANDING_EVENTS)[number];

export const eventSchema = z.object({
  event: z.enum(LANDING_EVENTS),
  path: z.string().max(200),
  locale: z.enum(["en", "es"]),
  // Solo etiquetas cortas (qué botón, qué sección); nunca datos personales.
  props: z.record(z.string().max(40), z.string().max(80)).optional(),
});
export type EventPayload = z.infer<typeof eventSchema>;

/** Envía un evento sin bloquear la navegación. Si falla, no pasa nada: la analítica nunca rompe la página. */
export function track(event: LandingEvent, locale: "en" | "es", props?: Record<string, string>) {
  if (typeof window === "undefined") return;
  const body: EventPayload = { event, path: window.location.pathname, locale, props };
  try {
    const blob = new Blob([JSON.stringify(body)], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/events", blob)) {
      void fetch("/api/events", { method: "POST", body: JSON.stringify(body), keepalive: true, headers: { "content-type": "application/json" } });
    }
  } catch {
    /* sin red o bloqueado por el navegador: se ignora */
  }
}
