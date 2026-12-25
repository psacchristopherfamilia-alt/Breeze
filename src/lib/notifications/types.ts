export type Channel = "whatsapp" | "sms" | "email";
export type Kind = "confirmation" | "reminder" | "cancellation" | "reschedule";

/** Lo que devuelve claim_notification_jobs() para cada mensaje. */
export interface JobPayload {
  job_id: string;
  kind: Kind;
  channel: Channel;
  locale: "en" | "es";
  attempts: number;
  link_token: string | null;
  /** Consentimiento + plan con WhatsApp + cupo del mes. Lo decide la base de datos; sin él no se usa WhatsApp. */
  whatsapp_allowed?: boolean;
  customer: { first_name: string; phone: string | null; email: string | null; whatsapp_opt_in: boolean };
  salon: { name: string; slug: string; phone: string | null; address: string | null; cancellation_window_hours: number; /** A dónde llegan las respuestas del cliente. */ reply_email?: string | null };
  items: { service_name_en: string; service_name_es: string; starts_at: string; ends_at: string; professional: string }[];
}

/** Plantilla aprobada por Meta con sus huecos rellenos. */
export interface WhatsAppTemplate {
  name: string;
  language: "en" | "es";
  params: string[];
  buttonPath: string;
}

export interface RenderedMessage {
  subject: string;
  text: string;
  html: string;
  /** Solo correo: el texto más la línea de «cómo contestar». */
  emailText?: string;
  /** Solo correo: dirección a la que llegan las respuestas. */
  replyTo?: string;
  whatsapp?: WhatsAppTemplate;
}

export interface Provider {
  /** Nombre que se guarda en notification_jobs.provider (console, resend, twilio, meta). */
  name: string;
  channel: Channel;
  send(to: string, message: RenderedMessage): Promise<{ id: string }>;
}

export type ProviderSet = Partial<Record<Channel, Provider>>;

/** El proveedor no admite más ahora: por ir muy rápido («rate») o por cupo diario/mensual agotado («quota»). */
export class ProviderBusyError extends Error {
  constructor(
    message: string,
    readonly reason: "rate" | "quota",
    readonly retryAfterMs = 1000,
  ) {
    super(message);
    this.name = "ProviderBusyError";
  }
}
