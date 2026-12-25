"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendPasswordReset } from "@/lib/auth/password-reset";
import { appOrigin, finishPendingSalon, homeFor, safeNext } from "@/lib/auth/server";
import { LEGAL } from "@/lib/legal/config";
import { createAccount, resendConfirmation, SignUpError, type NewAccount } from "@/lib/auth/sign-up";
import { providersFromEnv } from "@/lib/notifications/providers";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, forgotPasswordSchema, formToObject, newPasswordSchema, salonSignUpSchema, signInSchema, signUpSchema } from "@/lib/validation/auth";

/** Estado que devuelven las acciones a los formularios: claves de traducción (auth.errors.*). */
export type FormState =
  | { error?: string; fields?: Record<string, string>; values?: Record<string, string | string[]> }
  | undefined;

/** Lo que el usuario escribió (sin contraseñas), para no vaciarle el formulario tras un error. */
function keep(fd: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(fd.keys())) {
    if (key === "password" || key.startsWith("$")) continue;
    const all = fd.getAll(key).map(String);
    out[key] = key === "businessTypes" ? all : all[0];
  }
  return out;
}



function mapAuthError(code: string | undefined): string {
  switch (code) {
    case "user_already_exists":
    case "email_exists":
      return "emailTaken";
    case "weak_password":
      return "passwordWeak";
    case "email_not_confirmed":
      return "emailNotConfirmed";
    case "email_address_not_authorized":
      return "mailUnavailable";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "rateLimited";
    case "invalid_credentials":
      return "invalidCredentials";
    default:
      return "generic";
  }
}

/** Lo necesario para mandar los correos de cuenta nosotros; null en local y vistas previas (sin clave de servidor). */
async function accountMailer() {
  const email = providersFromEnv().email;
  if (!email || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return { admin: createAdminClient(), email, origin: await appOrigin() };
}

/** Crea la cuenta y manda el correo de confirmación. Devuelve la clave del error, o undefined si salió bien. */
async function register(mailer: NonNullable<Awaited<ReturnType<typeof accountMailer>>>, account: NewAccount): Promise<string | undefined> {
  try {
    console.log(`[breeze:signup] ${await createAccount(mailer, account)}`);
  } catch (e) {
    console.error("[breeze:signup] failed", e instanceof Error ? e.message : e);
    return e instanceof SignUpError ? mapAuthError(e.code) : "mailUnavailable";
  }
}

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  if (!isSupabaseConfigured()) return { error: "notConfigured", values: keep(fd) };
  const parsed = signInSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values: keep(fd) };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Supabase solo dice «sin confirmar» cuando la contraseña es correcta: es su dueño, le mandamos otro enlace.
    const mailer = error.code === "email_not_confirmed" ? await accountMailer() : null;
    if (mailer) {
      after(() =>
        resendConfirmation(mailer, parsed.data.email, parsed.data.password, safeNext(fd.get("next")))
          .then((r) => console.log(`[breeze:signup] ${r}`))
          .catch((e) => console.error("[breeze:signup] failed", e instanceof Error ? e.message : e)),
      );
    }
    return { error: mapAuthError(error.code ?? "invalid_credentials"), values: keep(fd) };
  }

  await finishPendingSalon(supabase, data.user);
  redirect(safeNext(fd.get("next")) ?? (await homeFor(supabase)));
}

export async function signUp(_: FormState, fd: FormData): Promise<FormState> {
  if (!isSupabaseConfigured()) return { error: "notConfigured", values: keep(fd) };
  const parsed = signUpSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values: keep(fd) };
  const { email, password, fullName, phone, locale } = parsed.data;
  const next = safeNext(fd.get("next")) ?? "/me";

  const meta = { full_name: fullName, phone, locale, terms_accepted_at: new Date().toISOString(), terms_version: LEGAL.version };

  const mailer = await accountMailer();
  if (mailer) {
    const failed = await register(mailer, { email, password, locale, data: { ...meta, pending_salon: null }, next });
    if (failed) return { error: failed, values: keep(fd) };
    redirect("/check-email");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: meta,
      emailRedirectTo: `${await appOrigin()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: mapAuthError(error.code), values: keep(fd) };
  redirect(data.session ? next : "/check-email");
}

export async function signUpSalon(_: FormState, fd: FormData): Promise<FormState> {
  if (!isSupabaseConfigured()) return { error: "notConfigured", values: keep(fd) };
  const parsed = salonSignUpSchema.safeParse(formToObject(fd, ["businessTypes"]));
  if (!parsed.success) return { fields: fieldErrors(parsed.error), values: keep(fd) };
  const d = parsed.data;

  const next = "/dashboard?welcome=1";
  const meta = {
    full_name: d.fullName,
    phone: d.phone,
    locale: d.locale,
    terms_accepted_at: new Date().toISOString(),
    terms_version: LEGAL.version,
    pending_salon: {
      orgName: d.orgName,
      salonName: d.salonName,
      businessTypes: d.businessTypes,
      zone: d.zone,
      salonPhone: d.salonPhone,
      address: d.address,
    },
  };

  const mailer = await accountMailer();
  if (mailer) {
    const failed = await register(mailer, { email: d.email, password: d.password, locale: d.locale, data: meta, next });
    if (failed) return { error: failed, values: keep(fd) };
    redirect("/check-email");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: d.email,
    password: d.password,
    options: {
      data: meta,
      emailRedirectTo: `${await appOrigin()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: mapAuthError(error.code), values: keep(fd) };
  if (!data.session) redirect("/check-email");

  await finishPendingSalon(supabase, data.user);
  redirect(next);
}

/** Botón «Confirmar y entrar» del correo de registro. El enlace se gasta aquí, no al abrir la página (igual que resetPassword). */
export async function confirmAccount(_: { error?: string } | undefined, fd: FormData): Promise<{ error?: string } | undefined> {
  if (!isSupabaseConfigured()) return { error: "notConfigured" };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type: "email", token_hash: String(fd.get("token") ?? "") });
  if (error || !data.user) return { error: error?.code === "over_request_rate_limit" ? "rateLimited" : "confirmLinkInvalid" };
  // Si el salón no se pudiera crear ahora, queda pendiente y se crea al volver a entrar.
  await finishPendingSalon(supabase, data.user).catch((e) => console.error("[breeze:signup] salon", e instanceof Error ? e.message : e));
  redirect(safeNext(fd.get("next")) ?? (await homeFor(supabase)));
}

export type ForgotState = { error?: string; fields?: Record<string, string>; typed?: string; sentTo?: string } | undefined;

/**
 * «¿Olvidaste tu contraseña?»: responde siempre lo mismo, exista o no la cuenta (así nadie averigua quién usa Breeze),
 * y por eso el trabajo se hace después de responder. Solo falla a la vista si el envío no está configurado.
 */
export async function requestPasswordReset(_: ForgotState, fd: FormData): Promise<ForgotState> {
  const typed = String(fd.get("email") ?? "");
  if (!isSupabaseConfigured()) return { error: "notConfigured", typed };
  const parsed = forgotPasswordSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { fields: fieldErrors(parsed.error), typed };

  const mailer = await accountMailer();
  if (!mailer) return { error: "mailUnavailable", typed };
  const { email, locale } = parsed.data;
  after(async () => {
    try {
      const result = await sendPasswordReset(mailer, email, locale);
      console.log(`[breeze:reset] ${result}`);
    } catch (e) {
      console.error("[breeze:reset] failed", e instanceof Error ? e.message : e);
    }
  });
  return { sentTo: email };
}

export type ResetState = { error?: string; fields?: Record<string, string>; verified?: string; done?: string } | undefined;

/**
 * Guarda la contraseña nueva. El enlace se gasta aquí, al enviar el formulario, y no al abrir la página:
 * así funciona en cualquier teléfono y los antivirus que abren los enlaces del correo no lo inutilizan.
 */
export async function resetPassword(prev: ResetState, fd: FormData): Promise<ResetState> {
  if (!isSupabaseConfigured()) return { error: "notConfigured" };
  const parsed = newPasswordSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { fields: fieldErrors(parsed.error), verified: prev?.verified };

  const supabase = await createClient();
  // Si la contraseña anterior no se aceptó, el enlace ya se gastó: seguimos solo si la sesión es de esa misma cuenta.
  const current = prev?.verified ? (await supabase.auth.getUser()).data.user : null;
  let user = current && current.id === prev?.verified ? current : null;
  if (!user) {
    const { data, error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: String(fd.get("token") ?? "") });
    if (error || !data.user) return { error: error?.code === "over_request_rate_limit" ? "rateLimited" : "resetLinkInvalid" };
    user = data.user;
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  // «Es la misma de antes»: ya sabe su contraseña y ya entró, no hay nada que corregir.
  if (error && error.code !== "same_password") return { error: mapAuthError(error.code), verified: user.id };

  await supabase.auth.signOut({ scope: "others" }).catch(() => {}); // cierra las sesiones abiertas en otros aparatos
  await finishPendingSalon(supabase, user).catch(() => {});
  return { done: await homeFor(supabase) };
}

/** Cierra la sesión. El formulario indica a dónde volver (`to`): el cliente a /explore, el negocio a /negocios. */
export async function signOut(fd?: FormData) {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect(safeNext(fd?.get("to") ?? null) ?? "/explore");
}

/**
 * Borra la cuenta del cliente (la base de datos cancela sus citas futuras y quita sus datos personales).
 * Devuelve una clave auth.errors.* si no se pudo; si sale bien, cierra la sesión y va al catálogo.
 */
export async function deleteAccount(): Promise<{ error: string }> {
  if (!isSupabaseConfigured()) return { error: "notConfigured" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return { error: error.message === "owner_cannot_delete" ? "accountOwnerCannotDelete" : "generic" };
  await supabase.auth.signOut().catch(() => {});
  redirect("/explore");
}

const INVITE_ERRORS: Record<string, string> = {
  invitation_not_found: "inviteNotFound",
  invitation_already_used: "inviteUsed",
  invitation_expired: "inviteExpired",
  invitation_wrong_account: "inviteWrongAccount",
};

export async function acceptInvitation(_: FormState, fd: FormData): Promise<FormState> {
  if (!isSupabaseConfigured()) return { error: "notConfigured", values: keep(fd) };
  const token = String(fd.get("token") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) return { error: INVITE_ERRORS[error.message] ?? "generic" };
  redirect("/dashboard");
}
