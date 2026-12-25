"use client";
import { LinkIcon, MailCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Notice } from "@/components/auth/Notice";
import { FormError, SubmitButton } from "@/components/auth/ui";
import { confirmAccount } from "../actions";

export function ConfirmForm({ token, next }: { token: string; next: string }) {
  const t = useTranslations("auth");
  const [state, action] = useActionState(confirmAccount, undefined);

  if (!token || state?.error === "confirmLinkInvalid") {
    const login = next.startsWith("/dashboard") ? "/login?for=negocios" : "/login";
    return <Notice icon={<LinkIcon className="mx-auto size-14 text-breeze-500" />} title={t("confirmEmail.badTitle")} body={t("confirmEmail.badBody")} href={login} action={t("confirmEmail.login")} />;
  }

  return (
    <section className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-breeze-100 animate-fade-up">
      <MailCheck className="mx-auto size-14 text-breeze-500" />
      <h1 className="mt-4 text-2xl font-extrabold">{t("confirmEmail.title")}</h1>
      <p className="mt-2 text-ink/70">{t("confirmEmail.body")}</p>
      <form action={action} className="mt-6 space-y-3">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="next" value={next} />
        <FormError error={state?.error} />
        <SubmitButton>{t("confirmEmail.submit")}</SubmitButton>
      </form>
    </section>
  );
}
