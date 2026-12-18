"use client";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { useAppLocale } from "@/components/Providers";
import { track } from "@/lib/analytics";
import { WORK_DAYS_PER_MONTH, appointmentsToPayFor, monthlyNoShowCost, planForPros } from "@/lib/noshow";
import type { PublicPlan } from "@/lib/plans";

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

type Field = "pros" | "appts" | "ticket" | "rate";
const FIELDS: { key: Field; min: number; max: number; step: number }[] = [
  { key: "pros", min: 1, max: 15, step: 1 },
  { key: "appts", min: 1, max: 15, step: 1 },
  { key: "ticket", min: 10, max: 250, step: 5 },
  { key: "rate", min: 0, max: 30, step: 1 },
];

/** Calculadora de citas perdidas: el visitante prueba con sus números (cuenta como demo_started). */
export function NoShowCalculator({ plans }: { plans: PublicPlan[] }) {
  const t = useTranslations("bizLanding.calc");
  const { locale } = useAppLocale();
  const id = useId();
  const started = useRef(false);
  const [v, setV] = useState<Record<Field, number>>({ pros: 3, appts: 7, ticket: 45, rate: 8 });

  const set = (k: Field, n: number) => {
    if (!started.current) {
      started.current = true;
      track("demo_started", locale, { demo: "noshow_calculator" });
    }
    setV((prev) => ({ ...prev, [k]: n }));
  };

  const { missed, lost } = monthlyNoShowCost({ pros: v.pros, apptsPerProPerDay: v.appts, avgTicket: v.ticket, noShowPct: v.rate });
  const plan = planForPros(plans, v.pros);
  const payback = plan ? appointmentsToPayFor(plan.monthlyCents, v.ticket) : 0;

  return (
    <div className="grid gap-6 rounded-3xl bg-white p-5 ring-1 ring-breeze-100 sm:p-8 lg:grid-cols-[1.1fr_1fr]">
      <div className="space-y-5">
        {FIELDS.map(({ key, min, max, step }) => (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={`${id}-${key}`} className="text-sm font-semibold text-ink">
                {t(key)}
              </label>
              <output htmlFor={`${id}-${key}`} className="text-lg font-extrabold tabular-nums text-lagoon">
                {key === "ticket" ? usd(v[key]) : key === "rate" ? `${v[key]}%` : v[key]}
              </output>
            </div>
            <input
              id={`${id}-${key}`}
              type="range"
              min={min}
              max={max}
              step={step}
              value={v[key]}
              onChange={(e) => set(key, Number(e.target.value))}
              className="mt-2 h-11 w-full cursor-pointer accent-lagoon"
            />
          </div>
        ))}
        <p className="text-xs text-ink/75">{t("assumption", { days: WORK_DAYS_PER_MONTH })}</p>
      </div>

      <div className="flex flex-col justify-center gap-4 rounded-2xl bg-marine p-6 text-white" aria-live="polite">
        <div>
          <p className="text-sm text-white/70">{t("missed")}</p>
          <p className="text-3xl font-extrabold tabular-nums">{missed}</p>
        </div>
        <div>
          <p className="text-sm text-white/70">{t("lost")}</p>
          <p className="text-5xl font-extrabold tabular-nums text-glow">{usd(lost)}</p>
        </div>
        {plan && (
          <div className="border-t border-white/15 pt-4 text-sm text-white/80">
            <p className="font-bold text-white">{t("plan", { plan: plan.name, price: usd(plan.monthlyCents / 100) })}</p>
            <p className="mt-1">{t("payback", { count: payback })}</p>
          </div>
        )}
      </div>
    </div>
  );
}
