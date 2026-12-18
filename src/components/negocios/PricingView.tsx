"use client";
import { useTranslations } from "next-intl";
import { LegalLinks } from "@/components/legal/LegalConsent";
import { LocaleSwitcher } from "@/components/ui/LocaleSwitcher";
import { Logo } from "@/components/ui/Logo";
import type { PublicPlan } from "@/lib/plans";
import { PricingCards } from "./PricingCards";

/** Precios de Breeze Negocios. Sin pagos en línea: se factura a mano (transferencia o efectivo). */
export function PricingView({ plans }: { plans: PublicPlan[] }) {
  const t = useTranslations("pricing");

  return (
    <main className="min-h-dvh bg-marine text-white">
      <div className="mx-auto max-w-5xl px-5 py-6 sm:py-10">
        <header className="flex items-center justify-between gap-3">
          <Logo href="/negocios" invert />
          <LocaleSwitcher invert />
        </header>

        <h1 className="mt-10 text-3xl font-extrabold leading-tight tracking-tight text-balance sm:text-4xl">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-white/70">{t("subtitle")}</p>

        <PricingCards plans={plans} />

        <footer className="mt-10 border-t border-white/15 pt-4">
          <LegalLinks invert />
        </footer>
      </div>
    </main>
  );
}
