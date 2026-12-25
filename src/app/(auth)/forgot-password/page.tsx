"use client";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense, useActionState, useState } from "react";
import { useAppLocale } from "@/components/Providers";
import { Field, FormError, SubmitButton } from "@/components/auth/ui";
import { requestPasswordReset } from "../actions";

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotPassword />
    </Suspense>
  );
}

/** «Usar otro correo» monta el formulario de nuevo, vacío. */
function ForgotPassword() {
  const [attempt, setAttempt] = useState(0);
  return <ForgotForm key={attempt} onAgain={() => setAttempt((n) => n + 1)} />;
}

function ForgotForm({ onAgain }: { onAgain: () => void }) {
  const t = useTranslations("auth");
  const { locale } = useAppLocale();
  const login = useSearchParams().get("for") === "negocios" ? "/login?for=negocios" : "/login";
  const [state, action] = useActionState(requestPasswordReset, undefined);

  if (state?.sentTo) {
    return (
      <section role="status" className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-breeze-100 animate-fade-up">
        <MailCheck className="mx-auto size-14 text-breeze-500" />
        <h1 className="mt-4 text-2xl font-extrabold">{t("forgotPassword.sentTitle")}</h1>
        <p className="mt-2 text-ink/70 [overflow-wrap:anywhere]">{t("forgotPassword.sentBody", { email: state.sentTo })}</p>
        <p className="mt-4 text-xs text-ink/70">{t("forgotPassword.sentSpam")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm font-bold text-lagoon">
          <button type="button" onClick={onAgain} className="py-1">{t("forgotPassword.again")}</button>
          <Link href={login} className="py-1">{t("forgotPassword.back")}</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-breeze-100 animate-fade-up">
      <h1 className="text-2xl font-extrabold">{t("forgotPassword.title")}</h1>
      <p className="mt-1 text-sm text-ink/70">{t("forgotPassword.subtitle")}</p>
      <form action={action} className="mt-5 space-y-3" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <FormError error={state?.error} />
        <Field name="email" type="email" label={t("fields.email")} autoComplete="email" defaultValue={state?.typed} error={state?.fields?.email} />
        <SubmitButton>{t("forgotPassword.submit")}</SubmitButton>
      </form>
      <p className="mt-5 border-t border-breeze-100 pt-4 text-center text-sm">
        <Link href={login} className="font-bold text-lagoon">{t("forgotPassword.back")}</Link>
      </p>
    </section>
  );
}
