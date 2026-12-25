"use client";
import { CircleCheck, LinkIcon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field, FormError, SubmitButton } from "@/components/auth/ui";
import { resetPassword } from "../actions";

export function ResetForm({ token }: { token: string }) {
  const t = useTranslations("auth");
  const [state, action] = useActionState(resetPassword, undefined);

  if (state?.done) {
    return (
      <Notice icon={<CircleCheck className="mx-auto size-14 text-breeze-500" />} title={t("resetPassword.doneTitle")} body={t("resetPassword.doneBody")} href={state.done} action={t("resetPassword.continue")} />
    );
  }
  if (!token || state?.error === "resetLinkInvalid") {
    return (
      <Notice icon={<LinkIcon className="mx-auto size-14 text-breeze-500" />} title={t("resetPassword.badTitle")} body={t("resetPassword.badBody")} href="/forgot-password" action={t("resetPassword.askAgain")} />
    );
  }

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-breeze-100 animate-fade-up">
      <h1 className="text-2xl font-extrabold">{t("resetPassword.title")}</h1>
      <p className="mt-1 text-sm text-ink/70">{t("resetPassword.subtitle")}</p>
      <form action={action} className="mt-5 space-y-3" noValidate>
        <input type="hidden" name="token" value={token} />
        <FormError error={state?.error} />
        <Field name="password" type="password" label={t("resetPassword.password")} autoComplete="new-password" hint={t("fields.passwordHint")} error={state?.fields?.password} />
        <Field name="confirm" type="password" label={t("resetPassword.confirm")} autoComplete="new-password" error={state?.fields?.confirm} />
        <SubmitButton>{t("resetPassword.submit")}</SubmitButton>
      </form>
    </section>
  );
}

function Notice({ icon, title, body, href, action }: { icon: React.ReactNode; title: string; body: string; href: string; action: string }) {
  return (
    <section role="status" className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-breeze-100 animate-fade-up">
      {icon}
      <h1 className="mt-4 text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-ink/70">{body}</p>
      <Link href={href} className="mt-6 inline-flex w-full items-center justify-center rounded-2xl bg-lagoon px-5 py-3 font-bold text-white shadow transition hover:bg-breeze-800">{action}</Link>
    </section>
  );
}
