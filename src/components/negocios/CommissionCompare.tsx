"use client";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useAppLocale } from "@/components/Providers";
import { track } from "@/lib/analytics";
import { MARKETPLACE_FEE, monthlyCommission } from "@/lib/commission";
import { Slider } from "./Slider";

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Comisión por cliente nuevo: un directorio que cobra 20 % frente a Breeze, que no cobra. */
export function CommissionCompare() {
  const t = useTranslations("bizLanding.commission");
  const { locale } = useAppLocale();
  const started = useRef(false);
  const [clients, setClients] = useState(20);
  const [ticket, setTicket] = useState(45);

  const change = (set: (n: number) => void) => (n: number) => {
    if (!started.current) {
      started.current = true;
      track("demo_started", locale, { demo: "commission_calculator" });
    }
    set(n);
  };

  return (
    <div className="grid gap-6 rounded-3xl bg-white p-5 ring-1 ring-breeze-100 sm:p-8 lg:grid-cols-[1.1fr_1fr]">
      <div className="space-y-5">
        <Slider label={t("clients")} value={clients} display={String(clients)} min={0} max={100} step={1} onChange={change(setClients)} />
        <Slider label={t("ticket")} value={ticket} display={usd(ticket)} min={10} max={250} step={5} onChange={change(setTicket)} />
        <p className="text-xs text-ink/75">{t("note", { pct: MARKETPLACE_FEE.pct, min: usd(MARKETPLACE_FEE.minUsd) })}</p>
      </div>
      <div className="grid content-center gap-4 rounded-2xl bg-marine p-6 text-white" aria-live="polite">
        <div>
          <p className="text-sm text-white/70">{t("others", { pct: MARKETPLACE_FEE.pct })}</p>
          <p className="text-3xl font-extrabold tabular-nums">{usd(monthlyCommission(clients, ticket))}</p>
        </div>
        <div>
          <p className="text-sm text-white/70">{t("breeze")}</p>
          <p className="text-5xl font-extrabold tabular-nums text-glow">$0</p>
        </div>
        <div className="border-t border-white/15 pt-4 text-sm text-white/80">{t("flat")}</div>
      </div>
    </div>
  );
}
