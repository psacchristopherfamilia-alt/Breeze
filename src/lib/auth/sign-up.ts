import type { createAdminClient } from "@/lib/supabase/admin";
import type { Provider, RenderedMessage } from "@/lib/notifications/types";
import { accountEmail, nextMail, type Lang, type MailLog } from "./account-mail";

/**
 * Registro con confirmación de correo. Igual que la recuperación: Supabase crea la cuenta y el enlace,
 * y el correo lo manda Breeze (Resend), porque el envío de fábrica de Supabase solo llega a miembros de nuestro equipo.
 */
type Admin = Pick<ReturnType<typeof createAdminClient>, "auth" | "from">;
interface Deps {
  admin: Admin;
  email: Provider;
  origin: string;
  now?: number;
}

/** Tope de cuentas nuevas por hora en toda la plataforma: sin él, un robot gastaría el cupo de correos de las citas. */
export const MAX_SIGNUPS_PER_HOUR = 30;

const T = {
  en: {
    confirm: {
      subject: "Confirm your Breeze account",
      intro: "Welcome to Breeze! Confirm that this email is yours to finish creating your account.",
      action: "Confirm my account",
      notes: ["This link works only once and expires soon. If it stops working, sign in with your email and password and we'll send you a new one.", "Didn't sign up? Ignore this email."],
    },
    existing: {
      subject: "You already have a Breeze account",
      intro: "Someone tried to sign up for Breeze with this email, but you already have an account.",
      action: "Sign in",
      notes: ["Don't remember your password? Choose \"Forgot your password?\" on that same screen.", "Wasn't you? Ignore this email: nothing changed in your account."],
    },
  },
  es: {
    confirm: {
      subject: "Confirma tu cuenta de Breeze",
      intro: "¡Bienvenido a Breeze! Confirma que este correo es tuyo para terminar de crear tu cuenta.",
      action: "Confirmar mi cuenta",
      notes: ["El enlace sirve una sola vez y caduca pronto. Si deja de funcionar, entra con tu correo y contraseña y te enviamos otro.", "¿No te registraste? Ignora este correo."],
    },
    existing: {
      subject: "Ya tienes una cuenta de Breeze",
      intro: "Alguien quiso registrarse en Breeze con este correo, pero ya tienes una cuenta.",
      action: "Entrar",
      notes: ["¿No recuerdas tu contraseña? En esa misma pantalla elige «¿Olvidaste tu contraseña?».", "¿No fuiste tú? Ignora este correo: no cambió nada en tu cuenta."],
    },
  },
};

export const confirmEmail = (l: Lang, link: string): RenderedMessage => accountEmail({ ...T[l].confirm, link });
export const existingEmail = (l: Lang, link: string): RenderedMessage => accountEmail({ ...T[l].existing, link });

const confirmLink = (origin: string, token: string, next: string) =>
  `${origin}/confirm-email?token=${encodeURIComponent(token)}&next=${encodeURIComponent(next)}`;

/** Error con el código de Supabase (weak_password…), para que el formulario diga qué corregir. */
export class SignUpError extends Error {
  constructor(readonly code: string | undefined, message: string) {
    super(message);
    this.name = "SignUpError";
  }
}

export interface NewAccount {
  email: string;
  password: string;
  locale: Lang;
  /** user_metadata: nombre, teléfono, idioma, términos y, si es un negocio, pending_salon. */
  data: { full_name: string; phone: string; pending_salon: object | null; [k: string]: unknown };
  /** A dónde va al confirmar. */
  next: string;
}

export type SignUpResult = "created" | "resent" | "existing" | "too_soon";

/** Crea la cuenta y manda el correo. Exista o no el correo, a quien se registra se le dice lo mismo: «revisa tu correo». */
export async function createAccount({ admin, email: provider, origin, now = Date.now() }: Deps, a: NewAccount): Promise<SignUpResult> {
  const { data: profile, error } = await admin.from("profiles").select("id").eq("email", a.email).maybeSingle();
  if (error) throw new Error(`profiles: ${error.message}`);

  if (!profile) {
    const since = new Date(now - 3_600_000).toISOString();
    const { count, error: countError } = await admin.from("profiles").select("id", { count: "exact", head: true }).not("email", "is", null).gte("created_at", since);
    if (countError) throw new Error(`recent: ${countError.message}`);
    if ((count ?? 0) >= MAX_SIGNUPS_PER_HOUR) throw new SignUpError("over_request_rate_limit", "signups per hour");

    const { data, error: linkError } = await admin.auth.admin.generateLink({ type: "signup", email: a.email, password: a.password, options: { data: a.data } });
    if (linkError) throw new SignUpError(linkError.code, `link: ${linkError.message}`);
    // Sin anotar el envío aún: si el correo falla, puede volver a intentarlo enseguida.
    await provider.send(a.email, confirmEmail(a.locale, confirmLink(origin, data.properties.hashed_token, a.next)));
    await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { signup_mail: nextMail(undefined, now) } });
    return "created";
  }

  const { data: found, error: userError } = await admin.auth.admin.getUserById(profile.id);
  if (userError) throw new Error(`user: ${userError.message}`);
  const user = found.user;
  const log = nextMail(user.app_metadata?.signup_mail as MailLog, now);
  if (!log) return "too_soon";

  if (user.email_confirmed_at) {
    // Ya tiene cuenta: no se toca nada; se le avisa a su dueño.
    const business = a.data.pending_salon ? "?for=negocios" : "";
    await provider.send(a.email, existingEmail(a.locale, `${origin}/login${business}`));
    await admin.auth.admin.updateUserById(user.id, { app_metadata: { signup_mail: log } });
    return "existing";
  }

  // Se registró antes y nunca confirmó: vale lo que acaba de escribir.
  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password: a.password, user_metadata: a.data });
  if (updateError) throw new SignUpError(updateError.code, `update: ${updateError.message}`);
  await admin.from("profiles").update({ full_name: a.data.full_name, phone: a.data.phone, locale: a.locale }).eq("id", user.id);
  await sendConfirmation({ admin, email: provider, origin }, { id: user.id, email: a.email, password: a.password, locale: a.locale, next: a.next }, log);
  return "resent";
}

async function sendConfirmation({ admin, email: provider, origin }: Deps, u: { id: string; email: string; password: string; locale: Lang; next: string }, log: object) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "signup", email: u.email, password: u.password });
  if (error) throw new SignUpError(error.code, `link: ${error.message}`);
  await provider.send(u.email, confirmEmail(u.locale, confirmLink(origin, data.properties.hashed_token, u.next)));
  await admin.auth.admin.updateUserById(u.id, { app_metadata: { signup_mail: log } });
}

/** Entró con la contraseña correcta pero sin confirmar (enlace perdido o caducado): se le manda otro. */
export async function resendConfirmation({ admin, email: provider, origin, now = Date.now() }: Deps, address: string, password: string, next: string | null): Promise<"resent" | "too_soon" | "skipped"> {
  const { data: profile, error } = await admin.from("profiles").select("id, locale").eq("email", address).maybeSingle();
  if (error) throw new Error(`profiles: ${error.message}`);
  if (!profile) return "skipped";
  const { data: found, error: userError } = await admin.auth.admin.getUserById(profile.id);
  if (userError) throw new Error(`user: ${userError.message}`);
  if (found.user.email_confirmed_at) return "skipped";
  const log = nextMail(found.user.app_metadata?.signup_mail as MailLog, now);
  if (!log) return "too_soon";
  const target = found.user.user_metadata?.pending_salon ? "/dashboard?welcome=1" : (next ?? "/me");
  await sendConfirmation({ admin, email: provider, origin }, { id: profile.id, email: address, password, locale: profile.locale === "es" ? "es" : "en", next: target }, log);
  return "resent";
}
