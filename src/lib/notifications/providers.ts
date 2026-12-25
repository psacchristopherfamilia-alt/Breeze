import { ProviderBusyError, type Channel, type Provider, type ProviderSet, type RenderedMessage } from "./types";
import { metaWhatsAppProvider } from "./whatsapp";

/**
 * Proveedores intercambiables. Sin SDKs: llamadas HTTP directas.
 *   NOTIFICATIONS_PROVIDER=console → todo se imprime en el log (desarrollo).
 *   NOTIFICATIONS_PROVIDER=live    → Resend (correo), Twilio (SMS) y Meta (WhatsApp) si sus claves existen.
 * WhatsApp necesita además el interruptor general NEXT_PUBLIC_WHATSAPP_REMINDERS=on.
 */

export function consoleProvider(channel: Channel, log: (s: string) => void = console.log): Provider {
  return {
    name: "console",
    channel,
    async send(to, m) {
      log(`[breeze:${channel}] → ${to}\n${m.subject}\n${m.text}`);
      return { id: `console-${Date.now()}` };
    },
  };
}

export function resendProvider(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): Provider {
  return {
    name: "resend",
    channel: "email",
    async send(to, m: RenderedMessage) {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject: m.subject, text: m.emailText ?? m.text, html: m.html, ...(m.replyTo ? { reply_to: m.replyTo } : {}) }),
      });
      if (!res.ok) {
        const body = await res.text();
        const message = `resend ${res.status}: ${body.slice(0, 200)}`;
        if (res.status !== 429) throw new Error(message);
        const seconds = Number(res.headers.get("retry-after"));
        throw new ProviderBusyError(message, /quota/i.test(body) ? "quota" : "rate", Math.min(5, seconds > 0 ? seconds : 1) * 1000);
      }
      return { id: ((await res.json()) as { id: string }).id };
    },
  };
}

/** SMS con Twilio Messages API. */
export function twilioProvider(accountSid: string, authToken: string, from: string, fetchImpl: typeof fetch = fetch): Provider {
  return {
    name: "twilio",
    channel: "sms",
    async send(to, m) {
      const res = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ From: from, To: to, Body: m.text }),
      });
      if (!res.ok) throw new Error(`twilio ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return { id: ((await res.json()) as { sid: string }).sid };
    },
  };
}

/** Construye los proveedores disponibles a partir de las variables de entorno. */
export function providersFromEnv(env: Record<string, string | undefined> = process.env): ProviderSet {
  if ((env.NOTIFICATIONS_PROVIDER ?? "console") === "console") {
    return { whatsapp: consoleProvider("whatsapp"), sms: consoleProvider("sms"), email: consoleProvider("email") };
  }
  const set: ProviderSet = {};
  if (env.RESEND_API_KEY && env.EMAIL_FROM) set.email = resendProvider(env.RESEND_API_KEY, env.EMAIL_FROM);
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_SMS_FROM) {
    set.sms = twilioProvider(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN, env.TWILIO_SMS_FROM);
  }
  // Sin el secreto del webhook no sabríamos si un mensaje falló: no se enciende a medias.
  if (env.NEXT_PUBLIC_WHATSAPP_REMINDERS === "on" && env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_APP_SECRET) {
    set.whatsapp = metaWhatsAppProvider(env.WHATSAPP_TOKEN, env.WHATSAPP_PHONE_NUMBER_ID, env.WHATSAPP_GRAPH_VERSION || undefined);
  }
  return set;
}
