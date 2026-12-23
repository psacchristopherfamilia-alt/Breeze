"use client";
import { ArrowRight, Check, Clock } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { WHATSAPP_REMINDERS } from "@/lib/notifications/channels";
import type { PublicPlan } from "@/lib/plans";

const usd = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** Tarjetas de planes (fondo oscuro). Las usan /negocios/precios y la landing de /negocios. */
export function PricingCards({ plans, onCta, nested = false }: { plans: PublicPlan[]; onCta?: (plan: string) => void; nested?: boolean }) {
  const H = nested ? "h3" : "h2";
  const t = useTranslations("pricing");
  const [annual, setAnnual] = useState(false);
  const featured = plans.length >= 2 ? plans[1].code : plans[0]?.code;

  return (
    <>
        <div role="group" aria-label={t("cycle")} className="mt-6 inline-flex rounded-full bg-marine-2 p-1 ring-1 ring-white/15">
          {([false, true] as const).map((a) => (
            <button
              key={String(a)}
              onClick={() => setAnnual(a)}
              aria-pressed={annual === a}
              className={`rounded-full px-4 py-1.5 text-sm font-bold ${annual === a ? "bg-glow text-marine" : "text-white/70 hover:text-white"}`}
            >
              {t(a ? "annual" : "monthly")}
            </button>
          ))}
        </div>
        {annual && <p className="mt-2 text-sm font-semibold text-glow">{t("annualNote")}</p>}

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {plans.map((p) => (
            <section key={p.code} className={`flex flex-col rounded-3xl p-6 ring-1 ${p.code === featured ? "bg-white text-marine ring-glow" : "bg-marine-2 ring-white/15"}`}>
              <H className="text-xl font-extrabold">{p.name}</H>
              <p className={`text-sm ${p.code === featured ? "text-marine/70" : "text-white/60"}`}>
                {p.maxPros ? t("pros", { min: p.minPros, max: p.maxPros }) : t("prosOpen", { min: p.minPros })}
              </p>
              <p className="mt-4">
                <span className="text-4xl font-extrabold">{usd(annual ? p.annualCents : p.monthlyCents)}</span>
                <span className={`ml-1 text-sm ${p.code === featured ? "text-marine/70" : "text-white/60"}`}>{t(annual ? "perYear" : "perMonth")}</span>
              </p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {(["agenda", "online", "reminders"] as const).map((k) => (
                  <li key={k} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-lagoon" /> {t(`features.${k}`)}</li>
                ))}
                {p.live && <li className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-lagoon" /> {t("features.live")}</li>}
                {p.whatsapp && WHATSAPP_REMINDERS && <li className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-lagoon" /> {t("features.whatsapp", { count: p.messageQuota })}</li>}
                {p.reports && <li className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-lagoon" /> {t("features.reports")}</li>}
                {/* Mientras no haya proveedor, no se vende como incluido. */}
                {p.whatsapp && !WHATSAPP_REMINDERS && (
                  <li className={`flex items-start gap-2 ${p.code === featured ? "text-marine/75" : "text-white/70"}`}><Clock className="mt-0.5 size-4 shrink-0" /> {t("features.whatsappSoon")}</li>
                )}
              </ul>
              <Link
                href="/signup/salon"
                onClick={() => onCta?.(p.code)}
                className={`mt-6 inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-3 font-bold ${p.code === featured ? "bg-lagoon text-white hover:bg-breeze-800" : "bg-glow text-marine hover:brightness-105"}`}
              >
                {t("cta")} <ArrowRight className="size-4" />
              </Link>
            </section>
          ))}
        </div>

        <ul className="mt-8 space-y-2 text-sm text-white/70">
          <li>{t("extraBranch", { price: usd(plans[0]?.extraBranchCents ?? 3900) })}</li>
          <li>{t("trial")}</li>
          <li>{t("billing")}</li>
          <li>{t("noLock")}</li>
        </ul>

    </>
  );
}
