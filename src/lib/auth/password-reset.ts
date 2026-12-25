import type { createAdminClient } from "@/lib/supabase/admin";
import type { Provider, RenderedMessage } from "@/lib/notifications/types";
import { accountEmail, nextMail, type Lang, type MailLog } from "./account-mail";

/**
 * «¿Olvidaste tu contraseña?». El correo lo manda Breeze (Resend), no Supabase: el envío de fábrica de Supabase
 * solo llega a miembros de nuestro equipo. Supabase crea el enlace (un solo uso, caduca) y guarda la contraseña.
 */
type Admin = Pick<ReturnType<typeof createAdminClient>, "auth" | "from">;

const T = {
  en: {
    subject: "Choose a new Breeze password",
    intro: "We received a request to change the password of your Breeze account.",
    action: "Choose a new password",
    notes: ["This link works only once and expires soon. If it stops working, ask for a new one.", "Wasn't you? Ignore this email: your password stays the same."],
  },
  es: {
    subject: "Elige una contraseña nueva para Breeze",
    intro: "Recibimos una solicitud para cambiar la contraseña de tu cuenta de Breeze.",
    action: "Elegir contraseña nueva",
    notes: ["El enlace sirve una sola vez y caduca pronto. Si deja de funcionar, pide otro.", "¿No fuiste tú? Ignora este correo: tu contraseña sigue igual."],
  },
};

export const resetEmail = (locale: Lang, link: string): RenderedMessage => accountEmail({ ...T[locale], link });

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
  const log = nextMail(found.user.app_metadata?.password_reset as MailLog, now);
  if (!log) return "too_soon";
  const { error: logError } = await admin.auth.admin.updateUserById(found.user.id, { app_metadata: { password_reset: log } });
  if (logError) throw new Error(`log: ${logError.message}`);

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "recovery", email: address });
  if (linkError) throw new Error(`link: ${linkError.message}`);
  await provider.send(address, resetEmail(locale, `${origin}/reset-password?token=${encodeURIComponent(link.properties.hashed_token)}`));
  return "sent";
}
