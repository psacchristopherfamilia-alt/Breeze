import type { createAdminClient } from "@/lib/supabase/admin";
import type { Provider, RenderedMessage } from "@/lib/notifications/types";

/**
 * «¿Olvidaste tu contraseña?». El correo lo manda Breeze (Resend), no Supabase: el envío de fábrica de Supabase
 * solo llega a miembros de nuestro equipo. Supabase crea el enlace (un solo uso, caduca) y guarda la contraseña.
 */
type Admin = Pick<ReturnType<typeof createAdminClient>, "auth" | "from">;
type Lang = "en" | "es";

/** Espera mínima entre dos correos a la misma cuenta y máximo por día (nadie puede llenar un buzón ni gastar el cupo). */
export const RESET_COOLDOWN_MS = 2 * 60_000;
export const RESET_MAX_PER_DAY = 5;

const T = {
  en: {
    subject: "Choose a new Breeze password",
    intro: "We received a request to change the password of your Breeze account.",
    action: "Choose a new password",
    note: "This link works only once and expires soon. If it stops working, ask for a new one.",
    ignore: "Wasn't you? Ignore this email: your password stays the same.",
  },
  es: {
    subject: "Elige una contraseña nueva para Breeze",
    intro: "Recibimos una solicitud para cambiar la contraseña de tu cuenta de Breeze.",
    action: "Elegir contraseña nueva",
    note: "El enlace sirve una sola vez y caduca pronto. Si deja de funcionar, pide otro.",
    ignore: "¿No fuiste tú? Ignora este correo: tu contraseña sigue igual.",
  },
} as const;

/** `link` lo construimos nosotros (dominio propio + token hexadecimal): no lleva texto de nadie. */
export function resetEmail(locale: Lang, link: string): RenderedMessage {
  const t = T[locale];
  const p = (s: string) => `<p style="margin:0 0 12px">${s}</p>`;
  return {
    subject: t.subject,
    text: [t.intro, `${t.action}: ${link}`, t.note, t.ignore, "— Breeze"].join("\n\n"),
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#0f2a33">${p(t.intro)}${p(
      `<a href="${link}" style="display:inline-block;background:#0e7c86;color:#ffffff;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:12px">${t.action}</a>`,
    )}${p(t.note)}${p(t.ignore)}${p("— Breeze")}</div>`,
  };
}

export type ResetResult = "sent" | "no_account" | "too_soon";

/** Manda el correo si la cuenta existe. El resultado es solo para el registro: a quien lo pide nunca se le dice. */
export async function sendPasswordReset(
  { admin, email: provider, origin, now = Date.now() }: { admin: Admin; email: Provider; origin: string; now?: number },
  address: string,
  locale: Lang,
): Promise<ResetResult> {
  const { data: profile, error } = await admin.from("profiles").select("id").eq("email", address).maybeSingle();
  if (error) throw new Error(`profiles: ${error.message}`);
  if (!profile) return "no_account";

  const { data: found, error: userError } = await admin.auth.admin.getUserById(profile.id);
  if (userError) throw new Error(`user: ${userError.message}`);
  const user = found.user;

  const day = new Date(now).toISOString().slice(0, 10);
  const used = user.app_metadata?.password_reset as { day?: string; count?: number } | undefined;
  const count = used?.day === day ? (used.count ?? 0) : 0;
  const last = user.recovery_sent_at ? Date.parse(user.recovery_sent_at) : 0;
  if (now - last < RESET_COOLDOWN_MS || count >= RESET_MAX_PER_DAY) return "too_soon";

  const { error: countError } = await admin.auth.admin.updateUserById(user.id, { app_metadata: { password_reset: { day, count: count + 1 } } });
  if (countError) throw new Error(`count: ${countError.message}`);

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "recovery", email: address });
  if (linkError) throw new Error(`link: ${linkError.message}`);
  await provider.send(address, resetEmail(locale, `${origin}/reset-password?token=${encodeURIComponent(link.properties.hashed_token)}`));
  return "sent";
}
